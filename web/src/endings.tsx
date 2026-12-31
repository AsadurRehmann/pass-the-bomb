// Full-screen moments shared by projector and phones: explosion and winner.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { boot, burst, CREAM, glove, hose, INK, MUSTARD, RED } from './art.ts';
import { boom } from './sound.ts';
import { Certificate, deathOf } from './Certificate.tsx';
import type { Seen } from './net.ts';
import { aliveCount, Art, Bomb, Fit, shake, useSize } from './parts.tsx';

// loud: with a big screen, only it and the player who blew up make the noise.
// state: with it, the victim's certificate is shown instead of name and verb.
export function Explosion({ name, verb, note, loud = false, state }: { name: string; verb: string; note: ReactNode; loud?: boolean; state?: Seen }) {
  const death = state && deathOf(state, state.victimId);
  const { W, H, tall, m } = useSize();
  const screen = useRef<HTMLElement>(null);
  useEffect(() => {
    if (loud) boom();
    shake(screen.current, m * 0.045, 900);
    const thud = setTimeout(() => shake(screen.current, m * 0.012, 260), STAMP_MS);
    return () => clearTimeout(thud);
  }, []);
  const svg = useMemo(() => {
    const sx = tall ? 1 : 1.55, sy = tall ? 1.6 : 1, k = tall ? 1.9 : 1;
    const line = `stroke="${INK}" stroke-width="${m * 0.013}" stroke-linejoin="round"`;
    const ring = (n: number, o: number, i: number, seed: number, fill: string, extra = '') => `<polygon points="${burst(n, o * m, i * m, seed, 0.3, sx, sy)}" fill="${fill}" ${extra}/>`;
    // Bits fly out from the middle: --dx and --dy say where they started.
    const bit = (x: number, y: number, r: number, s: number, art: string) =>
      `<g class="bit" style="--dx:${((0.5 - x) * W).toFixed(0)}px;--dy:${((0.5 - y) * H).toFixed(0)}px"><g transform="translate(${x * W} ${y * H}) rotate(${r}) scale(${(s * m) / 1080})">${art}</g></g>`;
    const eyeball = (lean: number) => `<ellipse rx="44" ry="54" fill="${CREAM}" stroke="${INK}" stroke-width="10"/><circle cx="${lean * 22}" cy="24" r="10" fill="${INK}"/>`;
    // Splinters and smoke that fly right off the screen.
    const splinters = Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.13, far = (W + H) * (0.62 + (i % 4) * 0.08), s = m * (0.035 + (i % 3) * 0.016);
      const shape = i % 3 === 2
        ? `<circle r="${s * 1.5}" fill="${CREAM}" ${line}/>`
        : `<path d="M${-s} ${-s * 0.5}L${s * 1.5} 0L${-s * 0.6} ${s * 0.8}z" fill="${i % 2 ? MUSTARD : INK}" ${line}/>`;
      return `<g class="splinter" style="--fx:${(Math.cos(a) * far).toFixed(0)}px;--fy:${(Math.sin(a) * far).toFixed(0)}px;--turn:${i % 2 ? 540 : -420}deg;animation-duration:${0.65 + (i % 4) * 0.13}s">${shape}</g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%">
      <g transform="translate(${W / 2} ${H / 2})"><g class="blast">
        <g transform="translate(${m * 0.025} ${m * 0.03})">${ring(19, 0.74, 0.5, 11, INK)}</g>
        ${ring(19, 0.74, 0.5, 11, MUSTARD, line)}${ring(17, 0.56, 0.41, 23, INK)}
      </g></g>
      ${bit(tall ? 0.17 : 0.07, tall ? 0.2 : 0.17, -38, 1.9 * k, boot(-18, 0))}
      ${bit(tall ? 0.85 : 0.945, tall ? 0.74 : 0.42, 40, 1.9 * k, boot(18, 0, 0, -1))}
      ${bit(tall ? 0.13 : 0.08, tall ? 0.74 : 0.86, -30, 2 * k, glove(0, 0, 0, 'open'))}
      ${bit(tall ? 0.62 : 0.8, tall ? 0.11 : 0.085, 0, 1.5 * k, eyeball(-0.5))}
      ${bit(tall ? 0.87 : 0.9, tall ? 0.09 : 0.13, 0, 1.5 * k, eyeball(-0.8))}
      <g transform="translate(${W / 2} ${H / 2})"><g class="fireball">${ring(23, 1.25, 0.8, 31, CREAM, line)}${ring(21, 0.85, 0.55, 5, RED, line)}${ring(17, 0.56, 0.36, 9, MUSTARD, line)}${ring(13, 0.3, 0.17, 3, CREAM, line)}</g></g>
      <g transform="translate(${W / 2} ${H / 2})"><circle class="shock" r="${m * 0.5}" fill="none" stroke="${INK}" stroke-width="${m * 0.05}"/></g>
      <g transform="translate(${W / 2} ${H / 2})">${splinters}</g>
    </svg>`;
  }, [W, H, tall, m]);
  return (
    <main className="explosion" ref={screen}>
      <Art svg={svg} className="fill" />
      {death ? <Certificate state={state} death={death} className="arriving" /> : <div className="who" role="status">
        <div><Fit className="shout cut" max={H * (tall ? 0.3 : 0.5)}>{name}</Fit></div>
        <div className="stamping"><Fit as="p" className="shout stamp" max={H * (tall ? 0.075 : 0.14)}>{verb}</Fit></div>
      </div>}
      <div className="sign"><b className="shout">0</b><span>seconds since the last accident. {note}</span></div>
    </main>
  );
}

