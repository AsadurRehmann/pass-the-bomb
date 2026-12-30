import { describe, expect, it } from 'vitest';
import * as game from './game.ts';
import type { Result, Room, Timer, World } from './game.ts';
import { HOST_GRACE_MS, MAX_TIMERS, SCREEN_GRACE_MS } from '../shared/constants.ts';

let ids = 0;
const world = (over: Partial<World> = {}): World => ({ now: 1000, random: () => 0, newId: () => `id${++ids}`, settings: game.SETTINGS, ...over });

function ok(result: Result) {
  if (!result.ok) throw new Error(`Refused: ${result.code}`);
  return result;
}

// A lobby with these players, each on connection "c-<name>".
function lobby(...names: string[]): Room {
  let room = game.createRoom('TEST', 'c-host', world());
  for (const name of names) room = ok(game.join(room, `c-${name}`, name, world())).room;
  return room;
}

// A started game where the first player holds the bomb (random is always 0).
function live(...names: string[]) {
  const { room, timers } = ok(game.start(lobby(...names), world()));
  return { room, timers, fuse: timers.find(t => t.type === 'fuse')!, hold: timers.find(t => t.type === 'hold')! };
}

const id = (room: Room, name: string) => room.players.find(p => p.name === name)!.id;
const nameOf = (room: Room, playerId: string | null) => room.players.find(p => p.id === playerId)?.name ?? null;
const holder = (room: Room) => nameOf(room, room.holderId);
const alive = (room: Room) => room.players.filter(p => p.alive).map(p => p.name);
const passTo = (room: Room, from: string, to: string, over = {}) =>
  game.pass(room, id(room, from), { roundId: room.roundId!, passSeq: room.passSeq, targetId: id(room, to), ...over }, world());
const drop = (room: Room, name: string) => ok(game.disconnect(room, `c-${name}`, world())).room;
const back = (room: Room, name: string, over: Partial<World> = {}) => {
  const p = room.players.find(p => p.name === name)!;
  return ok(game.rejoin(room, `c2-${name}`, p.id, p.secret, world(over))).room;
};
const fire = (room: Room, timer: Timer) => game.timerFired(room, timer, world());

describe('joining', () => {
  it('cleans names and refuses bad, taken and late ones', () => {
    const room = lobby('Ann');
    expect(ok(game.join(room, 'x', '  Big \n Dave ', world())).room.players[1]!.name).toBe('Big Dave');
    expect(game.join(room, 'x', ' \u200b ', world())).toEqual({ ok: false, code: 'bad-name' });
    expect(game.join(room, 'x', 'Thirteen char', world())).toEqual({ ok: false, code: 'bad-name' });
    expect(game.join(room, 'x', 'ann', world())).toEqual({ ok: false, code: 'name-taken' });
    expect(game.join(live('Ann', 'Bob').room, 'x', 'Cat', world())).toEqual({ ok: false, code: 'started' });
  });

  it('gives a name away if its phone left the lobby', () => {
    const room = ok(game.join(drop(lobby('Ann', 'Bob'), 'Ann'), 'new', 'Ann', world())).room;
    expect(room.players).toHaveLength(2);
    expect(room.players.find(p => p.name === 'Ann')!.connId).toBe('new');
  });

  it('stops at 40 players', () => {
    const room = lobby(...Array.from({ length: 40 }, (_, i) => `P${i}`));
    expect(game.join(room, 'x', 'Late', world())).toEqual({ ok: false, code: 'full' });
  });

  it('needs two connected players to start', () => {
    expect(game.start(lobby('Ann'), world())).toEqual({ ok: false, code: 'too-few' });
    expect(game.start(drop(lobby('Ann', 'Bob'), 'Bob'), world())).toEqual({ ok: false, code: 'too-few' });
  });
});

