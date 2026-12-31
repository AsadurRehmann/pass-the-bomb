// Connects the rules to the outside world through small interfaces. The local
// server plugs in memory and setTimeout. Lambda will plug in DynamoDB, SQS and
// API Gateway. Nothing in this file knows which.
import type { ClientMessage, ErrorCode, ServerMessage, Snapshot } from '../shared/messages.ts';
import { changeBetween } from '../shared/changes.ts';
import * as game from './game.ts';
import type { Change, Refusal, Result, Room, Settings, Timer, World } from './game.ts';

export type Seat = { roomId: string; playerId: string | null }; // null = the host

export interface Store {
  getRoom(id: string): Promise<Room | undefined>;
  createRoom(room: Room): Promise<boolean>; // false if the id is taken
  // Must be one atomic conditional write: false, and no change, unless the
  // stored version is still expectedVersion. This is what stops double passes.
  saveRoom(room: Room, expectedVersion: number): Promise<boolean>;
  getSeat(connId: string): Promise<Seat | undefined>;
  setSeat(connId: string, seat: Seat): Promise<void>;
  deleteSeat(connId: string): Promise<void>;
}

export interface Outside {
  store: Store;
  schedule(timer: Timer): Promise<void>;
  send(connId: string, message: ServerMessage): Promise<boolean>; // false if gone
  close(connId: string): Promise<void>;
  now(): number;
  random(): number;
  newId(): string;
  settings: Settings;
  lobbyPauseMs: number; // how long to gather lobby changes before telling everyone
}

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O
const MAX_TRIES = 60;

