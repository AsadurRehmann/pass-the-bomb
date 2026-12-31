import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage, Snapshot } from '../shared/messages.ts';
import { FUSE_MIN_S, MOOD_STARTS_MS } from '../shared/constants.ts';
import { SETTINGS, type Settings, type Timer } from './game.ts';
import { createService, parse, type Outside, type Store } from './service.ts';
import { dynamoStore } from './aws/dynamo-store.ts';
import { memoryStore } from './memory-store.ts';
import { startWsServer } from './ws-server.ts';
import { addBots } from './bots.ts';
import WebSocket from 'ws';
import dynalite from 'dynalite';
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

// A service with fake phones. Every store call takes a moment, so two messages
// sent together really do overlap. With no lobby pause, nothing waits at all.
// Most tests are not about the fair window, so by default there is none.
const NO_WINDOW: Settings = { ...SETTINGS, windowMs: { runaway: 0, stroop: 0, terms: 0 }, minWindowMs: 0, showLimitMs: 0, throwGraceMs: 0 };

function makeSetup(memory: Store = memoryStore(), lobbyPauseMs = 20, settings = NO_WINDOW) {
  const timers: Timer[] = [];
  const inbox = new Map<string, ServerMessage[]>();
  const dead = new Set<string>();
  const store = { ...memory, async getRoom(id: string) { const r = await memory.getRoom(id); if (lobbyPauseMs) await new Promise(f => setTimeout(f, 1)); return r; } };
  const saveRoom = vi.spyOn(store, 'saveRoom');
  let n = 0;
  const outside: Outside = {
    store, settings, now: () => Date.now(), random: () => 0, newId: () => `id${++n}`,
    async schedule(t) { timers.push(t); },
    async send(c, m) { if (dead.has(c)) return false; inbox.set(c, [...(inbox.get(c) ?? []), m]); return true; },
    async close() {},
    lobbyPauseMs,
  };
  const service = createService(outside);
  const say = (c: string, m: object) => service.onMessage(c, JSON.stringify(m));
  const all = (c: string) => inbox.get(c) ?? [];
  const last = <T extends ServerMessage['type']>(c: string, type: T) => all(c).filter(m => m.type === type).at(-1) as Extract<ServerMessage, { type: T }>;
  const state = (c = 'host') => all(c).filter((m): m is Snapshot => m.type === 'state').reduce((a, b) => (b.version > a.version ? b : a));
  async function startGame(...names: string[]) {
    await say('host', { type: 'host' });
    const { roomId } = last('host', 'hosting');
    for (const name of names) await say(name, { type: 'join', roomId, name });
    await say('host', { type: 'start' });
    return roomId;
  }
  const sent = () => [...inbox.values()].flat().length;
  const nameOf = (id: string | null) => state().players.find(p => p.id === id)?.name;
  const idOf = (name: string) => state().players.find(p => p.name === name)!.id;
  return { service, outside, store, say, all, last, state, startGame, timers, dead, nameOf, idOf, saveRoom, sent };
}

// The real DynamoDB code against a small local emulator.
let stopDynamo = () => {};
afterAll(() => stopDynamo());
async function emulatedDynamo() {
  stopDynamo();
  const server = dynalite({ createTableMs: 0 });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  stopDynamo = () => void server.close();
  const client = new DynamoDBClient({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, region: 'ap-south-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
  await client.send(new CreateTableCommand({ TableName: 'Rooms', BillingMode: 'PAY_PER_REQUEST', KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }], AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }] }));
  await new Promise(r => setTimeout(r, 50));
  return dynamoStore(DynamoDBDocumentClient.from(client), 'Rooms');
}

