import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { food, hungry, type Food } from '../art.ts';
import { Art } from '../parts.tsx';
import { noises } from '../sound.ts';
import { dice, distance, shuffle, type TaskProps } from './tools.ts';

const FOODS: Food[] = ['donut', 'banana', 'cheese', 'fish', 'chilli'];
const COURSES = 2;
const NEAR = 30; // px outside the bomb that still count as in its mouth

export function order(seed: number, tries: number) {
  const random = dice(seed), plate = shuffle(FOODS, random).slice(0, 3);
  return { plate, wants: shuffle(plate, random).slice(0, tries ? 1 : COURSES) };
}

// The bomb is thinking of a food. Drag that one into its mouth, two courses.
export function Feed({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [menu] = useState(() => order(seed, tries));
  const [eaten, setEaten] = useState<Food[]>([]);
  const [mouth, setMouth] = useState<'wait' | 'open' | 'chew' | 'spit'>('wait');
  const drag = useRef<{ el: HTMLElement; what: Food; x: number; y: number } | null>(null);
  const face = useRef<HTMLDivElement>(null), timer = useRef(0);
  const want = menu.wants[Math.min(eaten.length, menu.wants.length - 1)]!;
  const bomb = useMemo(() => hungry(mouth), [mouth]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const isNear = (e: PointerEvent) => distance(e.clientX, e.clientY, face.current!.getBoundingClientRect()) <= NEAR;
  const feed = (what: Food) => {
    if (what !== want) { noises.spit(); setMouth('spit'); return onWrong(); }
    noises.chomp();
    setMouth('chew');
    setEaten([...eaten, what]);
    if (eaten.length + 1 === menu.wants.length) return onDone();
    timer.current = window.setTimeout(() => setMouth('wait'), 300);
  };
  const pick = (e: PointerEvent<HTMLElement>, what: Food) => {
    if (end || drag.current) return;
    drag.current = { el: e.currentTarget, what, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('held');
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.el.style.translate = `${e.clientX - d.x}px ${e.clientY - d.y}px`;
    setMouth(isNear(e) ? 'open' : 'wait');
  };
  const drop = (e: PointerEvent, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.classList.remove('held');
    if (!cancelled && isNear(e)) return feed(d.what);
    d.el.style.translate = '';
    setMouth('wait');
    // A tap does nothing but show the way.
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) d.el.animate([{ transform: 'none' }, { transform: 'translateY(-46px) scale(1.12)' }, { transform: 'none' }], 380);
  };
  return (
    <>
      <p className="shout">Feed it the {want}</p>
      <div className={`diner ${mouth}`}>
        <div className="mouth" ref={face}><Art svg={bomb} /></div>
        <div className="thought" key={want}><Art svg={PICTURES[want]} /></div>
      </div>
      <div className="foods">
        {menu.plate.map(what => (
          <button key={what} aria-label={what} className={`${eaten.includes(what) ? 'eaten' : ''} ${mouth === 'spit' && what !== want ? 'spat' : ''}`} onPointerDown={e => pick(e, what)} onPointerMove={move} onPointerUp={e => drop(e)} onPointerCancel={e => drop(e, true)} onClick={e => { if (e.detail === 0) feed(what); }}><Art svg={PICTURES[what]} /></button>
        ))}
      </div>
    </>
  );
}
const PICTURES = Object.fromEntries(FOODS.map(f => [f, food(f)])) as Record<Food, string>;
