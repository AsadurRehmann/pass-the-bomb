import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { runawayButton } from '../art.ts';
import { Art } from '../parts.tsx';
import { noises } from '../sound.ts';
import { dice, distance, type TaskProps } from './tools.ts';

type Spot = { x: number; y: number }; // 0 to 1 across the free space
const TAUNTS = ['Nope', 'Too slow', 'So close', 'Not today', 'Cute'];
const NEAR = 34; // px outside the button that still count as a catch
const LATE_MS = 450; // grabbing where it was this recently is not a mistake

// The Pass button runs about and is rude about it. It slips away from the first two
// catches, or one after a slip, then it is worn out and lets anyone have it.
export function Runaway({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [random] = useState(() => dice(seed));
  const [dodges, setDodges] = useState(() => (tries ? 1 : 2));
  const [taunt, setTaunt] = useState(-1);
  const [path, setPath] = useState<[Spot, Spot]>(() => [{ x: 0, y: 0.8 }, { x: 0.9, y: 0.4 }]);
  const area = useRef<HTMLDivElement>(null);
  const [free, setFree] = useState({ w: 0, h: 0 });
  const tired = dodges === 0;

  const was = useRef<{ box: DOMRect; at: number } | null>(null);
  const box = () => area.current!.querySelector('button')!.getBoundingClientRect();
  const run = () => { was.current = { box: box(), at: performance.now() }; setPath(([, now]) => {
    let next = now;
    // Far enough to be worth chasing.
    while (Math.hypot(next.x - now.x, (next.y - now.y) * 0.6) < 0.4) next = { x: random(), y: random() };
    return [now, next];
  }); };

  useEffect(() => {
    const el = area.current!, button = el.querySelector('button')!;
    const measure = () => setFree({ w: el.clientWidth - button.offsetWidth - 16, h: Math.max(0, el.clientHeight - button.offsetHeight - 14) });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (end || tired) return; // worn out: it stays where it is
    const timer = setInterval(run, 1000);
    return () => clearInterval(timer);
  }, [tired, end]);

  const grab = () => {
    if (tired) return onDone();
    noises.dodge();
    setDodges(d => d - 1);
    setTaunt(Math.floor(random() * TAUNTS.length));
    run();
  };
  const press = (e: PointerEvent) => {
    const near = (r: DOMRect) => distance(e.clientX, e.clientY, r) <= NEAR;
    if (near(box())) return grab();
    const before = was.current;
    if (tired || (before && performance.now() - before.at < LATE_MS && near(before.box))) return;
    onWrong();
  };

  const px = (s: Spot) => ({ x: 8 + s.x * free.w, y: 7 + s.y * free.h });
  const a = px(path[0]), b = px(path[1]);
  return (
    <>
      <p className="shout">Catch the button</p>
      <div className="yard" ref={area} onPointerDown={press}>
        <svg className="fill" aria-hidden="true"><line x1={a.x + 90} y1={a.y + 60} x2={b.x + 90} y2={b.y + 60} /></svg>
        <button className={tired ? 'run tired' : 'run'} aria-label="Pass" style={{ transform: `translate(${b.x}px, ${b.y}px)` }} onClick={e => { if (e.detail === 0) onDone(); }}>
          <Art svg={tired ? WORN : FRESH} className="body" />
          {(tired || taunt >= 0) && <span key={dodges} className={b.x > free.w / 2 ? 'taunt left' : 'taunt'}>{tired ? 'Fine. Take it' : TAUNTS[taunt]}</span>}
        </button>
      </div>
    </>
  );
}
const FRESH = runawayButton(), WORN = runawayButton(true);
