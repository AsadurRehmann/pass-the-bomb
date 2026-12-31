import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CREAM, INK, MUSTARD, RED } from './art.ts';
import { AfterBlast, Explosion, whyStopped, Winner } from './endings.tsx';
import { Certificate } from './Certificate.tsx';
import { forgetHostRoom, useGame, type Seen } from './net.ts';
import { Lobby } from './Lobby.tsx';
import { Stats, statsSize } from './Stats.tsx';
import { useTicking } from './sound.ts';
import { aliveCount, Bomb, Fit, letters, nameOf, Reconnecting, reducedMotion, useDanger, useMood, useSize } from './parts.tsx';

const FLIGHT_MS = 800;
const FILED_MS = 1800; // how long the last certificate stays up in the next round

export function Host() {
  const [stats, setStats] = useState(false);
  // A timer can go missing. Every ping makes the server look for overdue ones,
  // so ping often during a game.
  const [playing, setPlaying] = useState(false);
  const { state, online, weak, busy, replaced, ask, pingMs } = useGame('host', '', stats || playing ? 2000 : undefined, playing);
  const nowPlaying = state?.phase === 'live' || state?.phase === 'exploded';
  useEffect(() => setPlaying(nowPlaying), [nowPlaying]);
  if (replaced) return <main className="notice"><h1 className="shout">This room is on another screen</h1><p>Close this one, or reload to bring it back here.</p></main>;
  if (!state) return <main className="notice"><h1 className="shout">Opening the factory</h1><Reconnecting online={online} /></main>;
  return (
    <>
      {state.phase === 'lobby' && <Lobby state={state} starting={busy?.type === 'start'} onStart={() => ask({ type: 'start', roomId: state.roomId })} />}
      {state.phase === 'live' && <Floor state={state} stats={stats} />}
      {state.phase === 'exploded' && <Explosion key={state.roundId} state={state} loud name={nameOf(state, state.victimId)} verb="is out" note={<AfterBlast state={state} />} />}
      {state.phase === 'over' && (
        <Winner name={nameOf(state, state.winnerId) || 'Nobody'} verb="wins" note={state.winnerId ? 'Employee of the month. Still has both hands.' : whyStopped(state, true) ?? 'Everyone left the building.'}>
          <button className="press" onClick={() => { forgetHostRoom(); location.reload(); }}>Open a new room</button>
        </Winner>
      )}
      <Stats state={state} pingMs={pingMs} open={stats} onToggle={() => setStats(open => !open)} />
      <Reconnecting online={online} weak={weak} />
    </>
  );
}