export function createService(outside: Outside) {
  const { store, send } = outside;
  const world = (): World => ({ now: outside.now(), random: outside.random, newId: outside.newId, settings: outside.settings });

  // Read, apply a rule, write only if nobody else wrote first. After losing a
  // race the rule runs again on the new room, so a pass that is now out of
  // date is refused by the rule rather than forced through.
  async function update(roomId: string, rule: (room: Room) => Result): Promise<(Change & { before: Room }) | Refusal> {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const room = await store.getRoom(roomId);
      if (!room) return { ok: false, code: 'no-room' };
      const result = rule(room);
      if (!result.ok) return result;
      // Timers first. An extra timer is harmless, a round without a fuse is not.
      await Promise.all(result.timers.map(timer => outside.schedule(timer)));
      if (await store.saveRoom(result.room, room.version)) return { ...result, before: room };
      // Wait a random moment, longer each time, so a whole class joining at
      // once spreads out instead of colliding again and again.
      await new Promise(r => setTimeout(r, Math.random() * Math.min(20 * 2 ** tries, 500)));
    }
    throw new Error(`Room ${roomId} is too busy to save`);
  }

  // Tells everyone what is different from before, or everything without it.
  // Whoever just arrived already has it all.
  async function broadcast(room: Room, before?: Room, arrived?: string) {
    // A whole class joins within seconds. Wait a moment, and if the lobby has
    // changed again by then, leave the telling to whoever changed it last.
    if (room.phase === 'lobby') {
      await new Promise(r => setTimeout(r, outside.lobbyPauseMs));
      if ((await store.getRoom(room.id))?.version !== room.version) return;
    }
    const now = outside.now(), snapshot = game.toSnapshot(room, now);
    const change = before && changeBetween(game.toSnapshot(before, now), snapshot);
    // Whoever has just caught or thrown the bomb is told first.
    const first = (id: string) => Number(id === room.holderId) * 2 + Number(id === room.fromId);
    const players = [...room.players].sort((a, b) => first(b.id) - first(a.id));
    const connIds = [...players.map(p => p.connId), room.hostConnId].filter(id => id !== null && id !== arrived) as string[];
    const sent = await Promise.all(connIds.map(async id => ({ id, ok: await send(id, change ?? snapshot) })));
    for (const { id, ok } of sent) if (!ok) await onDisconnect(id);
  }

  async function updateAndTell(roomId: string, rule: (room: Room) => Result) {
    const result = await update(roomId, rule);
    if (result.ok) await broadcast(result.room, result.before);
    return result;
  }

  const fail = (connId: string, code: ErrorCode | 'ignored') =>
    code === 'ignored' ? Promise.resolve(true) : send(connId, { type: 'error', code });

  // The room itself says who is on which connection, so a message can name any
  // room it likes: without a place in it, it gets nothing and changes nothing.
  const playerOn = (room: Room, connId: string) => room.players.find(p => p.connId === connId);
  const isIn = (room: Room, connId: string) => room.hostConnId === connId || playerOn(room, connId) !== undefined;
  const asPlayer = (connId: string, rule: (room: Room, playerId: string) => Result) => (room: Room): Result => {
    const player = playerOn(room, connId);
    return player ? rule(room, player.id) : { ok: false, code: 'ignored' };
  };

  // What is true now. A phone we no longer count as here is told to come back in.
  async function sendState(connId: string, roomId: string, wrap: (state: Snapshot) => ServerMessage = state => state) {
    const room = await store.getRoom(roomId);
    if (room && isIn(room, connId)) await send(connId, wrap(game.toSnapshot(room, outside.now())));
    else await send(connId, { type: 'error', code: 'not-here' });
  }

  // Put this connection in a seat, then send its old connection away. The rule
  // checks the secret, so nothing may be stored about this connection before it
  // says yes: other messages can arrive in between and would trust that seat.
  async function sit(connId: string, seat: Seat, rule: (room: Room) => Result, hello: (room: Room) => ServerMessage) {
    let oldConnId: string | null = null;
    const result = await update(seat.roomId, room => {
      oldConnId = seat.playerId === null ? room.hostConnId : room.players.find(p => p.id === seat.playerId)?.connId ?? null;
      return rule(room);
    });
    if (!result.ok) return fail(connId, result.code);
    await store.setSeat(connId, seat);
    // The newcomer gets everything at once, the others only what changed.
    await Promise.all([dropOld(oldConnId, connId), send(connId, hello(result.room)), send(connId, game.toSnapshot(result.room, outside.now())), broadcast(result.room, result.before, connId)]);
  }

  async function dropOld(oldConnId: string | null, connId: string) {
    if (!oldConnId || oldConnId === connId) return;
    await store.deleteSeat(oldConnId);
    await send(oldConnId, { type: 'replaced' });
    await outside.close(oldConnId);
  }

  const newCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(outside.random() * CODE_LETTERS.length)]).join('');

  async function host(connId: string, message: Extract<ClientMessage, { type: 'host' }>) {
    if ('name' in message) return hostAndPlay(connId, message.name);
    if (message.roomId && message.secret) {
      const { roomId, secret } = message;
      return sit(connId, { roomId, playerId: null }, room => game.reclaimHost(room, connId, secret), () => ({ type: 'hosting', roomId, secret }));
    }
    for (;;) {
      const id = newCode();
      const room = game.createRoom(id, connId, world());
      if (!(await store.createRoom(room))) continue;
      await store.setSeat(connId, { roomId: id, playerId: null });
      return void (await Promise.all([send(connId, { type: 'hosting', roomId: id, secret: room.hostSecret }), send(connId, game.toSnapshot(room, outside.now()))]));
    }
  }

  // The creator takes the first seat, so everything after this is as for any
  // other player. The rules know that this seat has the controls.
  async function hostAndPlay(connId: string, name: string) {
    for (;;) {
      const result = game.createPlayingRoom(newCode(), connId, name, world());
      if (!result.ok) return fail(connId, result.code);
      const { room } = result, me = room.players[0]!;
      if (!(await store.createRoom(room))) continue;
      await store.setSeat(connId, { roomId: room.id, playerId: me.id });
      return void (await Promise.all([send(connId, { type: 'joined', roomId: room.id, playerId: me.id, secret: me.secret }), send(connId, game.toSnapshot(room, outside.now()))]));
    }
  }

  async function join(connId: string, message: Extract<ClientMessage, { type: 'join' }>) {
    const result = await update(message.roomId, room => game.join(room, connId, message.name, world(), message.key));
    if (!result.ok) return fail(connId, result.code);
    const me = playerOn(result.room, connId)!;
    await dropOld(result.before.players.find(p => p.id === me.id)?.connId ?? null, connId);
    await store.setSeat(connId, { roomId: message.roomId, playerId: me.id });
    await Promise.all([
      send(connId, { type: 'joined', roomId: message.roomId, playerId: me.id, secret: me.secret }),
      send(connId, game.toSnapshot(result.room, outside.now())),
      broadcast(result.room, result.before),
    ]);
  }

  async function onMessage(connId: string, raw: string) {
    const message = parse(raw);
    if (!message) return;
    if (message.type === 'ping') {
      // Without a room this only measures the connection, and reads nothing.
      const { roomId } = message;
      const look = roomId ? updateAndTell(roomId, room => (isIn(room, connId) ? game.catchUp(room, world()) : { ok: false, code: 'ignored' })) : undefined;
      const [late] = await Promise.all([look, send(connId, { type: 'pong' })]);
      if (late?.ok) console.warn(`A timer was lost in room ${late.room.id}. Caught up.`);
      return;
    }
    if (message.type !== 'host' && message.type !== 'join' && message.type !== 'rejoin') return onPlay(connId, message);

    const seat = await store.getSeat(connId);
    if (!seat) {
      if (message.type === 'host') await host(connId, message);
      if (message.type === 'join') await join(connId, message);
      if (message.type === 'rejoin') {
        const { roomId, playerId, secret } = message;
        await sit(connId, { roomId, playerId }, room => game.rejoin(room, connId, playerId, secret, world()), () => ({ type: 'joined', roomId, playerId, secret }));
      }
      return;
    }

    // Already seated, but asking again: our answer never arrived, so repeat it.
    const { roomId, playerId } = seat;
    const room = await store.getRoom(roomId);
    const me = room?.players.find(p => p.id === playerId && p.connId === connId);
    if (room && playerId === null && room.hostConnId === connId) await send(connId, { type: 'hosting', roomId, secret: room.hostSecret });
    if (me) await send(connId, { type: 'joined', roomId, playerId: me.id, secret: me.secret });
    if (room) await send(connId, game.toSnapshot(room, outside.now()));
  }

  // Everything a player or host does once they are in. The message names the
  // room, which saves looking up the connection first.
  async function onPlay(connId: string, message: Exclude<ClientMessage, { type: 'host' | 'join' | 'rejoin' | 'ping' }>) {
    const roomId = message.roomId ?? (await store.getSeat(connId))?.roomId;
    if (!roomId) return;
    switch (message.type) {
      case 'sync':
        return sendState(connId, roomId);
      case 'start':
      case 'again': {
        const rule = message.type === 'start' ? (room: Room) => game.start(room, world()) : game.again;
        const result = await updateAndTell(roomId, room => (game.isHost(room, connId) ? rule(room) : { ok: false, code: 'ignored' }));
        if (!result.ok) await (result.code === 'ignored' ? sendState(connId, roomId) : fail(connId, result.code));
        return;
      }
      // These change nothing that anyone can see, so nobody is told.
      case 'shown':
        return void (await update(roomId, asPlayer(connId, (room, playerId) => game.shown(room, playerId, message, world()))));
      case 'solved':
        return void (await update(roomId, asPlayer(connId, (room, playerId) => game.solved(room, playerId, message))));
      case 'pass': {
        const result = await updateAndTell(roomId, asPlayer(connId, (room, playerId) => game.pass(room, playerId, message, world())));
        const { roundId, passSeq, targetId } = message;
        if (!result.ok) await sendState(connId, roomId, state => ({ type: 'refused', roundId, passSeq, targetId, state }));
      }
    }
  }

  async function onDisconnect(connId: string) {
    const seat = await store.getSeat(connId);
    if (!seat) return;
    await store.deleteSeat(connId);
    await updateAndTell(seat.roomId, room => game.disconnect(room, connId, world()));
  }

  async function onTimer(timer: Timer) {
    await updateAndTell(timer.roomId, room => game.timerFired(room, timer, world()));
  }

  return { onMessage, onDisconnect, onTimer };
}

