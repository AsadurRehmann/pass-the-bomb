// The rules of the game. Pure functions only: no sockets, timers, storage or
// AWS. Each one takes a room and returns the next room, or says why not.
import type { ErrorCode, Phase, Snapshot, TaskKind } from '../shared/messages.ts';
import { EXPLOSION_PAUSE_MS, FUSE_MAX_S, FUSE_MIN_S, HOST_GRACE_MS, HOLD_LIMIT_MS, MAX_PLAYERS, MAX_TIMERS, NAME_MAX, SCREEN_GRACE_MS } from '../shared/constants.ts';

export type Player = { id: string; name: string; secret: string; connId: string | null; alive: boolean };

export type Room = {
  id: string;
  version: number;
  hostSecret: string;
  hostConnId: string | null; // the projector
  hostGoneAt: number | null; // since when the projector has been away
  // When a player hosts instead: whoever created the room, since when they have
  // been away, and who has the controls until they come back.
  creatorId: string | null;
  creatorGoneAt: number | null;
  standInId: string | null;
  phase: Phase;
  players: Player[];
  roundId: string | null;
  passSeq: number;
  passes: number;
  holderId: string | null;
  move: Snapshot['move'];
  fromId: string | null;
  task: Snapshot['task'];
  roundStartedAt: number;
  holdStartedAt: number;
  dueAt: number; // when the fuse, or the pause after an explosion, ends. Secret.
  victimId: string | null;
  goneIds: string[];
  winnerId: string | null;
  stopped: Snapshot['stopped'];
  timers: number; // sent in this game, for the hard stop
};

// A message to our future selves. Each one names the moment it belongs to, so
// it can be ignored if the game has moved on.
export type Timer = { roomId: string; roundId: string; delayMs: number } & (
  | { type: 'fuse' }
  | { type: 'hold'; passSeq: number }
  | { type: 'next' }
  | { type: 'host'; goneAt: number }
  | { type: 'screen'; goneAt: number }
);

export type Settings = { fuseMinS: number; fuseMaxS: number; holdLimitMs: number; explosionPauseMs: number };
export const SETTINGS: Settings = {
  fuseMinS: FUSE_MIN_S,
  fuseMaxS: FUSE_MAX_S,
  holdLimitMs: HOLD_LIMIT_MS,
  explosionPauseMs: EXPLOSION_PAUSE_MS,
};

// The outside world, passed in so tests can control it.
export type World = { now: number; random: () => number; newId: () => string; settings: Settings };

export type Change = { ok: true; room: Room; timers: Timer[] };
export type Refusal = { ok: false; code: ErrorCode | 'ignored' };
export type Result = Change | Refusal;

const refuse = (code: Refusal['code']): Refusal => ({ ok: false, code });
const IGNORED = refuse('ignored');
const TASKS: TaskKind[] = ['runaway', 'stroop', 'terms'];

// Work on a copy, and count the version up so clients can spot old snapshots.
function change(room: Room, edit: (next: Room) => Timer[] | void): Change {
  const next = structuredClone(room);
  next.version++;
  let timers = edit(next) ?? [];
  // Our timers start each other, and AWS's protection against endless chains is
  // off for them. This is the hard stop: at the cap the game ends, whatever the
  // reason. Rooms saved by an older version have no count yet.
  next.timers = (next.timers ?? 0) + timers.length;
  if (next.timers > MAX_TIMERS) {
    if (isPlaying(next)) finish(next, null, 'too-long');
    timers = [];
  }
  return { ok: true, room: next, timers };
}

const pick = <T>(list: T[], world: World): T | undefined => list[Math.floor(world.random() * list.length)];
const find = (room: Room, id: string | null) => room.players.find(p => p.id === id);
const isPlaying = (room: Room) => room.phase === 'live' || room.phase === 'exploded';
const isHere = (p: Player) => p.alive && p.connId !== null;

