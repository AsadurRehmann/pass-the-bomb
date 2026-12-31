import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { MAX_PLAYERS, NAME_MAX } from '../../shared/constants.ts';
import type { ErrorCode } from '../../shared/messages.ts';
import { boot } from './art.ts';
import { AfterBlast, Explosion, rays, whyStopped, Winner } from './endings.tsx';
import { later } from './later.ts';
import { Certificate, deathOf } from './Certificate.tsx';
import { useGame, type Refused, type Seen } from './net.ts';
import { aliveCount, Art, Bomb, Fit, letters, nameOf, Reconnecting, reducedMotion, shake, useDanger, useMood, useSize } from './parts.tsx';
import { useSoundOn, useTicking } from './sound.ts';
import { TASKS } from './tasks/index.ts';

// Only whoever hosts needs the lobby, with its QR code.
const Lobby = lazy(later(() => import('./Lobby.tsx').then(m => ({ default: m.Lobby }))));

export type Pending = { room: string; name: string };

const ERRORS: Partial<Record<ErrorCode, string>> = {
  'no-room': 'No room has that code. Check it with the host and try again.',
  'bad-seat': 'That seat is gone. Clock in again.',
  started: 'This game has already started. Ask the host to let you into the next one.',
  full: `This room is full. It holds ${MAX_PLAYERS} players. Ask the host to open another.`,
  'name-taken': 'Someone here already has that name. Try another.',
  'bad-name': `Names need 1 to ${NAME_MAX} characters.`,
};

// pending is someone who has asked to join but is not in yet. It names the room
// because this page may still be connected to the previous one.
export function Phone({ room, name, pending, onJoin }: { room: string; name: string; pending: Pending | null; onJoin: (pending: Pending | null) => void }) {
  // Without a big screen, the players' own pings catch timers that go missing.
  const [pingEvery, setPingEvery] = useState<number>();
  const game = useGame('player', room, pingEvery, pingEvery !== undefined);
  const { state, me, error, online, weak, busy, replaced, ask } = game;
  const playing = state && (state.phase === 'live' || state.phase === 'exploded');
  const often = !playing ? undefined : state.bigScreen ? 10_000 : state.hostId === me ? 2000 : 5000;
  useEffect(() => setPingEvery(often), [often]);
  useAwake(me !== null);
  useEffect(() => {
    if (pending?.room !== room) return;
    ask({ type: 'join', roomId: room, name: pending.name });
    onJoin(null);
  }, [pending, room, ask, onJoin]);

  if (replaced) return <main className="notice"><h1 className="shout">You opened the game somewhere else</h1><p>Play there, or reload to play here.</p></main>;
  if (!me || !state) {
    return (
      <>
        <Join room={room} name={name} error={error} joining={busy?.type === 'join'} onJoin={(code, name) => onJoin({ room: code, name })} />
        <Reconnecting online={online} weak={weak} />
      </>
    );
  }
  return <><Playing game={game} state={state} me={me} /><Reconnecting online={online} weak={weak} /></>;
}