describe.each(['memory', 'dynamodb'])('races with %s', kind => {
  const setup = async () => makeSetup(kind === 'dynamodb' ? await emulatedDynamo() : undefined, 250);

  it('lets only one of two simultaneous passes through', async () => {
    const t = await setup();
    await t.startGame('Ann', 'Bob', 'Cat');
    const { roundId, passSeq } = t.state();
    const pass = (to: string) => t.say('Ann', { type: 'pass', roundId, passSeq, targetId: t.idOf(to) });
    await Promise.all([pass('Bob'), pass('Cat'), pass('Bob')]);
    expect(t.state().passSeq).toBe(passSeq + 1);
    expect(['Bob', 'Cat']).toContain(t.nameOf(t.state().holderId));
    expect((await Promise.all(t.saveRoom.mock.results.map(r => r.value))).filter(v => v === false).length).toBeGreaterThan(0); // they did collide
  });

  it('gives one clear result when a pass meets the fuse', async () => {
    const t = await setup();
    await t.startGame('Ann', 'Bob', 'Cat');
    const { roundId, passSeq } = t.state();
    const fuse = t.timers.find(x => x.type === 'fuse')!;
    await Promise.all([t.service.onTimer(fuse), t.say('Ann', { type: 'pass', roundId, passSeq, targetId: t.idOf('Bob') }), t.service.onTimer(fuse)]);
    expect(t.state().phase).toBe('exploded');
    expect(t.state().players.filter(p => !p.alive)).toHaveLength(1);
    expect(t.state().victimId).toBe(t.state().holderId);
  });

  it('seats 40 phones that all join at once', async () => {
    const t = await setup();
    await t.say('host', { type: 'host' });
    const { roomId } = t.last('host', 'hosting');
    await Promise.all(Array.from({ length: 40 }, (_, i) => t.say(`p${i}`, { type: 'join', roomId, name: `P${i}` })));
    expect(t.state().players).toHaveLength(40);
    // Telling everyone about every single join would be about 900 messages.
    expect(t.sent()).toBeLessThan(600);
    // Losing a race costs money and time. Forty at once should need a few tries each, not dozens.
    expect(t.saveRoom.mock.calls.length).toBeLessThan(40 * 8);
  });
});

