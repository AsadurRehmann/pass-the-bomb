// Keeps the line to the server open on a bad network. It knows nothing about
// screens or game rules: it reconnects, repeats what got no answer, and puts
// the messages from the server together into the newest snapshot.
import { follow } from '../../shared/changes.ts';
import { RESEND_MS } from '../../shared/constants.ts';
import type { ClientMessage, ServerMessage, Snapshot } from '../../shared/messages.ts';

type Of<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;
export type Hello = Of<'host' | 'rejoin'>;
export type Act = Of<'join' | 'host' | 'start' | 'again' | 'pass'>;
export type Aside = Of<'shown' | 'solved'>;

export type Events = {
  hello: () => Hello | null; // how this device gets its place back
  state: (state: Snapshot) => void;
  message: (message: Exclude<ServerMessage, { type: 'state' | 'change' | 'pong' }>) => void;
  online: (online: boolean) => void;
  weak: (weak: boolean) => void;
  pingMs: (ms: number) => void;
  busy: (act: Act | null) => void; // what is still waiting for an answer
};

const DEAD_MS = 4000; // asked, and nothing at all came back for this long
const WOKEN_MS = 1500; // the same, just after the screen came back on
const CONNECT_MS = 8000;
const WEAK_MS = 900; // two answers in a row slower than this mean a weak connection
const SILENT_MS = 2000; // and so does one that takes longer than this
const GIVE_UP_MS = 10_000; // on start and again: who may press them can change
const GAP_MS = 400; // how long a missing change may still turn up by itself