function Playing({ game, state, me }: { game: ReturnType<typeof useGame>; state: Seen; me: string }) {
  const { ask, mention, busy, refused } = game, { roomId } = state;
  const my = state.players.find(p => p.id === me);
  if (!my) return null;
  const hosting = state.hostId === me;
  // With no big screen to look at, everyone sees and hears everything here.
  const loud = !state.bigScreen;
  switch (state.phase) {
    case 'lobby':
      if (hosting) return <Suspense fallback={<main className="notice"><h1 className="shout">Opening the factory</h1></main>}><Lobby state={state} me={me} starting={busy?.type === 'start'} onStart={() => ask({ type: 'start', roomId })} /></Suspense>;
      return <Waiting mood={0} title="You are on shift" name={my.name} note={`${state.players.filter(p => p.connected).length} clocked in. Waiting for ${nameOf(state, state.hostId) || 'the host'} to start.`} />;
    case 'live':
      if (state.holderId === me) {
        const hold = { roomId, roundId: state.roundId!, passSeq: state.passSeq }, onShown = () => mention({ type: 'shown', ...hold });
        if (state.stuck) return <Stuck key={`${state.roundId}/${state.passSeq}`} state={state} onShown={onShown} />;
        return <Holding key={`${state.roundId}/${state.passSeq}`} state={state} me={me} onShown={onShown} onSolved={() => mention({ type: 'solved', ...hold })}
          throwing={busy?.type === 'pass' ? busy.targetId : null} refused={refused} onPass={targetId => ask({ type: 'pass', ...hold, targetId })} />;
      }
      return my.alive ? <LiveWaiting state={state} me={me} /> : <Out state={state} me={me} />;
    case 'exploded':
      if (state.victimId === me) return <Explosion key={state.roundId} state={state} loud name="You're" verb="out" note="That was you." />;
      return <Explosion key={state.roundId} state={loud ? state : undefined} loud={loud} name={nameOf(state, state.victimId)} verb="is out" note={<>{my.alive && 'You still have your hands. '}<AfterBlast state={state} /></>} />;
    case 'over': {
      const won = state.winnerId === me, host = nameOf(state, state.hostId);
      const next = hosting ? <button className="press" disabled={busy?.type === 'again'} onClick={() => ask({ type: 'again', roomId })}>{busy?.type === 'again' ? 'Resetting…' : 'Play again'}</button> : host && <p>{host} can start another game.</p>;
      return won
        ? <Winner name="You" verb="win" note="Employee of the month. Still has both hands.">{next}</Winner>
        : <Winner name={nameOf(state, state.winnerId) || 'Nobody'} verb="wins" note={whyStopped(state, false) ?? 'Your boots are at reception.'}>{next}</Winner>;
    }
  }
}

// "I'm playing too": only needs a nickname. The server opens the room and gives
// back an ordinary seat in it, so from there on this is any other player's
// page, at the address everyone else joins with.
export function HostAndPlay() {
  const { state, me, error, online, weak, busy, ask } = useGame('player');
  const [name, setName] = useState('');
  useEffect(() => { void import('./Lobby.tsx').catch(() => {}); }, []); // they will need it next
  useEffect(() => { if (me && state) location.replace(`#${state.roomId}`); }, [me, state]);
  return (
    <>
      <main className="clock-in">
        <div className="slab-edge" /><div className="slab" />
        <h1 className="shout cut"><span>Clock in</span></h1>
        <Bomb mood={0} pose="stand" className="hero" />
        <form onSubmit={e => { e.preventDefault(); if (name.trim()) ask({ type: 'host', name: name.trim() }); }}>
          <NameBox value={name} onChange={setName} autoFocus />
          {error && ERRORS[error] && <p className="error" role="alert">{ERRORS[error]}</p>}
          <button className="press" disabled={busy !== null}>{busy ? 'Opening…' : 'Open the room'}</button>
        </form>
      </main>
      <Reconnecting online={online} weak={weak} />
    </>
  );
}

const NameBox = ({ value, onChange, autoFocus }: { value: string; onChange: (name: string) => void; autoFocus: boolean }) => (
  <label>Your nickname<input value={value} onChange={e => onChange(e.target.value)} maxLength={NAME_MAX} autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={autoFocus} required /></label>
);

function Join({ room, name: lastName, error, joining, onJoin }: { room: string; name: string; error: ErrorCode | null; joining: boolean; onJoin: (room: string, name: string) => void }) {
  const [code, setCode] = useState(room);
  const [name, setName] = useState(lastName);
  const codeBox = useRef<HTMLInputElement>(null);
  // Put them back where the mistake is.
  useEffect(() => { if (error === 'no-room') codeBox.current?.select(); }, [error]);
  const submit = (e: FormEvent) => { e.preventDefault(); if (code.trim() && name.trim()) onJoin(code.trim().toUpperCase(), name.trim()); };
  return (
    <main className="clock-in">
      <div className="slab-edge" /><div className="slab" />
      <h1 className="shout cut"><span>Clock in</span></h1>
      <Bomb mood={0} pose="stand" className="hero" />
      <form onSubmit={submit}>
        <label>Room code<input ref={codeBox} className="shout" value={code} onChange={e => setCode(e.target.value)} maxLength={4} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={room === ''} required /></label>
        <NameBox value={name} onChange={setName} autoFocus={room !== ''} />
        {error && ERRORS[error] && <p className="error" role="alert">{ERRORS[error]}</p>}
        <button className="press" disabled={joining}>{joining ? 'Clocking in…' : 'Clock in'}</button>
      </form>
    </main>
  );
}

