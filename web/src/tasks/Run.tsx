import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskKind } from '../../../shared/messages.ts';
import type { Mood } from '../art.ts';
import { Bomb, reducedMotion } from '../parts.tsx';
import { noises } from '../sound.ts';
import { TASKS } from './index.ts';
import type { End } from './tools.ts';

const WON_MS = 480; // long enough to enjoy, short enough while a fuse burns
const LOST_MS = 750;
const SETTLE_MS = 250; // a tap meant for the screen before this one must not count
const JEERS = ['Ha.', 'Again.', 'Lovely.', 'Thumbs, eh.'], SULKS = ['Rats.', 'Fine.', 'Hmph.'];

// Runs one task: the bomb watching, the reactions, and a fresh start after a slip.
export function RunTask({ kind, seed, mood, danger, onSolved, onSlip, onDone }: { kind: TaskKind; seed: number; mood: Mood; danger: number; onSolved?: () => void; onSlip?: () => void; onDone: () => void }) {
  const [slips, setSlips] = useState(0);
  const [end, setEnd] = useState<End>(null);
  const [settled, setSettled] = useState(false);
  const box = useRef<HTMLDivElement>(null), over = useRef(false), timer = useRef(0);
  const { play: Play, won, lost } = TASKS[kind];

  useEffect(() => {
    const soon = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => { clearTimeout(soon); clearTimeout(timer.current); };
  }, []);

  const finish = useCallback((how: 'won' | 'lost', ms: number, then: () => void) => {
    if (over.current) return; // a second finger, or a late tap
    over.current = true;
    setEnd(how);
    noises.stamp();
    timer.current = window.setTimeout(then, ms);
  }, []);
  const win = useCallback(() => {
    if (!over.current) onSolved?.();
    finish('won', WON_MS, onDone);
  }, []);
  const slip = useCallback(() => {
    if (over.current) return;
    finish('lost', LOST_MS, () => { over.current = false; setEnd(null); setSlips(n => n + 1); });
    noises.bad();
    navigator.vibrate?.(150);
    onSlip?.();
    const shift = (x: number, y: number, r: number) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg)` });
    box.current?.closest('main')?.animate(
      reducedMotion() ? [{ opacity: 0.3 }, { opacity: 1 }] : [shift(0, 0, 0), shift(-16, 5, -1.5), shift(14, -6, 1.5), shift(-12, -4, -1), shift(9, 4, 1), shift(-5, 0, 0), shift(0, 0, 0)],
      { duration: 380 },
    );
  }, []);

  const words = end === 'lost' ? JEERS : SULKS;
  return (
    <>
      <div className={`watcher ${end ?? ''}`}>
        <Bomb mood={end === 'lost' ? 0 : mood} danger={end ? 0 : danger} className="holder" />
        {end && <p className="says shout">{words[(seed + slips) % words.length]}</p>}
      </div>
      <div ref={box} className={`task ${kind} ${end ?? ''} ${settled ? '' : 'fresh'}`} onContextMenu={e => e.preventDefault()}>
        <Play key={slips} seed={seed + slips * 7919} tries={slips} end={end} onDone={win} onWrong={slip} />
        {end && <p className={`shout verdict ${end}`} role="status">{end === 'won' ? won : lost}</p>}
      </div>
    </>
  );
}