// Trust nothing from a phone. Anything with the wrong shape is dropped.
export function parse(raw: string): ClientMessage | null {
  if (raw.length > 1000) return null;
  let m: Record<string, unknown>;
  try { m = JSON.parse(raw); } catch { return null; }
  if (typeof m !== 'object' || m === null) return null;
  const text = (...keys: string[]) => keys.every(k => typeof m[k] === 'string' && m[k].length <= 100);
  const where = text('roomId') ? { roomId: m.roomId as string } : {};
  switch (m.type) {
    case 'ping': return { type: 'ping', ...where };
    case 'start': return { type: 'start', ...where };
    case 'again': return { type: 'again', ...where };
    case 'sync': return text('roomId') ? { type: 'sync', roomId: m.roomId as string } : null;
    case 'host': return text('name') ? { type: 'host', name: m.name as string } : text('roomId', 'secret') ? { type: 'host', roomId: m.roomId as string, secret: m.secret as string } : { type: 'host' };
    // A short key could be guessed, and it opens a seat. So it is ignored.
    case 'join': return text('roomId', 'name') ? { type: 'join', roomId: (m.roomId as string).toUpperCase(), name: m.name as string, ...(text('key') && (m.key as string).length >= 32 && { key: m.key as string }) } : null;
    case 'rejoin': return text('roomId', 'playerId', 'secret') ? { type: 'rejoin', roomId: m.roomId as string, playerId: m.playerId as string, secret: m.secret as string } : null;
    case 'shown':
    case 'solved': return text('roundId') && Number.isInteger(m.passSeq) ? { type: m.type, ...where, roundId: m.roundId as string, passSeq: m.passSeq as number } : null;
    case 'pass': return text('roundId', 'targetId') && Number.isInteger(m.passSeq) ? { type: 'pass', ...where, roundId: m.roundId as string, passSeq: m.passSeq as number, targetId: m.targetId as string } : null;
    default: return null;
  }
}
