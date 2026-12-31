import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ClientMessage, ServerMessage, Snapshot } from '../../shared/messages.ts';
import { openLink, type Hello } from './link.ts';

// The phone's side of a bad network, with a pretend socket and a pretend clock.
class FakeSocket {
  static OPEN = 1; static CONNECTING = 0;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: ClientMessage[] = [];
  onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: string }) => void;
  constructor() { FakeSocket.all.push(this); }
  send(text: string) { this.sent.push(JSON.parse(text) as ClientMessage); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  say(m: ServerMessage) { this.onmessage?.({ data: JSON.stringify(m) }); }
}
const now = () => FakeSocket.all.at(-1)!;
const events: Record<string, () => void> = {};
const listen = (name: string, f: () => void) => { events[name] = f; };
let hidden = false, link: ReturnType<typeof openLink>;

const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({ type: 'state', version: 5, roomId: 'KTMW', phase: 'live', roundId: 'r1', passSeq: 3, holderId: 'a', players: [], deaths: [], elapsedMs: 0, ...over }) as Snapshot;
const pass = { type: 'pass', roomId: 'KTMW', roundId: 'r1', passSeq: 3, targetId: 'b' } as const;
const seat: Hello = { type: 'rejoin', roomId: 'KTMW', playerId: 'a', secret: 's' };
const joined = { type: 'joined', roomId: 'KTMW', playerId: 'a', secret: 's' } as const;
const seen = { hello: vi.fn((): Hello | null => seat), state: vi.fn(), message: vi.fn(), online: vi.fn(), weak: vi.fn(), pingMs: vi.fn(), busy: vi.fn() };

// Seated and holding the bomb.
function play() { link = openLink('ws://x', seen); now().open(); now().say(joined); now().say(snapshot()); now().sent = []; }

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', { get hidden() { return hidden; }, addEventListener: listen, removeEventListener() {} });
  vi.stubGlobal('addEventListener', listen);
  vi.stubGlobal('removeEventListener', () => {});
  vi.advanceTimersByTime(1000); // the page has been open for a moment
  FakeSocket.all = []; hidden = false;
  seen.hello.mockImplementation(() => seat);
});
afterEach(() => { link.close(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); });

it('repeats a throw until the server answers, then stops', () => {
  play();
  link.ask(pass);
  expect(seen.busy).toHaveBeenLastCalledWith(pass);
  vi.advanceTimersByTime(3000);
  expect(now().sent).toEqual([pass, pass]);
  now().say({ type: 'change', from: 5, version: 6, elapsedMs: 0, set: { passSeq: 4, holderId: 'b' } });
  expect(seen.busy).toHaveBeenLastCalledWith(null);
  vi.advanceTimersByTime(3500);
  expect(now().sent).toHaveLength(2);
});

it('keeps saying "Throwing" while other news comes in', () => {
  play();
  link.ask(pass);
  now().say({ type: 'change', from: 5, version: 6, elapsedMs: 0, set: {}, players: [{ id: 'c', connected: false }] });
  expect(seen.busy).toHaveBeenLastCalledWith(pass);
});

it('carries a throw over to the next connection', () => {
  play();
  link.ask(pass);
  now().close();
  expect(seen.online).toHaveBeenLastCalledWith(false);
  vi.advanceTimersByTime(400);
  expect(FakeSocket.all).toHaveLength(2);
  now().open();
  expect(now().sent).toEqual([seat]); // first the seat, then the throw
  now().say(joined);
  expect(now().sent).toEqual([seat, pass]);
});

it('takes back a refused throw, but ignores an old refusal', () => {
  play();
  link.ask(pass);
  const no = (targetId: string): ServerMessage => ({ type: 'refused', roundId: 'r1', passSeq: 3, targetId, state: snapshot() });
  now().say(no('someone tried before'));
  expect(seen.busy).toHaveBeenLastCalledWith(pass);
  now().say(no('b'));
  expect(seen.busy).toHaveBeenLastCalledWith(null);
  expect(seen.message).toHaveBeenLastCalledWith(no('b'));
});

it('asks for everything when a change is missing', () => {
  play();
  now().say({ type: 'change', from: 6, version: 7, elapsedMs: 0, set: { passSeq: 5 } });
  expect(now().sent).toEqual([]);
  vi.advanceTimersByTime(500);
  expect(now().sent).toEqual([{ type: 'sync', roomId: 'KTMW' }]);
});

it('checks the line when the screen comes back on, and replaces a dead one quickly', () => {
  play();
  events.visibilitychange!();
  expect(now().sent).toEqual([{ type: 'sync', roomId: 'KTMW' }]);
  vi.advanceTimersByTime(1500 + 300);
  expect(FakeSocket.all).toHaveLength(2);
});

it('waits longer after each failed try, and never gives up', () => {
  link = openLink('ws://x', seen);
  const at: number[] = [];
  for (let i = 0; i < 8; i++) {
    now().close();
    const before = FakeSocket.all.length;
    let ms = 0;
    while (FakeSocket.all.length === before) { vi.advanceTimersByTime(50); ms += 50; }
    at.push(ms);
  }
  expect(at).toEqual([300, 600, 1200, 2400, 4000, 4000, 4000, 4000]);
});

it('comes back at once when the phone finds a network', () => {
  play();
  events.offline!();
  expect(seen.online).toHaveBeenLastCalledWith(false);
  events.online!();
  expect(FakeSocket.all).toHaveLength(2);
});

it('joins again after a break, with the same key', () => {
  seen.hello.mockImplementation(() => null);
  link = openLink('ws://x', seen);
  now().open();
  expect(now().sent).toEqual([{ type: 'ping' }]); // wakes the server
  const join = { type: 'join', roomId: 'KTMW', name: 'Ann', key: 'k' } as const;
  link.ask(join);
  now().close();
  vi.advanceTimersByTime(400);
  now().open();
  expect(now().sent).toEqual([join]);
});

it('calls the connection weak after two slow answers, not one, and takes it back', () => {
  play();
  link.ping();
  vi.advanceTimersByTime(1200);
  now().say({ type: 'pong' });
  expect(seen.weak).not.toHaveBeenCalled();
  expect(now().sent).toHaveLength(2); // checks again straight away
  vi.advanceTimersByTime(1200);
  now().say({ type: 'pong' });
  expect(seen.weak).toHaveBeenLastCalledWith(true);
  link.ping();
  vi.advanceTimersByTime(100);
  now().say({ type: 'pong' });
  expect(seen.weak).toHaveBeenLastCalledWith(false);
  expect(seen.pingMs).toHaveBeenLastCalledWith(100);
});

it('stays away once another page has taken its seat', () => {
  play();
  now().say({ type: 'replaced' });
  now().close();
  vi.advanceTimersByTime(20_000);
  expect(FakeSocket.all).toHaveLength(1);
});