export function createRoom(id: string, hostConnId: string | null, world: World): Room {
  return {
    id, version: 1, hostSecret: world.newId(), hostConnId, hostGoneAt: null, creatorId: null, creatorGoneAt: null, standInId: null, phase: 'lobby', players: [],
    roundId: null, passSeq: 0, passes: 0, holderId: null, move: 'start', fromId: null, task: null,
    roundStartedAt: 0, holdStartedAt: 0, dueAt: 0, victimId: null, goneIds: [], winnerId: null, stopped: null, timers: 0,
  };
}

export function cleanName(raw: string): string {
  return raw.normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
}

const isNameOk = (name: string) => name !== '' && [...name].length <= NAME_MAX;

// A room whose creator plays. Their seat's secret is what makes them host.
export function createPlayingRoom(id: string, connId: string, rawName: string, world: World): Result {
  const name = cleanName(rawName);
  if (!isNameOk(name)) return refuse('bad-name');
  const creator = { id: world.newId(), name, secret: world.newId(), connId, alive: true };
  return { ok: true, room: { ...createRoom(id, null, world), players: [creator], creatorId: creator.id }, timers: [] };
}

// Which player has the controls: the creator, or whoever stands in for them.
function hostPlayer(room: Room): Player | undefined {
  return [room.creatorId, room.standInId].map(id => find(room, id)).find(p => p && p.connId !== null);
}

export const isHost = (room: Room, connId: string) => room.hostConnId === connId || hostPlayer(room)?.connId === connId;

const nextStandIn = (room: Room) => room.players.find(p => p.connId !== null && p.id !== room.creatorId)?.id ?? null;

// The creator has been away too long and nobody has the controls.
const needsHost = (room: Room, now: number) =>
  room.creatorId != null && room.creatorGoneAt !== null && now >= room.creatorGoneAt + HOST_GRACE_MS && !hostPlayer(room) && nextStandIn(room) !== null;

// After a game: back to the lobby with everyone who is still here.
export function again(room: Room): Result {
  if (room.phase !== 'over') return IGNORED;
  return change(room, next => {
    next.players = next.players.filter(p => p.connId !== null || p.id === next.creatorId);
    for (const p of next.players) p.alive = true;
    Object.assign(next, { phase: 'lobby', roundId: null, passSeq: 0, passes: 0, holderId: null, move: 'start', fromId: null, task: null, victimId: null, goneIds: [], winnerId: null, stopped: null, timers: 0 } satisfies Partial<Room>);
  });
}

export function join(room: Room, connId: string, rawName: string, world: World): Result {
  // The phone asked twice because our first answer got lost. It is already in.
  if (room.players.some(p => p.connId === connId)) return change(room, () => {});
  if (room.phase !== 'lobby') return refuse('started');
  const name = cleanName(rawName);
  if (!isNameOk(name)) return refuse('bad-name');
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // A name whose phone has gone can be taken again before the game starts, but
  // never the creator's: they may only be refreshing.
  if (same && (same.connId || same.id === room.creatorId)) return refuse('name-taken');
  const others = room.players.filter(p => p !== same);
  if (others.length >= MAX_PLAYERS) return refuse('full');
  return change(room, next => {
    next.players = [...others, { id: world.newId(), name, secret: world.newId(), connId, alive: true }];
    if (needsHost(next, world.now)) next.standInId = nextStandIn(next);
  });
}

export function rejoin(room: Room, connId: string, playerId: string, secret: string, world: World): Result {
  const player = find(room, playerId);
  if (!player || player.secret !== secret) return refuse('bad-seat');
  return change(room, next => {
    find(next, playerId)!.connId = connId;
    if (playerId === next.creatorId) next.creatorGoneAt = next.standInId = null;
    if (needsHost(next, world.now)) next.standInId = nextStandIn(next);
    // The bomb may have been stuck because nobody else was here to take it.
    const holder = find(next, next.holderId);
    const overdue = world.now - next.holdStartedAt >= world.settings.holdLimitMs;
    if (next.phase === 'live' && holder && holder.id !== playerId && (!isHere(holder) || overdue)) return forceMove(next, world);
  });
}

export function reclaimHost(room: Room, connId: string, secret: string): Result {
  if (room.hostSecret !== secret) return refuse('bad-seat');
  return change(room, next => { next.hostConnId = connId; next.hostGoneAt = null; });
}