describe('passing', () => {
  it('moves the bomb without touching the fuse', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    const next = ok(passTo(room, 'Ann', 'Bob'));
    expect(holder(next.room)).toBe('Bob');
    expect(next.room.roundId).toBe(room.roundId);
    expect(next.timers.map(t => t.type)).toEqual(['hold']);
  });

  it('counts passes, but not round starts, forced moves or refused passes', () => {
    const { room, hold } = live('Ann', 'Bob', 'Cat');
    expect(room.passes).toBe(0);
    const forced = ok(fire(room, hold)).room;
    expect(forced.passes).toBe(0);
    const from = holder(forced)!, to = ['Ann', 'Bob', 'Cat'].find(n => n !== from)!;
    const passed = ok(passTo(forced, from, to)).room;
    expect(passed.passes).toBe(1);
    expect(passTo(passed, from, to).ok).toBe(false);
    expect(game.toSnapshot(passed, 0).passes).toBe(1);
  });

  it('ignores the second half of a double pass', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    const first = ok(passTo(room, 'Ann', 'Bob')).room;
    const stale = { passSeq: room.passSeq };
    expect(passTo(first, 'Ann', 'Cat', stale).ok).toBe(false);
    expect(passTo(first, 'Ann', 'Cat').ok).toBe(false); // even with a fresh passSeq, Ann is not holding
  });

  it('ignores an old pass after the bomb comes back to the same player', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    let next = ok(passTo(room, 'Ann', 'Bob')).room;
    next = ok(passTo(next, 'Bob', 'Ann')).room;
    expect(passTo(next, 'Ann', 'Cat', { passSeq: room.passSeq }).ok).toBe(false);
  });

  it('is only allowed for the holder, to someone else who is alive and here', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    expect(passTo(room, 'Bob', 'Cat').ok).toBe(false);
    expect(passTo(room, 'Ann', 'Ann').ok).toBe(false);
    expect(passTo(room, 'Ann', 'Bob', { targetId: 'nobody' }).ok).toBe(false);
    expect(passTo(room, 'Ann', 'Bob', { roundId: 'old' }).ok).toBe(false);
    expect(passTo(drop(room, 'Bob'), 'Ann', 'Bob').ok).toBe(false);
    const exploded = ok(fire(room, fuse)).room;
    expect(passTo(exploded, 'Ann', 'Bob').ok).toBe(false);
  });
});

describe('the fuse', () => {
  it('lasts whole seconds between the limits', () => {
    const fuse = (random: number) => ok(game.start(lobby('Ann', 'Bob'), world({ random: () => random }))).timers.find(t => t.type === 'fuse')!.delayMs;
    expect(fuse(0)).toBe(10_000);
    expect(fuse(0.9999)).toBe(20_000);
  });

  it('takes out whoever holds the bomb when it fires, not who had it first', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const exploded = ok(fire(ok(passTo(room, 'Ann', 'Bob')).room, fuse)).room;
    expect(exploded.phase).toBe('exploded');
    expect(nameOf(exploded, exploded.victimId)).toBe('Bob');
    expect(alive(exploded)).toEqual(['Ann', 'Cat']);
  });

  it('is ignored when it arrives twice or belongs to an old round', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const exploded = ok(fire(room, fuse));
    expect(fire(exploded.room, fuse).ok).toBe(false);
    const second = ok(fire(exploded.room, exploded.timers[0]!)).room;
    expect(second.phase).toBe('live');
    expect(fire(second, fuse).ok).toBe(false);
    expect(fire(second, exploded.timers[0]!).ok).toBe(false); // "next round" twice
  });

  it('never appears in what players are sent', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const text = JSON.stringify(game.toSnapshot(room, 1000));
    expect(text).not.toMatch(/fuse|delay|secret|connId/i);
    expect(text).not.toContain(String(fuse.delayMs));
    for (const p of room.players) expect(text).not.toContain(p.secret);
    expect(text).not.toContain(room.hostSecret);
  });
});

describe('holding too long', () => {
  it('moves the bomb to someone else', () => {
    const { room, hold } = live('Ann', 'Bob', 'Cat');
    const next = ok(fire(room, hold)).room;
    expect(holder(next)).toBe('Bob');
    expect(next.move).toBe('forced');
  });

  it('does nothing if the bomb was already passed', () => {
    const { room, hold } = live('Ann', 'Bob', 'Cat');
    expect(fire(ok(passTo(room, 'Ann', 'Bob')).room, hold).ok).toBe(false);
  });
});

describe('disconnecting', () => {
  it('moves the bomb on when the holder leaves, and only then', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    expect(holder(drop(room, 'Ann'))).toBe('Bob');
    expect(drop(room, 'Cat')).toMatchObject({ holderId: room.holderId, passSeq: room.passSeq });
  });

  it('lets a player back into the same seat during the round', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const exploded = ok(fire(back(drop(room, 'Cat'), 'Cat'), fuse)).room;
    expect(alive(exploded)).toEqual(['Bob', 'Cat']);
  });

  it('puts players out if they are still gone when the round ends', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat', 'Dan');
    const exploded = ok(fire(drop(room, 'Cat'), fuse)).room;
    expect(alive(exploded)).toEqual(['Bob', 'Dan']);
    expect(exploded.goneIds).toEqual([id(room, 'Cat')]);
    expect(nameOf(exploded, exploded.victimId)).toBe('Ann');
  });

  it('ignores the old connection closing after a reconnect', () => {
    const { room } = live('Ann', 'Bob');
    expect(game.disconnect(back(room, 'Ann'), 'c-Ann', world()).ok).toBe(false);
  });

  it('refuses a seat without its secret', () => {
    const { room } = live('Ann', 'Bob');
    expect(game.rejoin(room, 'x', id(room, 'Ann'), 'guess', world())).toEqual({ ok: false, code: 'bad-seat' });
  });
});