const STAMP_MS = 850; // when the stamp lands: see .stamp in game.css

export function rays(W: number, H: number) {
  let d = '';
  // Just past the corners, so it can also turn without showing an edge.
  const reach = Math.hypot(W, H) * 0.53;
  for (let i = 0; i < 16; i++) {
    const point = (a: number) => `${W / 2 + Math.cos(a) * reach} ${H / 2 + Math.sin(a) * reach}`;
    d += `M${W / 2} ${H / 2}L${point((i / 8) * Math.PI)}L${point(((i + 0.5) / 8) * Math.PI)}z`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%"><path d="${d}" fill="${CREAM}" stroke="${INK}" stroke-width="${Math.min(W, H) * 0.006}"/></svg>`;
}

// What to say when a game stopped before anyone could win.
export function whyStopped(state: Seen, onBigScreen: boolean) {
  if (state.stopped === 'no-host') return onBigScreen ? 'This screen was gone for a minute, so the game stopped.' : 'The big screen was gone for a minute, so the game stopped.';
  return state.stopped === 'too-long' ? 'This game ran far too long, so the factory shut it down.' : null;
}

export function AfterBlast({ state }: { state: Seen }) {
  const left = aliveCount(state), gone = state.goneIds.length;
  return <>{left} {left === 1 ? 'worker' : 'workers'} left.{gone > 0 && ` ${gone} walked off the job.`}</>;
}

// The rest of the shift, applauding. Gloves only, for safety.
const CHEER = `<svg viewBox="-70 -75 140 330" overflow="visible">${hose('M0 40Q-14 130 0 300')}${glove(0, 0, 0, 'open')}</svg>`;

export function Winner({ name, verb, note, children }: { name: string; verb: string; note: ReactNode; children?: ReactNode }) {
  const { W, H, tall } = useSize();
  return (
    <main className="winner">
      <Art svg={useMemo(() => rays(W, H), [W, H])} className="fill turning" />
      <div className="crowd" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(i => <Art key={i} svg={CHEER} />)}</div>
      <Bomb mood={0} pose="stand" className="hero" />
      <div className="who" role="status">
        <div><Fit className="shout cut r" max={H * (tall ? 0.17 : 0.26)}>{name}</Fit></div>
        <div><Fit as="p" className="shout cut" max={H * (tall ? 0.11 : 0.13)}>{verb}</Fit></div>
      </div>
      <div className="foot"><p>{note}</p>{children}</div>
    </main>
  );
}
