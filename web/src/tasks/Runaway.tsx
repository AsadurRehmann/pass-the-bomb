import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { runawayButton } from '../art.ts';
import { Art } from '../parts.tsx';
import { dice, type TaskProps } from './index.ts';

type Spot = { x: number; y: number }; // 0 to 1 across the free space

// The Pass button runs about. It slips away from the first two or three catches, then
// it is worn out and stays put long enough for anyone.
export function Runaway({ seed, onDone, onWrong }: TaskProps) {
  const [random] = useState(() => dice(seed));
  const [dodges, setDodges] = useState(() => 2 + Math.floor(random() * 2));
  const [path, setPath] = useState<[Spot, Spot]>(() => [{ x: 0, y: 0.8 }, { x: 0.9, y: 0.1 }]);
  const area = useRef<HTMLDivElement>(null);
  const [free, setFree] = useState({ w: 0, h: 0 });
  const tired = dodges === 0;

  const run = () => setPath(([, now]) => {
    let next = now;
    // Far enough to be worth chasing.
    while (Math.hypot(next.x - now.x, (next.y - now.y) * 0.6) < 0.4) next = { x: random(), y: random() };
    return [now, next];
  });

  useEffect(() => {
    const el = area.current!, button = el.querySelector('button')!;
    const measure = () => setFree({ w: el.clientWidth - button.offsetWidth - 16, h: el.clientHeight - button.offsetHeight - 14 });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const timer = setInterval(run, tired ? 1900 : 900);
    return () => clearInterval(timer);
  }, [tired]);

  const grab = (e: PointerEvent) => {
    e.stopPropagation();
    if (tired) return onDone();
    setDodges(d => d - 1);
    run();
  };

  const px = (s: Spot) => ({ x: 8 + s.x * free.w, y: 7 + s.y * free.h });
  const a = px(path[0]), b = px(path[1]);
  return (
    <div className="task runaway">
      <div className="yard" ref={area} onPointerDown={onWrong}>
        <svg className="fill" aria-hidden="true"><line x1={a.x + 90} y1={a.y + 60} x2={b.x + 90} y2={b.y + 60} /></svg>
        <button className={tired ? 'run tired' : 'run'} aria-label="Pass" style={{ transform: `translate(${b.x}px, ${b.y}px)` }} onPointerDown={grab} onClick={e => { if (e.detail === 0) onDone(); }}>
          <Art svg={BUTTON} />
        </button>
      </div>
      <p className="shout">Catch the button<small>{tired ? 'It is worn out. Now.' : 'A missed tap starts it again.'}</small></p>
    </div>
  );
}
const BUTTON = runawayButton();