export function start(room: Room, world: World): Result {
  if (room.phase !== 'lobby') return IGNORED;
  if (room.players.filter(isHere).length < 2) return refuse('too-few');
  return change(room, next => startRound(next, world));
}

export type PassIntent = { roundId: string; passSeq: number; targetId: string };

export function pass(room: Room, senderId: string, intent: PassIntent, world: World): Result {
  const target = find(room, intent.targetId);
  const allowed =
    room.phase === 'live' &&
    room.holderId === senderId &&
    room.roundId === intent.roundId &&
    room.passSeq === intent.passSeq &&
    target !== undefined && isHere(target) && target.id !== senderId;
  if (!allowed) return IGNORED;
  return change(room, next => {
    next.passes++;
    return giveBomb(next, target.id, 'pass', world);
  });
}

// connId is whichever connection closed. If the player already came back on a
// new one, the old one closing means nothing.
export function disconnect(room: Room, connId: string, world: World): Result {
  if (room.hostConnId === connId) {
    return change(room, next => {
      next.hostConnId = null;
      next.hostGoneAt = world.now;
      // A refresh takes a second. A closed projector ends the game.
      if (isPlaying(next)) return [{ type: 'screen', roomId: next.id, roundId: next.roundId!, goneAt: world.now, delayMs: SCREEN_GRACE_MS }];
    });
  }
  const player = room.players.find(p => p.connId === connId);
  if (!player) return IGNORED;
  return change(room, next => {
    find(next, player.id)!.connId = null;
    const timers: Timer[] = [];
    if (player.id === next.creatorId) {
      next.creatorGoneAt = world.now;
      timers.push({ type: 'host', roomId: next.id, roundId: next.roundId ?? '', goneAt: world.now, delayMs: HOST_GRACE_MS });
    }
    if (player.id === next.standInId) next.standInId = nextStandIn(next);
    if (next.phase === 'live' && next.holderId === player.id) timers.push(...forceMove(next, world));
    return timers;
  });
}

export function timerFired(room: Room, timer: Timer, world: World): Result {
  if (timer.type === 'host') {
    const waiting = room.creatorGoneAt === timer.goneAt && needsHost(room, timer.goneAt + HOST_GRACE_MS);
    return waiting ? change(room, next => { next.standInId = nextStandIn(next); }) : IGNORED;
  }
  if (timer.type === 'screen') return isPlaying(room) && room.hostGoneAt === timer.goneAt ? stopWithoutScreen(room) : IGNORED;
  if (room.roundId !== timer.roundId) return IGNORED;
  switch (timer.type) {
    case 'fuse':
      return room.phase === 'live' ? change(room, next => explode(next, world)) : IGNORED;
    case 'hold': {
      const current = room.phase === 'live' && room.passSeq === timer.passSeq;
      if (!current || candidates(room).length === 0) return IGNORED;
      return change(room, next => forceMove(next, world));
    }
    case 'next':
      return room.phase === 'exploded' ? change(room, next => startRound(next, world)) : IGNORED;
  }
}

const stopWithoutScreen = (room: Room) => change(room, next => finish(next, null, 'no-host'));

// The safety net. A timer can go missing, and a round without a fuse would
// never end. So every keepalive from anyone also asks: is something overdue?
const LATE_MS = 1000; // timers that work are never more than a few tenths late
export function catchUp(room: Room, world: World): Result {
  // Not null, and not missing as in a room saved by an older version.
  if (isPlaying(room) && room.hostGoneAt != null && world.now >= room.hostGoneAt + SCREEN_GRACE_MS + LATE_MS) return stopWithoutScreen(room);
  if (isPlaying(room) && world.now >= room.dueAt + LATE_MS) return change(room, next => (next.phase === 'live' ? explode(next, world) : startRound(next, world)));
  const stalled = room.phase === 'live' && world.now >= room.holdStartedAt + world.settings.holdLimitMs + LATE_MS;
  if (stalled && candidates(room).length > 0) return change(room, next => forceMove(next, world));
  return needsHost(room, world.now - LATE_MS) ? change(room, next => { next.standInId = nextStandIn(next); }) : IGNORED;
}