// The sunburst is the circle of players: one ray each. A ray burns black when
// its player is out, and turns red when the bomb is theirs.
function Floor({ state, stats }: { state: Seen; stats: boolean }) {
  const { W, H, tall } = useSize();
  const mood = useMood(state), danger = useDanger(state);
  useTicking(true, mood, danger);
  const { players, holderId, fromId } = state;
  const n = players.length, cx = W / 2, cy = H / 2;

  const geo = useMemo(() => {
    // Squash the angles so rays by the short sides are as roomy as the others.
    const kx = tall ? 1 : 1.35, ky = tall ? 1.7 : 1;
    const angle = (i: number) => { const t = (i / n) * Math.PI * 2 - (n < 5 ? Math.PI : 0); return Math.atan2(ky * Math.sin(t), kx * Math.cos(t)); };
    const rx = tall ? W * 0.267 : W * 0.325, ry = tall ? H * 0.3 : H * 0.282;
    const plate = (a: number) => 1 / Math.hypot(Math.cos(a) / rx, Math.sin(a) / ry);
    const edge = (a: number) => Math.min(cx / Math.abs(Math.cos(a)), cy / Math.abs(Math.sin(a)));
    const at = (a: number, r: number) => ({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    return { angle, rx, ry, plate, edge, at };
  }, [W, H, tall, n, cx, cy]);

  const line = tall ? 3 : H * 0.0055;
  const wedge = (i: number) => {
    // Several points along the outside, so two or three huge rays still work.
    const points = Array.from({ length: 9 }, (_, s) => { const p = geo.at(geo.angle(i - 0.5 + s / 8), W + H); return `${p.x} ${p.y}`; });
    return `M${cx} ${cy}L${points.join('L')}z`;
  };

  const seatOf = (id: string | null) => players.findIndex(p => p.id === id);
  const from = seatOf(fromId), to = seatOf(holderId);
  const rim = (seat: number, k = 1) => (seat < 0 ? { x: cx, y: cy } : geo.at(geo.angle(seat), geo.plate(geo.angle(seat)) * k));

  // Just inside the plate, clear of both the headline and the holder's name.
  const inside = (seat: number) => rim(seat, 0.72 + 0.17 * Math.abs(Math.cos(geo.angle(seat))));
  // Every throw is a high lob over the headline, whoever it is between.
  const a = inside(from), b = inside(to);
  const up = { x: (a.x + b.x) / 2, y: H * (tall ? 0.56 : 0.42) - (a.y + b.y) / 2 };
  const lob = (t: number) => { const u = 1 - t; return { x: u * u * a.x + 2 * u * t * up.x + t * t * b.x, y: u * u * a.y + 2 * u * t * up.y + t * t * b.y }; };

  const [flying, setFlying] = useState(true);
  const bombRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bombRef.current!;
    const place = (x: number, y: number, scale: number, turn: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale}) rotate(${turn}deg)`;
    const small = tall ? 0.62 : 0.56, rest = place(b.x, b.y, small, 0);
    el.style.transform = rest;
    // Joining halfway through a hold, or no wish for motion: no flight.
    const late = performance.now() - state.receivedAt > 400;
    if (reducedMotion() || late) return setFlying(false);
    setFlying(true);
    // One somersault on the way. Always the same speed, however late it is.
    const spin = b.x < a.x ? -360 : 360;
    const frames = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24, { x, y } = lob(t);
      return { transform: place(x, y, small + Math.sin(t * Math.PI) * 0.42, spin * t) };
    });
    const flight = el.animate(frames, { duration: FLIGHT_MS });
    flight.onfinish = () => {
      setFlying(false);
      const squash = (x: number, y: number) => ({ transform: `translateY(${(1 - y) * 40}%) scale(${x}, ${y})` });
      el.firstElementChild?.animate([squash(1.3, 0.66), squash(0.88, 1.14), squash(1.06, 0.95), squash(1, 1)], { duration: 320, easing: 'ease-out' });
    };
    return () => flight.cancel();
  }, [state.roundId, state.passSeq, W, H]);

  // The dashed path appears dash by dash, just behind the bomb.
  const dashes = from < 0 ? [] : Array.from({ length: 13 }, (_, i) => {
    const t = (i + 0.5) / 13, p = lob(t - 0.02), q = lob(t + 0.02), turn = Math.atan2(q.y - p.y, q.x - p.x);
    const dx = Math.cos(turn) * line * 3.4, dy = Math.sin(turn) * line * 3.4, mid = lob(t);
    return { d: `M${mid.x - dx} ${mid.y - dy}L${mid.x + dx} ${mid.y + dy}`, delay: (t + 0.06) * FLIGHT_MS };
  });
  // Three seconds of explosion is short for reading, and a longer one would slow
  // the game. So the certificate stays on the plate while the next round begins.
  const [filing, setFiling] = useState(() => (state.elapsedMs < 1000 && state.deaths.at(-1)) || null);
  useEffect(() => { const timer = setTimeout(() => setFiling(null), FILED_MS); return () => clearTimeout(timer); }, []);
  const corner = statsSize(stats, H, tall);
  const call = `${nameOf(state, holderId)}${flying ? ',' : ''}`;
  return (
    <main className="floor">
      <svg className="fill" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {players.map((p, i) => (
          <path key={p.id} d={wedge(i)} fill={!p.alive ? INK : p.id === holderId ? RED : i % 2 ? CREAM : MUSTARD} stroke={INK} strokeWidth={line} />
        ))}
        {players.map((p, i) => {
          const a = geo.angle(i), flip = Math.cos(a) < -1e-6, holds = p.id === holderId;
          // Stop short of the stats panel in the corner.
          const byCorner = Math.sin(a) < 0 && (tall ? Math.cos(a) > 0 : Math.cos(a) < 0);
          const clear = byCorner ? Math.max((cx - corner.w - line * 4) / Math.abs(Math.cos(a)), (cy - corner.h - line * 4) / Math.abs(Math.sin(a))) : Infinity;
          const outer = Math.min(geo.edge(a), 0.98 * Math.hypot(cx, cy), clear) - (tall ? 10 : H * 0.03);
          const label = p.connected ? p.name : `(${p.name})`;
          const room = outer - geo.plate(a) - (tall ? 8 : H * 0.025);
          const cap = (tall ? 19 : H * 0.05) * Math.min(1.9, Math.max(1, Math.sqrt(26 / n))) * (holds ? 1.3 : 1);
          const size = Math.min(cap, room / (letters(label) * 0.48));
          const spot = geo.at(a, outer);
          return (
            <text key={p.id} className="ray-name" transform={`translate(${spot.x} ${spot.y}) rotate(${(a * 180) / Math.PI + (flip ? 180 : 0)})`} y={size * 0.35} textAnchor={flip ? 'start' : 'end'} fontSize={size} fill={!p.alive ? '#8d7f66' : holds ? CREAM : INK}>{label}</text>
          );
        })}
        <ellipse cx={cx + line * 2.6} cy={cy + line * 2.6} rx={geo.rx} ry={geo.ry} fill={INK} stroke={INK} strokeWidth={line * 2.2} />
        <ellipse cx={cx} cy={cy} rx={geo.rx} ry={geo.ry} fill={danger < 3 ? CREAM : MUSTARD} stroke={INK} strokeWidth={line * 2.2} />
        <g key={state.passSeq} className={flying ? 'trail' : 'trail landed'} stroke={INK} strokeWidth={line * 2.4}>{dashes.map(({ d, delay }) => <path key={d} d={d} style={{ animationDelay: `${delay}ms` }} />)}</g>
      </svg>
      <div className="middle" role="status" style={tall ? { top: b.y < cy - 1 ? '62%' : '37%' } : undefined}>
        <div className="call-box"><Fit className="shout cut r call" max={tall ? 50 : H * 0.12}><span>{call}</span> <span>{flying ? 'catch' : state.stuck ? 'is stuck' : 'has it'}</span></Fit></div>
        <p className="shout left">{state.stuck && !flying ? 'No more throws' : state.move === 'forced' && fromId ? `${nameOf(state, fromId)} was too slow` : `${aliveCount(state)} left`}</p>
      </div>
      {filing && <Certificate state={state} death={filing} className="filing" />}
      <div className="flying" ref={bombRef}>{flying ? <Bomb mood={mood} danger={danger} pose="fly" /> : <Bomb mood={mood} danger={danger} />}</div>
    </main>
  );
}