describe('the last two players', () => {
  it('ends with the other one winning', () => {
    const { room, fuse } = live('Ann', 'Bob');
    const exploded = ok(fire(room, fuse));
    expect(exploded.room.phase).toBe('exploded');
    const over = ok(fire(exploded.room, exploded.timers[0]!));
    expect(over.room.phase).toBe('over');
    expect(nameOf(over.room, over.room.winnerId)).toBe('Bob');
    expect(over.timers).toEqual([]);
  });

  it('still crowns the winner if they drop during the explosion', () => {
    const { room, fuse } = live('Ann', 'Bob');
    const exploded = ok(fire(room, fuse));
    const over = ok(fire(drop(exploded.room, 'Bob'), exploded.timers[0]!)).room;
    expect(nameOf(over, over.winnerId)).toBe('Bob');
  });

  it('cannot be won by switching your phone off while holding', () => {
    const { room, fuse } = live('Ann', 'Bob');
    const left = drop(room, 'Ann');
    expect(holder(left)).toBe('Bob');
    const over = ok(fire(left, fuse)).room;
    expect(over.phase).toBe('over');
    expect(nameOf(over, over.winnerId)).toBe('Bob');
  });

  it('hands the bomb to a returning player if the other held it too long', () => {
    const { room, hold } = live('Ann', 'Bob');
    const alone = drop(room, 'Bob');
    expect(fire(alone, hold).ok).toBe(false); // nobody to give it to
    expect(holder(back(alone, 'Bob', { now: 2000 }))).toBe('Ann'); // Ann still has time
    expect(holder(back(alone, 'Bob', { now: 9500 }))).toBe('Bob'); // Ann ran out
  });

  it('has no winner if both leave', () => {
    const { room, fuse } = live('Ann', 'Bob');
    const over = ok(fire(drop(drop(room, 'Bob'), 'Ann'), fuse)).room;
    expect(over).toMatchObject({ phase: 'over', winnerId: null });
  });
});

// SQS can lose or hold back a timer. A game must never freeze because of it.
describe('lost timers', () => {
  const at = (room: Room, now: number) => game.catchUp(room, world({ now }));
  const LATE = 1000;

  it('explodes a round whose fuse never arrived, but only once it is clearly late', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const due = 1000 + fuse.delayMs;
    const held = { ...room, holdStartedAt: due }; // the hold itself is fine
    expect(at(held, due + LATE - 1).ok).toBe(false);
    const { room: next, timers } = ok(at(held, due + LATE));
    expect(next.phase).toBe('exploded');
    expect(nameOf(next, next.victimId)).toBe('Ann');
    expect(timers.map(t => t.type)).toEqual(['next']);
    expect(fire(next, fuse).ok).toBe(false); // the lost fuse turning up later changes nothing
  });

  it('moves the bomb on when the hold limit never arrived', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    const limit = 1000 + game.SETTINGS.holdLimitMs;
    expect(at(room, limit + LATE - 1).ok).toBe(false);
    expect(ok(at(room, limit + LATE)).room).toMatchObject({ phase: 'live', move: 'forced' });
  });

  it('starts the next round when that timer never arrived', () => {
    const { room, fuse } = live('Ann', 'Bob', 'Cat');
    const boom = ok(game.timerFired(room, fuse, world({ now: 50_000 }))).room;
    const due = 50_000 + game.SETTINGS.explosionPauseMs;
    expect(at(boom, due + LATE - 1).ok).toBe(false);
    expect(ok(at(boom, due + LATE)).room.phase).toBe('live');
  });

  it('leaves a lobby and a finished game alone', () => {
    expect(at(lobby('Ann', 'Bob'), 1e12).ok).toBe(false);
  });

  it('never shows anyone when the fuse ends', () => {
    const { room } = live('Ann', 'Bob');
    expect(Object.keys(game.toSnapshot(room, 0)).filter(k => /due|fuse|explodes/i.test(k))).toEqual([]);
    expect(JSON.stringify(game.toSnapshot(room, 0))).not.toContain(String(room.dueAt));
  });
});

