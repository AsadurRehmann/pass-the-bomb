import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { fly, swatter } from '../art.ts';
import { Art } from '../parts.tsx';
import { noises } from '../sound.ts';
import { dice, type TaskProps } from './tools.ts';

const HIT = 54, NEAR = 90; // px from the middle of the fly
const HOP_MS = 1300;
const LATE_MS = 450; // a slap at where it was this recently was a fair try

// A fly sits on the Pass button. Two slaps finish it, then the button is clean
// enough to press. Pressing it with the fly still there is the mistake.
export function Fly({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [random] = useState(() => dice(seed));
  const [lives, setLives] = useState(tries ? 1 : 2);
  const [spot, setSpot] = useState({ x: 0.3, y: 0.25 });
  const [slap, setSlap] = useState<{ x: number; y: number; n: number } | null>(null);
  const area = useRef<HTMLDivElement>(null), bug = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const dead = lives === 0;

  const was = useRef({ x: 0, y: 0, at: -Infinity });
  const middle = () => { const r = bug.current!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const hop = () => { was.current = { ...middle(), at: performance.now() }; setSpot(now => {
    let next = now;
    while (Math.hypot(next.x - now.x, (next.y - now.y) * 0.5) < 0.3) next = { x: 0.08 + random() * 0.84, y: random() };
    return next;
  }); };
  useEffect(() => {
    if (dead || end) return;
    const timer = setInterval(hop, HOP_MS);
    return () => clearInterval(timer);
  }, [dead, end]);

  const press = (e: PointerEvent) => {
    const box = area.current!.getBoundingClientRect(), from = (p: { x: number; y: number }) => Math.hypot(e.clientX - p.x, e.clientY - p.y);
    const away = from(middle());
    if (dead) return;
    setSlap(s => ({ x: e.clientX - box.left, y: e.clientY - box.top, n: (s?.n ?? 0) + 1 }));
    noises.slap();
    if (away <= HIT) { setLives(lives - 1); if (lives > 1) hop(); return; }
    if (away <= NEAR || (performance.now() - was.current.at < LATE_MS && from(was.current) <= NEAR)) return;
    if (button.current!.contains(e.target as Node)) onWrong();
  };
  // Finish on the click, so the same tap can never do both.
  const click = (keyboard: boolean) => { if (dead) onDone(); else if (keyboard) { setLives(lives - 1); hop(); } };
  const clean = useRef(false); // the press began after the fly was gone
  return (
    <>
      <p className="shout" key={String(dead)}>{dead ? 'Now press pass' : 'Swat the fly'}</p>
      <div className="desk-top" ref={area} onPointerDown={e => { clean.current = dead; press(e); }}>
        <button ref={button} className="press pass" onClick={e => { if (e.detail === 0) click(true); else if (clean.current) click(false); }}>Pass</button>
        <div className="bug-room" aria-hidden="true">
          <div ref={bug} className={`bug ${dead ? 'flat' : lives === 1 && !tries ? 'dizzy' : ''}`} style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}><Art svg={dead ? FLAT : lives === 1 && !tries ? DIZZY : SIT} /></div>
        </div>
        {slap && <div key={slap.n} className="slap" style={{ left: slap.x, top: slap.y }}><Art svg={swatter} /></div>}
      </div>
    </>
  );
}
const SIT = fly('sit'), DIZZY = fly('dizzy'), FLAT = fly('flat');