// arrival changes with every throw, which drops the bomb in again.
function Waiting({ mood, danger = 0, title, name, note, arrival }: { mood: 0 | 1 | 2 | 3 | 4; danger?: number; title: string; name: string; note: string; arrival?: string }) {
  const { W, H } = useSize();
  const soundOn = useSoundOn();
  return (
    <main className="waiting">
      <Art svg={useMemo(() => rays(W, H), [W, H])} className="fill" />
      <Bomb key={arrival} mood={mood} danger={danger} className={arrival ? 'hero thrown-in' : 'hero'} />
      <div className={danger < 3 ? 'plate' : 'plate hot'} role="status">
        <p>{title}</p>
        <div><Fit className="shout" max={H * 0.13}>{name}</Fit></div>
        <p>{note}{!soundOn && ' Tap anywhere for sound.'}</p>
      </div>
    </main>
  );
}

// How the bomb got to whoever has it. Reads on into their name.
function howItGotThere(state: Seen, me: string) {
  if (state.stuck) return 'No more throws. It is stuck to';
  const from = state.players.find(p => p.id === state.fromId);
  if (!from || state.move === 'start') return 'The bomb starts with';
  const who = from.id === me ? 'You' : from.name;
  if (state.move === 'pass') return `${who} threw it to`;
  return from.connected ? `${who} held it too long. Now it's with` : `${who} left. Now it's with`;
}

function LiveWaiting({ state, me }: { state: Seen; me: string }) {
  const note = state.fromId === me && state.move === 'pass' ? 'Not your problem any more.' : 'Look busy. It could be you next.';
  return <Waiting mood={useMood(state)} danger={useDanger(state)} title={howItGotThere(state, me)} name={nameOf(state, state.holderId)} note={`${aliveCount(state)} left. ${note}`} arrival={`${state.roundId}/${state.passSeq}`} />;
}

const BOOTS = `<svg viewBox="-110 -120 220 160" overflow="visible"><path d="M-46 -50q-22 -20 0 -36t0 -30M44 -50q20 -18 0 -34" fill="none" stroke="#f3e6c8" stroke-width="8" stroke-linecap="round"/>${boot(-46, 0, 0, -1)}${boot(46, 0)}</svg>`;
function Out({ state, me }: { state: Seen; me: string }) {
  const { H } = useSize();
  const death = deathOf(state, me);
  return (
    <main className="out">
      {death ? <div className="desk"><Certificate state={state} death={death} /></div> : <><h1 className="shout">You're out</h1><Art svg={BOOTS} className="boots" /></>}
      <div className="plate" role="status">
        <p>{howItGotThere(state, me)}</p>
        <div><Fit className="shout" max={H * 0.1}>{nameOf(state, state.holderId)}</Fit></div>
        <p>{aliveCount(state)} left. Enjoy the show.</p>
      </div>
    </main>
  );
}

// Tells the server once this screen has really been drawn, because the holder's
// time counts from then. A phone with its screen off draws nothing, so says nothing.
function useShown(onShown: () => void) {
  useEffect(() => {
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(onShown); });
    return () => cancelAnimationFrame(frame);
  }, []);
}

// The bomb has been thrown too often since its fuse ended. Nothing left to do.
function Stuck({ state, onShown }: { state: Seen; onShown: () => void }) {
  const mood = useMood(state), danger = useDanger(state);
  const screen = useRef<HTMLElement>(null);
  useTicking(true, mood, danger);
  useShown(onShown);
  useEffect(() => {
    navigator.vibrate?.([80, 60, 80, 60, 300]);
    shake(screen.current, 12, 320);
  }, []);
  return (
    <main className="holding stuck" ref={screen}>
      <div className="head"><h1 className="shout cut"><span>It's stuck</span><span>to you</span></h1><p>{state.fromId ? `Thanks to ${nameOf(state, state.fromId)}` : ''}</p></div>
      <Bomb mood={mood} danger={danger} className="holder" />
      <div className="task" role="status"><p className="shout">No more throws<small>It was thrown once too often. Brace yourself.</small></p></div>
    </main>
  );
}

// First the task, then the choice. The server only hears about the pass. Any
// slip shakes the screen and restarts the task while the fuse keeps burning.
type Throw = { throwing: string | null; refused: Refused | null; onPass: (targetId: string) => void };