// "I'm playing too": the room's creator is also one of the players.
describe('a host who plays', () => {
  const G = HOST_GRACE_MS;
  function party(...names: string[]) {
    let room = ok(game.createPlayingRoom('TEST', 'c-Ann', 'Ann', world())).room;
    for (const name of names) room = ok(game.join(room, `c-${name}`, name, world())).room;
    return room;
  }
  const gone = (room: Room, name: string, now = 1000) => ok(game.disconnect(room, `c-${name}`, world({ now })));
  const hostName = (room: Room) => nameOf(room, game.toSnapshot(room, 0).hostId);
  const over = (room: Room) => { // play until someone wins
    let r = ok(game.start(room, world())).room;
    for (let i = 0; i < 50 && r.phase !== 'over'; i++) r = ok(game.catchUp(r, world({ now: r.dueAt + 5000 }))).room;
    return r;
  };

  it('has a seat, and is the only one with the controls', () => {
    const room = party('Bob');
    expect(room.players.map(p => p.name)).toEqual(['Ann', 'Bob']);
    expect(game.isHost(room, 'c-Ann')).toBe(true);
    expect(game.isHost(room, 'c-Bob')).toBe(false);
    expect(game.toSnapshot(room, 0)).toMatchObject({ hostId: id(room, 'Ann'), bigScreen: false });
    expect(game.toSnapshot(lobby('Ann'), 0)).toMatchObject({ hostId: null, bigScreen: true });
  });

  it('needs a proper nickname', () => {
    expect(game.createPlayingRoom('TEST', 'c', '  ', world())).toEqual({ ok: false, code: 'bad-name' });
  });

  it('can go out, and the rounds carry on without them', () => {
    let room = ok(game.start(party('Bob', 'Cat'), world())).room; // Ann holds it first
    room = ok(game.catchUp(room, world({ now: room.dueAt + 5000 }))).room;
    expect(nameOf(room, room.victimId)).toBe('Ann');
    room = ok(game.catchUp(room, world({ now: room.dueAt + 5000 }))).room;
    expect(room.phase).toBe('live');
    expect(alive(room)).toEqual(['Bob', 'Cat']);
    expect(hostName(room)).toBe('Ann'); // still host, so they can start the next game
  });

  it('keeps the controls through a refresh', () => {
    const { room, timers } = gone(party('Bob'), 'Ann');
    expect(hostName(room)).toBeNull();
    expect(game.isHost(room, 'c-Bob')).toBe(false);
    const again = back(room, 'Ann');
    expect(hostName(again)).toBe('Ann');
    expect(fire(again, timers.find(t => t.type === 'host')!).ok).toBe(false); // too late, they are back
  });

  it('hands the controls to the next player if the host stays away, and gives them back', () => {
    const { room, timers } = gone(party('Bob', 'Cat'), 'Ann');
    const timer = timers.find(t => t.type === 'host')!;
    expect(timer.delayMs).toBe(G);
    const handed = ok(fire(room, timer)).room;
    expect(hostName(handed)).toBe('Bob');
    expect(game.isHost(handed, 'c-Bob')).toBe(true);
    expect(game.isHost(handed, 'c-Cat')).toBe(false);
    expect(hostName(gone(handed, 'Bob').room)).toBe('Cat'); // the stand-in leaves too
    const returned = back(handed, 'Ann');
    expect(hostName(returned)).toBe('Ann');
    expect(game.isHost(returned, 'c-Bob')).toBe(false);
  });

  it('ignores the timer from an earlier disconnect', () => {
    const first = gone(party('Bob'), 'Ann', 1000);
    const again = ok(game.disconnect(back(first.room, 'Ann'), 'c2-Ann', world({ now: 5000 }))).room;
    expect(fire(again, first.timers.find(t => t.type === 'host')!).ok).toBe(false);
  });

  it('hands over even if that timer is lost, once and in any phase', () => {
    const { room } = gone(party('Bob', 'Cat'), 'Ann', 1000);
    expect(game.catchUp(room, world({ now: 1000 + G })).ok).toBe(false);
    const handed = ok(game.catchUp(room, world({ now: 1000 + G + 1000 }))).room;
    expect(hostName(handed)).toBe('Bob');
    expect(game.catchUp(handed, world({ now: 1e9 })).ok).toBe(false);
  });

  it('finds a host among whoever comes back, if everyone had left', () => {
    let room = gone(party('Bob'), 'Bob', 1000).room;
    room = gone(room, 'Ann', 1000).room;
    room = back(room, 'Bob', { now: 1000 + G + 1 });
    expect(hostName(room)).toBe('Bob');
  });

  it('moves the bomb on and keeps playing when the host leaves holding it', () => {
    const live = ok(game.start(party('Bob', 'Cat'), world())).room;
    const { room, timers } = gone(live, 'Ann');
    expect(holder(room)).not.toBe('Ann');
    expect(timers.map(t => t.type).sort()).toEqual(['hold', 'host']);
  });

  it('never lets someone take the name of a host who is only refreshing', () => {
    const { room } = gone(party('Bob'), 'Ann');
    expect(game.join(room, 'thief', 'ann', world())).toEqual({ ok: false, code: 'name-taken' });
  });

  it('plays again in the same room, without those who left', () => {
    let room = over(party('Bob', 'Cat', 'Dan'));
    room = gone(room, 'Cat').room;
    const next = ok(game.again(room)).room;
    expect(next).toMatchObject({ phase: 'lobby', winnerId: null, victimId: null, holderId: null, roundId: null, passes: 0, goneIds: [] });
    expect(alive(next)).toEqual(['Ann', 'Bob', 'Dan']);
    expect(ok(game.join(next, 'c-Eve', 'Eve', world())).room.players).toHaveLength(4);
    expect(ok(game.start(next, world())).room.phase).toBe('live');
    expect(game.again(next).ok).toBe(false); // only from the end of a game
  });

  it('plays again when the creator is gone, and keeps their seat for them', () => {
    const { room, timers } = gone(over(party('Bob', 'Cat')), 'Ann');
    const handed = ok(fire(room, timers.find(t => t.type === 'host')!)).room;
    const next = ok(game.again(handed)).room;
    expect(hostName(next)).toBe('Bob');
    expect(hostName(back(next, 'Ann'))).toBe('Ann');
  });

  it('tells the host nothing about the fuse', () => {
    const room = ok(game.start(party('Bob'), world({ now: 123_456 }))).room;
    const seen = JSON.stringify(game.toSnapshot(room, 123_456));
    expect(seen).not.toContain(String(room.dueAt));
    expect(seen).not.toMatch(/due|fuse|secret|gone[A-Z]?t/i);
  });
});

