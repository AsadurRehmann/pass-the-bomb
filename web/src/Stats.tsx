// A small panel for whoever runs the projector. Closed unless they open it.
import type { Seen } from './net.ts';
import { useSoundOn } from './sound.ts';
import { CREAM, INK, MUSTARD, RED } from './art.ts';
import { Art } from './parts.tsx';

const GAUGE = `<svg viewBox="-50 -46 100 74"><path d="M-40 16A40 40 0 1 1 40 16z" fill="${CREAM}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M-24 -4l5 3M0 -26v7M24 -4l-5 3" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M0 8L17 -14" stroke="${RED}" stroke-width="8" stroke-linecap="round"/><circle cy="8" r="7" fill="${INK}"/></svg>`;

const MUFFLED = `<svg viewBox="-50 -46 100 74"><path d="M-34 -22h16L6 -40V22L-18 4h-16z" fill="${MUSTARD}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/><path d="M20 -22L42 4M42 -22L20 4" stroke="${RED}" stroke-width="9" stroke-linecap="round"/></svg>`;

// How much of the top corner it covers, so the names can stay clear of it.
export const statsSize = (open: boolean, H: number, tall: boolean) =>
  tall ? { w: open ? 190 : 96, h: open ? 156 : 48 } : { w: open ? H * 0.35 : Math.max(92, H * 0.112), h: open ? H * 0.145 : Math.max(46, H * 0.056) };

export function Stats({ state, pingMs, open, onToggle }: { state: Seen | null; pingMs: number | null; open: boolean; onToggle: () => void }) {
  const soundOn = useSoundOn();
  const players = state?.players ?? [];
  return (
    <aside className={`stats ${open ? 'open' : ''} ${state?.phase === 'lobby' ? 'in-lobby' : ''}`}>
      <button onClick={onToggle} aria-expanded={open} aria-label={open ? 'Hide game stats' : 'Show game stats'}><Art svg={GAUGE} /></button>
      {/* Any click turns sound on: see sound.ts. This one says so. */}
      {!soundOn && !open && <button aria-label="Sound is off. Click to turn it on" title="Sound is off. Click to turn it on"><Art svg={MUFFLED} /></button>}
      {open && (
        <dl>
          <dt>Connected</dt><dd>{players.filter(p => p.connected).length} of {players.length}</dd>
          <dt>Passes</dt><dd>{state?.passes ?? 0}</dd>
          <dt>Server reply</dt><dd>{pingMs === null ? 'Waiting' : `${pingMs} ms`}</dd>
        </dl>
      )}
    </aside>
  );
}