const candidates = (room: Room) => room.players.filter(p => isHere(p) && p.id !== room.holderId);

function giveBomb(room: Room, toId: string, move: Room['move'], world: World): Timer[] {
  room.fromId = room.holderId;
  room.holderId = toId;
  room.move = move;
  room.passSeq++;
  room.holdStartedAt = world.now;
  room.task = { kind: pick(TASKS, world)!, seed: 1 + Math.floor(world.random() * 1e6) };
  return [{ type: 'hold', roomId: room.id, roundId: room.roundId!, passSeq: room.passSeq, delayMs: world.settings.holdLimitMs }];
}

function forceMove(room: Room, world: World): Timer[] {
  const to = pick(candidates(room), world);
  return to ? giveBomb(room, to.id, 'forced', world) : [];
}

function startRound(room: Room, world: World): Timer[] {
  room.victimId = null;
  room.goneIds = [];
  room.holderId = null;
  const alive = room.players.filter(p => p.alive);
  if (alive.length === 1) return finish(room, alive[0]!.id);
  const first = pick(room.players.filter(isHere), world);
  if (!first) return finish(room, null);
  room.phase = 'live';
  // Random, not counted: a timer left over from a failed write can never match.
  room.roundId = world.newId();
  room.roundStartedAt = world.now;
  const { fuseMinS, fuseMaxS } = world.settings;
  // Whole seconds, because that is all SQS can delay by.
  const seconds = fuseMinS + Math.floor(world.random() * (fuseMaxS - fuseMinS + 1));
  room.dueAt = world.now + seconds * 1000;
  return [
    { type: 'fuse', roomId: room.id, roundId: room.roundId, delayMs: seconds * 1000 },
    ...giveBomb(room, first.id, 'start', world),
  ];
}

// The holder is out, and so is anyone still disconnected. The one exception:
// if the holder is the only player still here, everyone else has left, so the
// holder wins. Otherwise the last two could win by switching off their phone.
function explode(room: Room, world: World): Timer[] {
  const holder = find(room, room.holderId)!;
  const gone = room.players.filter(p => p.alive && p.connId === null && p !== holder);
  const survivors = candidates(room);
  for (const p of gone) p.alive = false;
  room.goneIds = gone.map(p => p.id);
  room.task = null;

  if (survivors.length === 0) {
    if (isHere(holder)) return finish(room, holder.id);
    holder.alive = false;
    return finish(room, null);
  }
  holder.alive = false;
  room.victimId = holder.id;
  room.phase = 'exploded';
  room.dueAt = world.now + world.settings.explosionPauseMs;
  return [{ type: 'next', roomId: room.id, roundId: room.roundId!, delayMs: world.settings.explosionPauseMs }];
}

function finish(room: Room, winnerId: string | null, stopped: Room['stopped'] = null): Timer[] {
  room.phase = 'over';
  room.holderId = null;
  room.task = null;
  room.winnerId = winnerId;
  room.stopped = stopped;
  return [];
}

// What everyone may see. Built field by field, so a new secret in Room can
// never leak by accident.
export function toSnapshot(room: Room, now: number): Snapshot {
  return {
    type: 'state',
    version: room.version,
    roomId: room.id,
    phase: room.phase,
    players: room.players.map(p => ({ id: p.id, name: p.name, alive: p.alive, connected: p.connId !== null })),
    roundId: room.roundId,
    passSeq: room.passSeq,
    passes: room.passes,
    holderId: room.holderId,
    move: room.move,
    fromId: room.fromId,
    task: room.task,
    elapsedMs: room.phase === 'live' ? Math.max(0, now - room.roundStartedAt) : 0,
    victimId: room.victimId,
    goneIds: room.goneIds,
    winnerId: room.winnerId,
    stopped: room.stopped ?? null,
    bigScreen: room.creatorId == null,
    hostId: hostPlayer(room)?.id ?? null,
  };
}
