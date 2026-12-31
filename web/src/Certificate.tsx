// The factory's death certificate. The server decides the facts and the line,
// this only draws them. Every line is in shared/certificates.ts.
import type { Death } from '../../shared/messages.ts';
import type { Seen } from './net.ts';
import { Fit, letters, nameOf } from './parts.tsx';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;
const DOING = { runaway: 'Chasing a button', stroop: 'Naming a colour', terms: 'Reading the terms', balloon: 'Inflating a balloon', popups: 'Not touching anything', wires: 'Cutting a wire', feed: 'Feeding the bomb', fly: 'Swatting a fly' } as const;

function lastSeen({ cause, task }: Death) {
  if (cause === 'left') return 'Leaving';
  if (cause === 'choosing') return 'Picking a victim';
  return task ? DOING[task] : 'Stuck to the bomb';
}

export function Certificate({ state, death, className = '' }: { state: Seen; death: Death; className?: string }) {
  const name = nameOf(state, death.playerId), from = nameOf(state, death.fromId);
  const held = death.heldMs === null ? '' : seconds(death.heldMs);
  const words: Record<string, string> = { name, from, time: held };
  const line = death.line?.replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? '');
  return (
    <article className={`certificate ${className}`} role="status">
      <header><span>Certificate of death</span><span>No. {state.deaths.indexOf(death) + 1}</span></header>
      <div className="deceased"><Fit className="shout" max={160}>{name}</Fit></div>
      {line && <p className="remark">{line}</p>}
      <dl>
        <div><dt>Last seen</dt><dd>{lastSeen(death)}</dd></div>
        {held && <div><dt>Held it for</dt><dd>{held}</dd></div>}
        {held && <div><dt>{death.move === 'forced' ? 'Dropped by' : 'Supplied by'}</dt><dd style={{ '--fit': Math.min(1, 11 / letters(from)) } as React.CSSProperties}>{from || 'The factory'}</dd></div>}
      </dl>
      <p className="shout seal">Out</p>
    </article>
  );
}

export const deathOf = (state: Seen, id: string | null) => state.deaths?.find(d => d.playerId === id);