// Our timers start each other: fuse, next round, fuse. AWS would stop such a
// chain after 16 runs, so its protection is off and these are ours.
describe('the chain of timers always stops', () => {
  const screenGone = (room: Room, now = 1000) => ok(game.disconnect(room, 'c-host', world({ now })));
  const played = () => { // two rounds in, with every kind of timer left over from before
    const { room, fuse, hold } = live('Ann', 'Bob', 'Cat', 'Dan');
    const boom = ok(fire(room, fuse));
    return { room: ok(fire(boom.room, boom.timers[0]!)).room, old: [fuse, hold, ...boom.timers] };
  };

  it('drops every old timer without sending another', () => {
    const { room, old } = played();
    expect(old.map(t => t.type)).toEqual(['fuse', 'hold', 'next']);
    for (const timer of old) expect(fire(room, timer)).toEqual({ ok: false, code: 'ignored' });
  });

  it('drops every timer once the game is over, or back in the lobby', () => {
    const { room, old } = played();
    const now: Timer[] = [...old, ...(['fuse', 'next'] as const).map(type => ({ type, roomId: 'TEST', roundId: room.roundId!, delayMs: 0 })), { type: 'hold', roomId: 'TEST', roundId: room.roundId!, passSeq: room.passSeq, delayMs: 0 }];
    const over: Room = { ...room, phase: 'over' };
    for (const timer of now) for (const r of [over, ok(game.again(over)).room]) expect(fire(r, timer).ok).toBe(false);
    expect(game.catchUp(over, world({ now: 1e12 })).ok).toBe(false);
  });

  it('sends at most a fuse, a hold and a next for each step', () => {
    let { room, timers } = live('Ann', 'Bob', 'Cat', 'Dan') as { room: Room; timers: Timer[] };
    let sent = timers.length;
    for (let i = 0; i < 20 && room.phase !== 'over'; i++) {
      const result = ok(fire(room, timers.find(t => t.type !== 'hold')!));
      ({ room, timers } = result);
      sent += timers.length;
    }
    expect(room.phase).toBe('over');
    expect(sent).toBe(3 * 3); // three rounds
    expect(room.timers).toBe(sent);
  });

  it('ends the game at the cap, and sends nothing more', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    const near = { ...room, timers: MAX_TIMERS - 1 };
    const last = ok(passTo(near, 'Ann', 'Bob'));
    expect(last.room.phase).toBe('live');
    expect(last.timers).toHaveLength(1);
    const capped = ok(passTo(last.room, 'Bob', 'Ann'));
    expect(capped.timers).toEqual([]);
    expect(capped.room).toMatchObject({ phase: 'over', winnerId: null, stopped: 'too-long' });
    for (const timer of last.timers) expect(fire(capped.room, timer).ok).toBe(false);
  });

  it('counts from nothing again in the next game', () => {
    const { room } = live('Ann', 'Bob', 'Cat');
    const over = ok(passTo({ ...room, timers: MAX_TIMERS }, 'Ann', 'Bob')).room;
    const next = ok(game.start(ok(game.again(over)).room, world())).room;
    expect(next).toMatchObject({ phase: 'live', stopped: null, timers: 2 });
  });

  it('leaves plenty of room for the longest fair game', () => {
    // 39 rounds of 20 seconds, with a pass every 2 seconds, faster than any task.
    expect(39 * (2 + 20 / 2)).toBeLessThan(MAX_TIMERS / 2);
  });

  it('plays on while the big screen refreshes', () => {
    const { room, timers } = screenGone(live('Ann', 'Bob', 'Cat').room);
    expect(timers).toMatchObject([{ type: 'screen', delayMs: SCREEN_GRACE_MS }]);
    expect(room.phase).toBe('live');
    const back = ok(game.reclaimHost(room, 'c-host2', room.hostSecret)).room;
    expect(fire(back, timers[0]!).ok).toBe(false);
    expect(ok(game.catchUp(back, world({ now: 1000 + 10 * SCREEN_GRACE_MS }))).room.stopped).toBeNull();
  });

  it('ends the game when the big screen stays away', () => {
    const { room, timers } = screenGone(live('Ann', 'Bob', 'Cat').room);
    const over = ok(fire(room, timers[0]!));
    expect(over.room).toMatchObject({ phase: 'over', winnerId: null, holderId: null, stopped: 'no-host' });
    expect(over.timers).toEqual([]);
    expect(game.toSnapshot(over.room, 0).stopped).toBe('no-host');
  });

  it('ends it even if that timer is lost, but not early', () => {
    const { room } = screenGone(live('Ann', 'Bob', 'Cat').room);
    const steady = { ...room, dueAt: 1e9, holdStartedAt: 1e9 };
    expect(game.catchUp(steady, world({ now: 1000 + SCREEN_GRACE_MS + 999 })).ok).toBe(false);
    expect(ok(game.catchUp(steady, world({ now: 1000 + SCREEN_GRACE_MS + 1000 }))).room.stopped).toBe('no-host');
  });

  it('starts the minute again if the big screen leaves twice', () => {
    const first = screenGone(live('Ann', 'Bob', 'Cat').room, 1000);
    const back = ok(game.reclaimHost(first.room, 'c-host', first.room.hostSecret)).room;
    const second = screenGone(back, 30_000);
    expect(fire(second.room, first.timers[0]!).ok).toBe(false);
    expect(ok(fire(second.room, second.timers[0]!)).room.phase).toBe('over');
  });

  it('needs no timer for a big screen that leaves the lobby or a finished game', () => {
    expect(screenGone(lobby('Ann', 'Bob')).timers).toEqual([]);
    expect(screenGone({ ...live('Ann', 'Bob').room, phase: 'over' }).timers).toEqual([]);
  });

  it('never ends a game because a host who plays has left', () => {
    let room = ok(game.createPlayingRoom('TEST', 'c-Ann', 'Ann', world())).room;
    for (const name of ['Bob', 'Cat']) room = ok(game.join(room, `c-${name}`, name, world())).room;
    const left = ok(game.disconnect(ok(game.start(room, world())).room, 'c-Ann', world()));
    expect(left.timers.map(t => t.type)).not.toContain('screen');
    const later = ok(game.catchUp({ ...left.room, dueAt: 1e9, holdStartedAt: 1e9 }, world({ now: 1000 + 10 * SCREEN_GRACE_MS }))).room;
    expect(later).toMatchObject({ phase: 'live', stopped: null }); // someone stood in
  });
});