function Holding({ state, me, onShown, onSolved, throwing, refused, onPass }: { state: Seen; me: string; onShown: () => void; onSolved: () => void } & Throw) {
  const mood = useMood(state), danger = useDanger(state);
  useTicking(true, mood, danger);
  useShown(onShown);
  const [done, setDone] = useState(false);
  const [slips, setSlips] = useState(0);
  const screen = useRef<HTMLElement>(null);
  const task = state.task!;
  const Task = TASKS[task.kind];
  const from = state.move === 'start' ? '' : nameOf(state, state.fromId);

  useEffect(() => {
    navigator.vibrate?.([80, 60, 160]);
    shake(screen.current, 12, 320);
  }, []);

  const onDone = useCallback(() => { setDone(true); onSolved(); }, []);
  const onWrong = useCallback(() => {
    setSlips(n => n + 1);
    navigator.vibrate?.(150);
    const shift = (x: number, y: number, r: number) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg)` });
    screen.current?.animate(
      reducedMotion() ? [{ opacity: 0.3 }, { opacity: 1 }] : [shift(0, 0, 0), shift(-16, 5, -1.5), shift(14, -6, 1.5), shift(-12, -4, -1), shift(9, 4, 1), shift(-5, 0, 0), shift(0, 0, 0)],
      { duration: 380 },
    );
  }, []);

  if (done) return <Choose state={state} me={me} mood={mood} danger={danger} throwing={throwing} refused={refused} onPass={onPass} />;
  return (
    <main className={`holding ${task.kind}`} ref={screen}>
      <div className="head">
        <h1 className="shout cut"><span>You have</span><span>the bomb</span></h1>
        <p>{from ? `${state.move === 'pass' ? 'Thrown by' : 'Dropped by'} ${from}` : 'It starts with you'}</p>
      </div>
      <Bomb mood={mood} danger={danger} className="holder" />
      <Task key={slips} seed={task.seed + slips * 7919} onDone={onDone} onWrong={onWrong} />
    </main>
  );
}

// Throwing is shown at once, and stays until the server says it counted. If the
// server refuses, the names come back with the reason.
function Choose({ state, me, mood, danger, throwing, refused, onPass }: { state: Seen; me: string; mood: 0 | 1 | 2 | 3 | 4; danger: number } & Throw) {
  const [slow, setSlow] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    setSlow(false);
    if (throwing === null) return;
    const timer = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(timer);
  }, [throwing]);
  const failed = throwing === null && refused?.roundId === state.roundId && refused.passSeq === state.passSeq;
  useEffect(() => { if (failed) navigator.vibrate?.(150); }, [failed]);
  // The tap that caught the runaway button ends on this screen, on top of some
  // name. Only a press that also began here may choose. Keyboards have detail 0.
  const pressed = useRef(false);
  const others = state.players.filter(p => p.alive && p.id !== me);
  const anyone = others.some(p => p.connected);
  const columns = others.length > 16 ? 3 : others.length > 5 ? 2 : 1;
  return (
    <main className={columns === 3 ? 'choose many' : 'choose'} onPointerDown={() => { pressed.current = true; }}>
      <header><h1 className="shout cut" aria-live="polite">{throwing ? <span>Throwing…</span> : <><span>Pick your</span> <span>victim</span></>}</h1><Bomb mood={mood} danger={danger} className={throwing ? 'hero thrown-off' : 'hero'} /></header>
      {slow && <p className="slow" role="status">Slow connection. Still trying.</p>}
      {failed && anyone && <p className="error" role="alert">That throw did not count. {nameOf(state, last) || 'They'} cannot take it. Pick someone else.</p>}
      {!anyone && <p className="error" role="status">Nobody else is here. Hold on.</p>}
      <div className="victims" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {others.map(p => (
          <button key={p.id} disabled={!p.connected || throwing !== null} className={throwing === p.id ? 'thrown' : ''} style={{ '--letters': Math.max(6, letters(p.name)), '--columns': columns } as React.CSSProperties} onClick={e => { if (!pressed.current && e.detail !== 0) return; setLast(p.id); onPass(p.id); }}>{p.name}</button>
        ))}
      </div>
    </main>
  );
}

// Keep the phone awake while waiting for a turn. Only works over HTTPS.
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined, off = false;
    const ask = () => { if (!document.hidden) navigator.wakeLock.request('screen').then(l => { if (off) void l.release(); else lock = l; }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { off = true; document.removeEventListener('visibilitychange', ask); void lock?.release(); };
  }, [on]);
}
