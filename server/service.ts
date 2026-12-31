// Connects the rules to the outside world through small interfaces. The local
// server plugs in memory and setTimeout. Lambda will plug in DynamoDB, SQS and
// API Gateway. Nothing in this file knows which.
import type { ClientMessage, ErrorCode, ServerMessage } from '../shared/messages.ts';
import * as game from './game.ts';
import type { Result, Room, Settings, Timer, World } from './game.ts';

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
  async function update(roomId: string, rule: (room: Room) => Result): Promise<Result> {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const room = await store.getRoom(roomId);
      if (!room) return { ok: false, code: 'no-room' };
      const result = rule(room);
      if (!result.ok) return result;
      // Timers first. An extra timer is harmless, a round without a fuse is not.
      for (const timer of result.timers) await outside.schedule(timer);
      if (await store.saveRoom(result.room, room.version)) return result;
      // Wait a random moment, longer each time, so a whole class joining at
      // once spreads out instead of colliding again and again.
      await new Promise(r => setTimeout(r, Math.random() * Math.min(20 * 2 ** tries, 500)));
    }
    throw new Error(`Room ${roomId} is too busy to save`);
  }

  async function broadcast(room: Room) {
    // A whole class joins within seconds. Wait a moment, and if the lobby has
    // changed again by then, leave the telling to whoever changed it last.
    if (room.phase === 'lobby') {
      await new Promise(r => setTimeout(r, outside.lobbyPauseMs));
      if ((await store.getRoom(room.id))?.version !== room.version) return;
    }
    const snapshot = game.toSnapshot(room, outside.now());
    const connIds = [room.hostConnId, ...room.players.map(p => p.connId)].filter(id => id !== null);
    const sent = await Promise.all(connIds.map(async id => ({ id, ok: await send(id, snapshot) })));
    for (const { id, ok } of sent) if (!ok) await onDisconnect(id);
  }

  async function updateAndTell(roomId: string, rule: (room: Room) => Result) {
    const result = await update(roomId, rule);
    if (result.ok) await broadcast(result.room);
    return result;
  }

  const fail = (connId: string, code: ErrorCode | 'ignored') =>
    code === 'ignored' ? Promise.resolve(true) : send(connId, { type: 'error', code });

  async function sendState(connId: string, roomId: string) {
    const room = await store.getRoom(roomId);
    if (room) await send(connId, game.toSnapshot(room, outside.now()));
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
    if (oldConnId && oldConnId !== connId) {
      await store.deleteSeat(oldConnId);
      await send(oldConnId, { type: 'replaced' });
      await outside.close(oldConnId);
    }
    await send(connId, hello(result.room));
    await broadcast(result.room);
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
      await send(connId, { type: 'hosting', roomId: id, secret: room.hostSecret });
      return broadcast(room);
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
      await send(connId, { type: 'joined', roomId: room.id, playerId: me.id, secret: me.secret });
      return broadcast(room);
    }
  }

  async function join(connId: string, message: Extract<ClientMessage, { type: 'join' }>) {
    const result = await update(message.roomId, room => game.join(room, connId, message.name, world()));
    if (!result.ok) return fail(connId, result.code);
    const me = result.room.players.find(p => p.connId === connId)!;
    await store.setSeat(connId, { roomId: message.roomId, playerId: me.id });
    await send(connId, { type: 'joined', roomId: message.roomId, playerId: me.id, secret: me.secret });
    await send(connId, game.toSnapshot(result.room, outside.now()));
    await broadcast(result.room);
  }

  async function onMessage(connId: string, raw: string) {
    const message = parse(raw);
    if (!message) return;
    if (message.type === 'ping') {
      await send(connId, { type: 'pong' });
      const seat = await store.getSeat(connId);
      const late = seat && (await updateAndTell(seat.roomId, room => game.catchUp(room, world())));
      if (late?.ok) console.warn(`A timer was lost in room ${late.room.id}. Caught up.`);
      return;
    }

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
    if (message.type === 'host' || message.type === 'join' || message.type === 'rejoin') {
      const { roomId, playerId } = seat;
      const room = await store.getRoom(roomId);
      const me = room?.players.find(p => p.id === playerId && p.connId === connId);
      if (room && playerId === null && room.hostConnId === connId) await send(connId, { type: 'hosting', roomId, secret: room.hostSecret });
      if (me) await send(connId, { type: 'joined', roomId, playerId: me.id, secret: me.secret });
      if (room) await send(connId, game.toSnapshot(room, outside.now()));
      return;
    }

    if (message.type === 'start' || message.type === 'again') {
      const rule = message.type === 'start' ? (room: Room) => game.start(room, world()) : game.again;
      const result = await updateAndTell(seat.roomId, room => (game.isHost(room, connId) ? rule(room) : { ok: false, code: 'ignored' }));
      if (!result.ok) await fail(connId, result.code);
    }
    if (message.type === 'shown' || message.type === 'solved') await onProgress(connId, seat, message);
    if (message.type === 'pass' && seat.playerId !== null) {
      const { playerId } = seat;
      const result = await updateAndTell(seat.roomId, room =>
        room.players.some(p => p.id === playerId && p.connId === connId) ? game.pass(room, playerId, message, world()) : { ok: false, code: 'ignored' });
      if (!result.ok) await sendState(connId, seat.roomId); // lost a race: show them what is true now
    }
  }

  // Changes nothing that anyone can see, so nobody is told.
  async function onProgress(connId: string, { roomId, playerId }: Seat, message: Extract<ClientMessage, { type: 'shown' | 'solved' }>) {
    await update(roomId, room => {
      if (playerId === null || !room.players.some(p => p.id === playerId && p.connId === connId)) return { ok: false, code: 'ignored' };
      return message.type === 'shown' ? game.shown(room, playerId, message, world()) : game.solved(room, playerId, message);
    });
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
  switch (m.type) {
    case 'ping': return { type: 'ping' };
    case 'start': return { type: 'start' };
    case 'again': return { type: 'again' };
    case 'host': return text('name') ? { type: 'host', name: m.name as string } : text('roomId', 'secret') ? { type: 'host', roomId: m.roomId as string, secret: m.secret as string } : { type: 'host' };
    case 'join': return text('roomId', 'name') ? { type: 'join', roomId: (m.roomId as string).toUpperCase(), name: m.name as string } : null;
    case 'rejoin': return text('roomId', 'playerId', 'secret') ? { type: 'rejoin', roomId: m.roomId as string, playerId: m.playerId as string, secret: m.secret as string } : null;
    case 'shown':
    case 'solved': return text('roundId') && Number.isInteger(m.passSeq) ? { type: m.type, roundId: m.roundId as string, passSeq: m.passSeq as number } : null;
    case 'pass': return text('roundId', 'targetId') && Number.isInteger(m.passSeq) ? { type: 'pass', roundId: m.roundId as string, passSeq: m.passSeq as number, targetId: m.targetId as string } : null;
    default: return null;
  }
}