describe('connections', () => {
  it('schedules the fuse before saving the round it belongs to', async () => {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    const { roomId } = t.last('host', 'hosting');
    for (const name of ['Ann', 'Bob']) await t.say(name, { type: 'join', roomId, name });
    t.saveRoom.mockImplementation(async () => { expect(t.timers.map(x => x.type)).toContain('fuse'); throw new Error('stop here'); });
    await expect(t.say('host', { type: 'start' })).rejects.toThrow('stop here');
  });

  it('treats a phone that cannot be reached as disconnected', async () => {
    const t = makeSetup();
    await t.startGame('Ann', 'Bob', 'Cat');
    t.dead.add('Bob');
    const { roundId, passSeq } = t.state();
    await t.say('Ann', { type: 'pass', roundId, passSeq, targetId: t.idOf('Bob') });
    expect(t.state().players.find(p => p.name === 'Bob')!.connected).toBe(false);
    expect(t.nameOf(t.state().holderId)).not.toBe('Bob');
  });

  it('moves a player to their new connection and ignores the old one closing', async () => {
    const t = makeSetup();
    const roomId = await t.startGame('Ann', 'Bob');
    const { playerId, secret } = t.last('Ann', 'joined');
    await t.say('Ann-2', { type: 'rejoin', roomId, playerId, secret });
    expect(t.last('Ann', 'replaced')).toBeTruthy();
    await t.service.onDisconnect('Ann');
    expect(t.state().players.every(p => p.connected)).toBe(true);
  });

  it('only lets the host start, and only players pass', async () => {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    const { roomId } = t.last('host', 'hosting');
    for (const name of ['Ann', 'Bob']) await t.say(name, { type: 'join', roomId, name });
    await t.say('Ann', { type: 'start' });
    expect(t.state().phase).toBe('lobby');
  });

  it('answers again when a phone repeats itself, without seating it twice', async () => {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    const { roomId } = t.last('host', 'hosting');
    await Promise.all([1, 2, 3].map(() => t.say('Ann', { type: 'join', roomId, name: 'Ann' })));
    await t.say('Ann', { type: 'join', roomId, name: 'Ann' });
    expect(t.state().players).toHaveLength(1);
    expect(t.last('Ann', 'joined').playerId).toBe(t.state().players[0]!.id);
    expect(t.last('Ann', 'error')).toBeUndefined();
  });

  it('keeps a game going on keepalives alone when every timer is lost', async () => {
    const t = makeSetup();
    await t.startGame('Ann', 'Bob', 'Cat');
    const clock = vi.spyOn(Date, 'now');
    let now = performance.timeOrigin + performance.now();
    for (let i = 0; i < 40 && t.state().phase !== 'over'; i++) {
      clock.mockReturnValue((now += 6000));
      await Promise.all(['host', 'Ann', 'Bob'].map(c => t.say(c, { type: 'ping' })));
    }
    clock.mockRestore();
    expect(t.state().phase).toBe('over');
    expect(t.state().winnerId).not.toBeNull();
  });

  // A blocked or expired timer simply never arrives. Whichever kind it is, and
  // whoever is left to notice, the round must still end and soon.
  describe.each([
    ['every fuse', (x: Timer) => x.type === 'fuse'],
    ['every next round', (x: Timer) => x.type === 'next'],
    ['every hold', (x: Timer) => x.type === 'hold'],
    ['every blast', (x: Timer) => x.type === 'blast'],
    ['all of them', () => true],
    ['the 17th in a row, like AWS did', (_: Timer, n: number) => n % 17 === 16],
  ])('with timers missing: %s', (_, missing) => {
    it.each([['the big screen', ['host']], ['only phones', ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']]])('%s pinging is enough to finish the game', async (_, pinging) => {
      const t = makeSetup(undefined, 0, SETTINGS);
      await t.startGame('p0', 'p1', 'p2', 'p3', 'p4', 'p5');
      const clock = vi.spyOn(Date, 'now');
      const began = Date.now();
      let now = began, n = 0, roundId = t.state().roundId, roundAt = now, longest = 0, seen = -1, caughtAt = now;
      const due: { at: number; timer: Timer }[] = [];
      const collect = () => { for (const timer of t.timers.splice(0)) if (!missing(timer, n++)) due.push({ at: now + timer.delayMs, timer }); };
      collect();
      while (t.state().phase !== 'over' && now < began + 600_000) {
        clock.mockReturnValue((now += 1000));
        for (const x of due.filter(d => d.at <= now)) { due.splice(due.indexOf(x), 1); await t.service.onTimer(x.timer); collect(); }
        // Every holder's phone shows the task, and throws while it can.
        const s = t.state();
        if (s.phase === 'live' && s.passSeq !== seen) { seen = s.passSeq; caughtAt = now; await t.say(t.nameOf(s.holderId)!, { type: 'shown', roundId: s.roundId, passSeq: s.passSeq }); collect(); }
        else if (s.phase === 'live' && now - caughtAt >= 3000 && !s.stuck) { const to = s.players.find(p => p.alive && p.id !== s.holderId)!; await t.say(t.nameOf(s.holderId)!, { type: 'pass', roundId: s.roundId, passSeq: s.passSeq, targetId: to.id }); collect(); }
        if ((now - began) % 2000 < 1000) { for (const c of pinging) await t.say(c, { type: 'ping' }); collect(); }
        if (t.state().roundId !== roundId) { longest = Math.max(longest, now - roundAt); roundId = t.state().roundId; roundAt = now; }
      }
      clock.mockRestore();
      expect(t.state().phase).toBe('over');
      expect(t.state().winnerId).not.toBeNull();
      // Longest fuse, five more throws of 4 seconds, the stuck bomb and the pause,
      // each caught 1 second late by a ping within 2 more.
      expect(longest).toBeLessThanOrEqual(20_000 + 6 * 4_000 + 8_000 + 3_000 + 4 * 3_000);
    });
  });

  it('writes and sends nothing for old timers or a room that is gone', async () => {
    const t = makeSetup();
    const roomId = await t.startGame('Ann', 'Bob', 'Cat');
    const old = [...t.timers];
    await t.service.onTimer(old.find(x => x.type === 'fuse')!);
    await t.service.onTimer(t.timers.find(x => x.type === 'next')!);
    const before = { timers: t.timers.length, saves: t.saveRoom.mock.calls.length, sent: t.sent() };
    for (const x of old) for (const id of [roomId, 'GONE']) await t.service.onTimer({ ...x, roomId: id });
    expect({ timers: t.timers.length, saves: t.saveRoom.mock.calls.length, sent: t.sent() }).toEqual(before);
  });

  it('takes the word of the holder only, and tells nobody', async () => {
    const t = makeSetup(undefined, 20, SETTINGS);
    await t.startGame('Ann', 'Bob', 'Cat');
    const { roundId, passSeq } = t.state(), before = t.sent();
    const holds = t.nameOf(t.state().holderId)!, other = ['Ann', 'Bob', 'Cat'].find(n => n !== holds)!;
    await t.say(other, { type: 'shown', roundId, passSeq });
    expect((await t.store.getRoom(t.state().roomId))!.shownAt).toBeNull();
    await t.say(holds, { type: 'shown', roundId, passSeq });
    expect((await t.store.getRoom(t.state().roomId))!.shownAt).not.toBeNull();
    await t.say(other, { type: 'solved', roundId, passSeq });
    expect((await t.store.getRoom(t.state().roomId))!.solved).toBe(false);
    await t.say(holds, { type: 'solved', roundId, passSeq });
    expect((await t.store.getRoom(t.state().roomId))!.solved).toBe(true);
    expect(t.sent()).toBe(before);
  });

  it('settles a last-moment throw and the blast one way or the other', async () => {
    const t = makeSetup();
    await t.startGame('Ann', 'Bob', 'Cat');
    const { roundId, passSeq, roomId } = t.state();
    const room = (await t.store.getRoom(roomId))!;
    await t.store.saveRoom({ ...room, overtime: 0, blastAt: 0, version: room.version + 1 }, room.version);
    const blast = { type: 'blast', roomId, roundId: roundId!, passSeq, delayMs: 0 } as const;
    await Promise.all([t.service.onTimer(blast), t.say('Ann', { type: 'pass', roundId, passSeq, targetId: t.idOf('Bob') }), t.service.onTimer(blast)]);
    const after = t.state();
    expect(after.phase === 'exploded' ? t.nameOf(after.victimId) === 'Ann' : t.nameOf(after.holderId) === 'Bob').toBe(true);
  });

  it('tells the players when the big screen has gone for good', async () => {
    const t = makeSetup();
    await t.startGame('Ann', 'Bob', 'Cat');
    await t.service.onDisconnect('host');
    expect(t.state('Ann').phase).toBe('live');
    await t.service.onTimer(t.timers.find(x => x.type === 'screen')!);
    expect(t.state('Ann')).toMatchObject({ phase: 'over', winnerId: null, stopped: 'no-host' });
  });

  it('drops messages with the wrong shape', () => {
    for (const bad of ['', 'null', '[]', '{"type":"pass"}', '{"type":"shown"}', '{"type":"solved","roundId":"r"}', '{"type":"join","roomId":1,"name":"x"}', '{"type":"boom"}', 'x'.repeat(2000)]) expect(parse(bad)).toBeNull();
  });
});

// Knowing the room code, or editing the address, must never be enough.
describe('host access', () => {
  async function lobby() {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    const { roomId, secret } = t.last('host', 'hosting');
    for (const name of ['Ann', 'Bob']) await t.say(name, { type: 'join', roomId, name });
    return { t, roomId, secret };
  }

  it('gives someone who only knows the code a new room of their own', async () => {
    const { t, roomId } = await lobby();
    // The test setup always rolls the same code, so make sure it has to try again.
    let n = 0;
    const roll = vi.spyOn(t.outside, 'random').mockImplementation(() => (n++ < 4 ? 0 : 0.5));
    await t.say('thief', { type: 'host', roomId });
    roll.mockRestore();
    expect(t.last('thief', 'hosting').roomId).not.toBe(roomId);
    await t.say('thief', { type: 'start' });
    expect(t.state().phase).toBe('lobby');
    expect(t.last('host', 'replaced')).toBeUndefined();
  });

  it('gives nothing away for a wrong secret, even when messages overlap', async () => {
    const { t, roomId, secret } = await lobby();
    const wrong = { type: 'host', roomId, secret: 'guess' };
    // No waiting between them, so some arrive while the secret is being checked.
    await Promise.all([wrong, { type: 'start' }, wrong, { type: 'start' }, wrong].map(async (m, i) => { await new Promise(r => setTimeout(r, i / 2)); await t.say('thief', m); }));
    expect(t.state().phase).toBe('lobby');
    expect(t.last('thief', 'hosting')).toBeUndefined();
    expect(JSON.stringify(t.all('thief'))).not.toContain(secret);
    expect(t.last('thief', 'error').code).toBe('bad-seat');
    expect(t.last('host', 'replaced')).toBeUndefined();
  });

  it('gives nothing away for a wrong player secret either', async () => {
    const { t, roomId } = await lobby();
    const { playerId, secret } = t.last('Ann', 'joined');
    const wrong = { type: 'rejoin', roomId, playerId, secret: 'guess' };
    await Promise.all([wrong, wrong, { type: 'join', roomId, name: 'Zed' }].map(m => t.say('thief', m)));
    expect(JSON.stringify(t.all('thief'))).not.toContain(secret);
  });

  it('does not let a player become host', async () => {
    const { t, roomId } = await lobby();
    const { secret } = t.last('Ann', 'joined');
    await t.say('Ann', { type: 'host', roomId, secret });
    await t.say('Ann', { type: 'host' });
    await t.say('Ann', { type: 'start' });
    expect(t.last('Ann', 'hosting')).toBeUndefined();
    expect(t.state().phase).toBe('lobby');
  });

  it('keeps the host as host after a refresh, and drops the old page', async () => {
    const { t, roomId, secret } = await lobby();
    await t.service.onDisconnect('host');
    await t.say('host-2', { type: 'host', roomId, secret });
    expect(t.last('host-2', 'hosting').roomId).toBe(roomId);
    await t.say('host', { type: 'start' });
    expect(t.state('host-2').phase).toBe('lobby');
    await t.say('host-2', { type: 'start' });
    expect(t.state('host-2').phase).toBe('live');
  });

  it('only obeys the page that holds the host seat now', async () => {
    const { t, roomId, secret } = await lobby();
    await t.say('host-2', { type: 'host', roomId, secret });
    // As if deleting the old page's seat had not gone through yet.
    await t.store.setSeat('host', { roomId, playerId: null });
    await t.say('host', { type: 'start' });
    expect(t.state('host-2').phase).toBe('lobby');
  });
});

describe('hosting and playing', () => {
  async function party() {
    const t = makeSetup();
    await t.say('Ann', { type: 'host', name: 'Ann' });
    const { roomId, playerId, secret } = t.last('Ann', 'joined');
    await t.say('Bob', { type: 'join', roomId, name: 'Bob' });
    return { t, roomId, playerId, secret };
  }

  it('gives the host a seat, not a projector', async () => {
    const { t, playerId } = await party();
    expect(t.last('Ann', 'hosting')).toBeUndefined();
    expect(t.state('Bob')).toMatchObject({ hostId: playerId, bigScreen: false });
    await t.say('Bob', { type: 'start' });
    expect(t.state('Bob').phase).toBe('lobby');
    await t.say('Ann', { type: 'start' });
    expect(t.state('Bob').phase).toBe('live');
  });

  it('refuses a bad nickname without opening a room', async () => {
    const t = makeSetup();
    await t.say('Ann', { type: 'host', name: ' ' });
    expect(t.last('Ann', 'error').code).toBe('bad-name');
    await t.say('Ann', { type: 'host', name: 'Ann' });
    expect(t.last('Ann', 'joined')).toBeTruthy();
  });

  it('opens one room when the request is repeated', async () => {
    const { t, roomId } = await party();
    await t.say('Ann', { type: 'host', name: 'Ann' });
    expect(t.last('Ann', 'joined').roomId).toBe(roomId);
    expect(t.state('Ann').players).toHaveLength(2);
  });

  it('is host again after a refresh, but only with the right secret', async () => {
    const { t, roomId, playerId, secret } = await party();
    await t.service.onDisconnect('Ann');
    await Promise.all([{ type: 'rejoin', roomId, playerId, secret: 'guess' }, { type: 'start' }].map(m => t.say('thief', m)));
    expect(t.state('Bob').phase).toBe('lobby');
    await t.say('Ann-2', { type: 'rejoin', roomId, playerId, secret });
    await t.say('Ann-2', { type: 'start' });
    expect(t.state('Bob').phase).toBe('live');
  });

  it('tells everyone who stands in, and lets them start', async () => {
    const { t, roomId } = await party();
    await t.say('Cat', { type: 'join', roomId, name: 'Cat' });
    await t.service.onDisconnect('Ann');
    await t.say('Bob', { type: 'start' });
    expect(t.state('Bob').phase).toBe('lobby');
    await t.service.onTimer(t.timers.find(x => x.type === 'host')!);
    expect(t.state('Cat').players.find(p => p.id === t.state('Cat').hostId)!.name).toBe('Bob');
    await t.say('Cat', { type: 'start' });
    expect(t.state('Bob').phase).toBe('lobby');
    await t.say('Bob', { type: 'start' });
    expect(t.state('Bob').phase).toBe('live');
  });

  it('only lets the host play again', async () => {
    const { t } = await party();
    await t.say('Ann', { type: 'start' });
    await t.service.onTimer(t.timers.find(x => x.type === 'fuse')!);
    await t.service.onTimer(t.timers.find(x => x.type === 'next')!);
    expect(t.state('Bob').phase).toBe('over');
    await t.say('Bob', { type: 'again' });
    expect(t.state('Bob').phase).toBe('over');
    await t.say('Ann', { type: 'again' });
    expect(t.state('Bob')).toMatchObject({ phase: 'lobby', winnerId: null });
  });
});

describe('why someone cannot join', () => {
  const code = async (t: ReturnType<typeof makeSetup>, roomId: string, name = 'Zed') => { await t.say('late', { type: 'join', roomId, name }); return t.last('late', 'error')?.code; };

  it('says so for a wrong code, and lets them try again', async () => {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    expect(await code(t, 'QQQQ')).toBe('no-room');
    await t.say('late', { type: 'join', roomId: t.last('host', 'hosting').roomId.toLowerCase(), name: 'Zed' });
    expect(t.last('late', 'joined')).toBeTruthy();
  });

  it('says so for a full room', async () => {
    const t = makeSetup();
    await t.say('host', { type: 'host' });
    const { roomId } = t.last('host', 'hosting');
    for (let i = 0; i < 40; i++) await t.say(`p${i}`, { type: 'join', roomId, name: `P${i}` });
    expect(await code(t, roomId)).toBe('full');
  });

  it('says so for a game that has started', async () => {
    const t = makeSetup();
    expect(await code(t, await t.startGame('Ann', 'Bob'))).toBe('started');
  });
});

it('shows the last mood before the shortest fuse can end', () => {
  expect(MOOD_STARTS_MS.at(-1)!).toBeLessThan(FUSE_MIN_S * 1000);
});

describe('over real sockets', () => {
  let stop = async () => {};
  afterEach(() => stop());

  it('40 bots play a whole game to one winner', async () => {
    const server = await startWsServer({ settings: { fuseMinS: 0.06, fuseMaxS: 0.06, windowMs: { runaway: 40, stroop: 40, terms: 40 }, minWindowMs: 20, overtimeThrows: 5, showLimitMs: 15, throwGraceMs: 0, explosionPauseMs: 10, timerStepMs: 1 } });
    stop = server.stop;
    const host = new WebSocket(server.url);
    const result = await new Promise<Snapshot>((resolve, reject) => {
      let started = false;
      host.on('error', reject);
      host.on('open', () => host.send(JSON.stringify({ type: 'host' })));
      host.on('message', data => {
        const m = JSON.parse(String(data)) as ServerMessage;
        if (m.type === 'hosting') addBots({ url: server.url, roomId: m.roomId, count: 40, thinkMs: [5, 35] });
        if (m.type === 'state' && m.players.length === 40 && !started) { started = true; host.send(JSON.stringify({ type: 'start' })); }
        if (m.type === 'state' && m.phase === 'over') resolve(m);
      });
    });
    expect(result.players.filter(p => p.alive).map(p => p.id)).toEqual([result.winnerId]);
  }, 30_000);
});
