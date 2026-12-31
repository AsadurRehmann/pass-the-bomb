// The rules of the game. Pure functions only: no sockets, timers, storage or
// AWS. Each one takes a room and returns the next room, or says why not.
import { LINES, type Cause } from '../shared/certificates.ts';
import type { Death, ErrorCode, Phase, Snapshot, TaskKind } from '../shared/messages.ts';
import { EXPLOSION_PAUSE_MS, FUSE_MAX_S, FUSE_MIN_S, HOST_GRACE_MS, MAX_PLAYERS, MAX_TIMERS, MIN_WINDOW_MS, NAME_MAX, OVERTIME_THROWS, SCREEN_GRACE_MS, SHOW_LIMIT_MS, THROW_GRACE_MS, WINDOW_MS } from '../shared/constants.ts';

// key came with the join, so the same phone asking twice gets one seat. Secret.
export type Player = { id: string; name: string; secret: string; key?: string; connId: string | null; lastTask?: TaskKind; alive: boolean };

export type Room = {
  id: string;
  version: number; // of the stored room, for the conditional write
  told?: number; // of what players can see. Missing in rooms from an older version.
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
  lastTask?: TaskKind; // the last one dealt in this room
  roundStartedAt: number;
  holdStartedAt: number;
  holdDueAt: number; // when the bomb moves on by itself, or in overtime explodes
  // The holder's fair chance. Secret, like the fuse.
  windowMs: number; // how long this holder is guaranteed
  shownAt: number | null; // when their phone said the task had appeared
  solved: boolean; // their phone said the task was done. Only for the certificate.
  overtime: number | null; // catches since the fuse ended, null while it burns
  blastAt: number; // in overtime: when the bomb explodes unless it is thrown
  dueAt: number; // when the fuse, or the pause after an explosion, ends. Secret.
  victimId: string | null;
  goneIds: string[];
  deaths: Death[];
  winnerId: string | null;
  stopped: Snapshot['stopped'];
  timers: number; // sent in this game, for the hard stop
};

// A message to our future selves. Each one names the moment it belongs to, so
// it can be ignored if the game has moved on.
export type Timer = { roomId: string; roundId: string; delayMs: number } & (
  | { type: 'fuse' }
  | { type: 'hold'; passSeq: number }
  | { type: 'blast'; passSeq: number }
  | { type: 'next' }
  | { type: 'host'; goneAt: number }
  | { type: 'screen'; goneAt: number }
);

export type Settings = {
  fuseMinS: number; fuseMaxS: number; explosionPauseMs: number;
  windowMs: Record<TaskKind, number>; minWindowMs: Record<TaskKind, number>; overtimeThrows: number; showLimitMs: number; throwGraceMs: number;
  timerStepMs: number; // timers only come in multiples of this: SQS does whole seconds
};
export const SETTINGS: Settings = {
  fuseMinS: FUSE_MIN_S,
  fuseMaxS: FUSE_MAX_S,
  explosionPauseMs: EXPLOSION_PAUSE_MS,
  windowMs: WINDOW_MS,
  minWindowMs: MIN_WINDOW_MS,
  overtimeThrows: OVERTIME_THROWS,
  showLimitMs: SHOW_LIMIT_MS,
  throwGraceMs: THROW_GRACE_MS,
  timerStepMs: 1000,
};

// The outside world, passed in so tests can control it.
export type World = { now: number; random: () => number; newId: () => string; settings: Settings };

export type Change = { ok: true; room: Room; timers: Timer[] };
export type Refusal = { ok: false; code: ErrorCode | 'ignored' };
export type Result = Change | Refusal;

const refuse = (code: Refusal['code']): Refusal => ({ ok: false, code });
const IGNORED = refuse('ignored');
const TASKS = Object.keys(WINDOW_MS) as TaskKind[];

// Work on a copy, and count the version up so clients can spot old snapshots.
// quiet: nobody can see a difference, so nobody needs to be told.
function change(room: Room, edit: (next: Room) => Timer[] | void, quiet = false): Change {
  const next = structuredClone(room);
  next.version++;
  next.told = told(room) + (quiet ? 0 : 1);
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

export const told = (room: Room) => room.told ?? room.version;
export const newSeat = (name: string, connId: string, world: World, key?: string): Player => ({ id: world.newId().slice(0, 8), name, secret: world.newId(), ...(key && { key }), connId, alive: true });
const pick = <T>(list: T[], world: World): T | undefined => list[Math.floor(world.random() * list.length)];
const find = (room: Room, id: string | null) => room.players.find(p => p.id === id);
const isPlaying = (room: Room) => room.phase === 'live' || room.phase === 'exploded';
const isHere = (p: Player) => p.alive && p.connId !== null;

export function createRoom(id: string, hostConnId: string | null, world: World): Room {
  return {
    id, version: 1, told: 1, hostSecret: world.newId(), hostConnId, hostGoneAt: null, creatorId: null, creatorGoneAt: null, standInId: null, phase: 'lobby', players: [],
    roundId: null, passSeq: 0, passes: 0, holderId: null, move: 'start', fromId: null, task: null,
    roundStartedAt: 0, holdStartedAt: 0, holdDueAt: 0, windowMs: 0, shownAt: null, solved: false, overtime: null, blastAt: 0, dueAt: 0, victimId: null, goneIds: [], deaths: [], winnerId: null, stopped: null, timers: 0,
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
  const creator = newSeat(name, connId, world);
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
    Object.assign(next, { phase: 'lobby', roundId: null, passSeq: 0, passes: 0, holderId: null, move: 'start', fromId: null, task: null, victimId: null, goneIds: [], deaths: [], winnerId: null, stopped: null, timers: 0 } satisfies Partial<Room>);
  });
}