export function openLink(url: string, on: Events) {
  const game = follow();
  let socket: WebSocket | null = null, stopped = false, tries = 0, isWeak = false;
  let retry = 0, connecting = 0, dead = 0, weakSoon = 0, gap = 0;
  let hello: Hello | null = null, act: Act | null = null, shown: Of<'shown'> | null = null;
  let pingAt = 0, slow = 0, askedAt = 0, latest: Snapshot | null = null;

  const setWeak = (weak: boolean) => { if (weak !== isWeak) on.weak((isWeak = weak)); };
  const setAct = (next: Act | null) => { if (next !== act) on.busy((act = next)); };
  const roomId = () => latest?.roomId;

  function put(message: ClientMessage, deadMs = DEAD_MS) {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    if (message.type === 'shown' || message.type === 'solved') return true; // nothing comes back
    // The first question without an answer decides, not the latest one.
    if (!weakSoon) weakSoon = setTimeout(() => setWeak(true), SILENT_MS) as unknown as number;
    if (!dead || deadMs < DEAD_MS) { clearTimeout(dead); dead = setTimeout(lost, deadMs) as unknown as number; }
    return true;
  }
  function heard() { clearTimeout(dead); clearTimeout(weakSoon); dead = weakSoon = 0; }

  // Has the game moved past what we asked for?
  function isDone(a: Act, s: Snapshot) {
    if (a.type === 'pass') return s.roundId !== a.roundId || s.passSeq !== a.passSeq || s.phase !== 'live';
    if (a.type === 'start') return s.phase !== 'lobby';
    return a.type === 'again' && s.phase !== 'over';
  }

  function connect() {
    clearTimeout(retry); clearTimeout(connecting);
    const ws = (socket = new WebSocket(url));
    connecting = setTimeout(lost, CONNECT_MS) as unknown as number;
    ws.onopen = () => {
      if (socket !== ws) return;
      clearTimeout(connecting);
      hello = on.hello();
      if (hello) put(hello);
      else if (act) put(act); // a join that never got an answer
      else ping(); // wakes the server while a nickname is still being typed
      on.online(true);
    };
    ws.onmessage = event => { if (socket === ws) receive(JSON.parse(event.data as string) as ServerMessage); };
    ws.onclose = () => { if (socket === ws) lost(); };
  }

  function lost() {
    const old = socket;
    socket = null;
    clearTimeout(connecting); heard();
    pingAt = 0;
    old?.close();
    if (stopped) return;
    on.online(false);
    // Wait longer each time, with some randomness so 40 phones do not all come
    // back in the same instant.
    clearTimeout(retry);
    retry = setTimeout(connect, Math.min(300 * 2 ** tries++, 4000) * (0.5 + Math.random())) as unknown as number;
  }

  function receive(m: ServerMessage) {
    if (!m.type) return; // from the gateway, which was too busy. We ask again.
    heard();
    tries = 0;
    if (m.type === 'pong') {
      if (!pingAt) return;
      const ms = Math.round(performance.now() - pingAt);
      pingAt = 0;
      on.pingMs(ms);
      slow = ms > WEAK_MS ? slow + 1 : 0;
      // One slow answer may only be the server waking up, so check again now.
      if (slow === 1) return ping();
      return setWeak(slow > 0);
    }
    if (m.type === 'state' || m.type === 'change') return news(m);
    if (m.type === 'error' && m.code === 'not-here') {
      hello = on.hello();
      if (hello) put(hello);
      return;
    }
    if (m.type === 'joined' || m.type === 'hosting') {
      hello = null;
      if (act?.type === 'join' || act?.type === 'host') setAct(null);
      // Back after a break. Say again whatever may have been lost with the old
      // line. If the game has moved on, the server refuses it.
      if (act) put(act);
      if (shown) put(shown);
    }
    if (m.type === 'error') {
      // It answers the first question: our old seat, or else what we asked.
      if (!hello) setAct(null);
      else if (act) put(act);
      hello = null;
    }
    if (m.type === 'refused') {
      news(m.state);
      const mine = act?.type === 'pass' && act.roundId === m.roundId && act.passSeq === m.passSeq && act.targetId === m.targetId;
      if (!mine) return; // an old copy of a throw that did count
      setAct(null);
    }
    if (m.type === 'replaced') { stopped = true; }
    on.message(m);
  }

  function news(m: Extract<ServerMessage, { type: 'state' | 'change' }>) {
    const state = game.take(m);
    if (game.behind()) gap ||= setTimeout(() => { gap = 0; if (game.behind() && roomId()) put({ type: 'sync', roomId: roomId()! }); }, GAP_MS) as unknown as number;
    if (!state) return;
    latest = state;
    on.state(state);
    if (act && isDone(act, state)) setAct(null);
    if (shown && (shown.roundId !== state.roundId || shown.passSeq !== state.passSeq)) shown = null;
  }

  // Asks again until there is an answer. The server ignores a second copy.
  const again = setInterval(() => {
    if (act && (act.type === 'start' || act.type === 'again') && performance.now() - askedAt > GIVE_UP_MS) setAct(null);
    if (hello) put(hello); else if (act) put(act);
  }, RESEND_MS);

  function ping(withRoom = false) {
    if (pingAt) return; // one is still out, and its answer would look too quick
    if (put(withRoom && roomId() ? { type: 'ping', roomId: roomId()! } : { type: 'ping' })) pingAt = performance.now();
  }

  // The screen is back on, or the network is. The old line is often dead by then
  // and nobody has noticed, so ask, and do not wait long for the answer.
  function woken() {
    if (stopped) return;
    if (socket?.readyState !== WebSocket.OPEN) { if (socket?.readyState !== WebSocket.CONNECTING) { tries = 0; connect(); } return; }
    if (roomId()) put({ type: 'sync', roomId: roomId()! }, WOKEN_MS);
    else ping();
  }
  const onVisible = () => { if (!document.hidden) woken(); };
  const onGone = () => { if (!stopped) lost(); };

  connect();
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('online', woken);
  addEventListener('offline', onGone);

  return {
    // Something that must arrive. Repeated until the server answers, also after
    // a reconnect.
    ask(message: Act) { askedAt = performance.now(); setAct(message); put(message); },
    // Only for fairness and the certificate, so losing one is no disaster.
    mention(message: Aside) { if (message.type === 'shown') shown = message; put(message); },
    ping,
    forget() { latest = null; game.forget(); },
    greet(message: Hello) { hello = message; put(message); },
    close() {
      stopped = true;
      for (const timer of [retry, connecting, dead, weakSoon, gap]) clearTimeout(timer);
      clearInterval(again);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', woken);
      removeEventListener('offline', onGone);
      const old = socket;
      socket = null;
      old?.close();
    },
  };
}