export function join(room: Room, connId: string, rawName: string, world: World, key?: string): Result {
  // The phone asked twice because our first answer got lost. It is already in.
  if (room.players.some(p => p.connId === connId)) return change(room, () => {});
  // It is already in, but its connection broke before it heard so.
  const mine = key && room.players.find(p => p.key === key);
  if (mine) return rejoin(room, connId, mine.id, mine.secret, world);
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
    next.players = [...others, newSeat(name, connId, world, key)];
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
    const overdue = next.overtime === null && world.now >= next.holdDueAt;
    if (next.phase === 'live' && holder && holder.id !== playerId && !isStuck(next, world) && (!isHere(holder) || overdue)) return forceMove(next, world);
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
    !isStuck(room, world) &&
    target !== undefined && isHere(target) && target.id !== senderId;
  if (!allowed) return IGNORED;
  return change(room, next => {
    next.passes++;
    return giveBomb(next, target.id, 'pass', world);
  });
}

// The holder's phone says their task is on the screen, so their time starts now.
// It can only bring the end closer, never past the limit for a silent phone.
export function shown(room: Room, senderId: string, intent: Omit<PassIntent, 'targetId'>, world: World): Result {
  const allowed =
    room.phase === 'live' &&
    room.holderId === senderId &&
    room.roundId === intent.roundId &&
    room.passSeq === intent.passSeq &&
    room.shownAt === null &&
    world.now < room.holdStartedAt + world.settings.showLimitMs;
  if (!allowed) return IGNORED;
  return change(room, next => {
    next.shownAt = world.now;
    if (next.overtime !== null) return [blastTimer(next, world)];
  }, true);
}

// The holder's phone says the task is done and they are choosing. Trusted no more
// than it needs to be: it only changes what their certificate says.
export function solved(room: Room, senderId: string, intent: Omit<PassIntent, 'targetId'>): Result {
  const allowed = room.phase === 'live' && room.holderId === senderId && room.roundId === intent.roundId && room.passSeq === intent.passSeq && room.task !== null && !room.solved;
  return allowed ? change(room, next => { next.solved = true; }, true) : IGNORED;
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
    // Leaving does not get rid of a bomb that is stuck to you.
    if (next.phase === 'live' && next.holderId === player.id && !isStuck(next, world)) timers.push(...forceMove(next, world));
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
      return room.phase === 'live' && room.overtime === null ? change(room, next => fuseEnds(next, world)) : IGNORED;
    case 'blast':
      return room.phase === 'live' && room.overtime !== null && room.passSeq === timer.passSeq && isTimeUp(room, world) ? change(room, next => explode(next, world)) : IGNORED;
    case 'hold': {
      const current = room.phase === 'live' && room.passSeq === timer.passSeq;
      if (current && room.overtime !== null) return isTimeUp(room, world) ? change(room, next => explode(next, world)) : IGNORED;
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
  if (room.phase === 'exploded' && world.now >= room.dueAt + LATE_MS) return change(room, next => startRound(next, world));
  if (room.phase === 'live') {
    if (room.overtime !== null && world.now >= room.blastAt + LATE_MS) return change(room, next => explode(next, world));
    if (room.overtime === null && world.now >= room.dueAt + LATE_MS) return change(room, next => fuseEnds(next, world));
  }
  const stalled = room.phase === 'live' && room.overtime === null && world.now >= room.holdDueAt + LATE_MS;
  if (stalled && candidates(room).length > 0) return change(room, next => forceMove(next, world));
  return needsHost(room, world.now - LATE_MS) ? change(room, next => { next.standInId = nextStandIn(next); }) : IGNORED;
}

const candidates = (room: Room) => room.players.filter(p => isHere(p) && p.id !== room.holderId);

// How long this holder is safe for: their window, from when the task appeared.
// A phone that has said nothing yet gets the longest wait allowed.
const windowEnd = (room: Room, { settings }: World) => (room.shownAt ?? room.holdStartedAt + settings.showLimitMs) + room.windowMs + settings.throwGraceMs;
const isTimeUp = (room: Room, world: World) => world.now >= windowEnd(room, world) - 50; // two servers' clocks differ a little
const isStuck = (room: Room, { settings }: World) => room.overtime !== null && room.overtime >= settings.overtimeThrows;
const wholeSteps = (ms: number, { settings }: World) => Math.ceil(Math.max(0, ms) / settings.timerStepMs) * settings.timerStepMs;

function blastTimer(room: Room, world: World): Timer {
  const delayMs = wholeSteps(windowEnd(room, world) - world.now, world);
  room.blastAt = world.now + delayMs;
  return { type: 'blast', roomId: room.id, roundId: room.roundId!, passSeq: room.passSeq, delayMs };
}

// The fuse has burnt down. A holder who has had their fair chance is out now.
// Otherwise the bomb waits for their window to end, and overtime begins.
function fuseEnds(room: Room, world: World): Timer[] {
  if (isTimeUp(room, world) || !isHere(find(room, room.holderId)!)) return explode(room, world);
  room.overtime = 0;
  if (room.shownAt !== null) return [blastTimer(room, world)];
  room.blastAt = room.holdDueAt; // the hold timer ends it, if the phone stays silent
  return [];
}

function giveBomb(room: Room, toId: string, move: Room['move'], world: World): Timer[] {
  room.fromId = room.holderId;
  room.holderId = toId;
  room.move = move;
  room.passSeq++;
  room.holdStartedAt = world.now;
  room.shownAt = null;
  room.solved = false;
  const { windowMs, minWindowMs, overtimeThrows, showLimitMs, throwGraceMs } = world.settings;
  // Never the task everyone has just watched, nor the one this player had last.
  const to = find(room, toId)!;
  const kind = pick(TASKS.filter(t => t !== room.lastTask && t !== to.lastTask), world)!;
  const task = { kind, seed: 1 + Math.floor(world.random() * 1e6) };
  room.task = task;
  room.lastTask = to.lastTask = kind;
  room.windowMs = windowMs[task.kind];
  // Every catch after the fuse has ended gets less time, thrown or forced, and
  // the last one cannot throw at all. So overtime always ends.
  if (room.overtime !== null) {
    room.overtime++;
    room.windowMs -= Math.round(((room.windowMs - minWindowMs[kind]) * Math.min(room.overtime, overtimeThrows)) / overtimeThrows);
    if (isStuck(room, world)) room.task = null;
  }
  const delayMs = wholeSteps(showLimitMs + room.windowMs + throwGraceMs, world);
  room.holdDueAt = room.blastAt = world.now + delayMs;
  return [{ type: 'hold', roomId: room.id, roundId: room.roundId!, passSeq: room.passSeq, delayMs }];
}

function forceMove(room: Room, world: World): Timer[] {
  const to = pick(candidates(room), world);
  return to ? giveBomb(room, to.id, 'forced', world) : [];
}

function startRound(room: Room, world: World): Timer[] {
  room.victimId = null;
  room.goneIds = [];
  room.holderId = null;
  room.overtime = null;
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

// Write the certificate: how it ended, and a line this game has not used yet.
function certify(room: Room, player: Player, world: World) {
  room.deaths ??= []; // missing in a room saved by an older version
  const held = player.id === room.holderId, here = player.connId !== null;
  const task = held ? room.task?.kind ?? null : null;
  const doing: Cause = room.solved ? 'choosing' : task ?? 'overtime';
  const cause = here ? doing : 'left';
  const death: Death = {
    playerId: player.id, cause, task, move: room.move, line: null,
    heldMs: held ? Math.max(0, world.now - (room.shownAt ?? room.holdStartedAt)) : null,
    fromId: held && room.move !== 'start' ? room.fromId : null,
  };
  const used = new Set(room.deaths.map(d => d.line));
  const fits = (line: string) => !used.has(line) && (held || !line.includes('{time}')) && ((death.fromId && room.move === 'pass') || !line.includes('{from}'));
  // Most rounds end in overtime, so those lines share with what they were doing.
  const exact = [...LINES[cause], ...(here && cause !== 'overtime' && room.overtime !== null ? LINES.overtime : [])].filter(fits);
  const general = LINES.any.filter(fits);
  const [first, second] = world.random() < 0.25 ? [general, exact] : [exact, general];
  death.line = pick(first.length > 0 ? first : second, world) ?? null;
  room.deaths.push(death);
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
  for (const p of gone) certify(room, p, world);
  // The victim comes last, so the newest certificate is the one on the projector.
  if (survivors.length > 0 || !isHere(holder)) certify(room, holder, world);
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
    version: told(room),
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
    stuck: room.phase === 'live' && room.overtime !== null && room.task === null,
    elapsedMs: room.phase === 'live' ? Math.max(0, now - room.roundStartedAt) : 0,
    victimId: room.victimId,
    goneIds: room.goneIds,
    deaths: room.deaths ?? [],
    winnerId: room.winnerId,
    stopped: room.stopped ?? null,
    bigScreen: room.creatorId == null,
    hostId: hostPlayer(room)?.id ?? null,
  };
}
