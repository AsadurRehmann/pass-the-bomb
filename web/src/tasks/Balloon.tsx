import { useEffect, useRef, useState } from 'react';
import { balloon, balloonOutline, popped } from '../art.ts';
import { noises, squeak } from '../sound.ts';
import { dice, type TaskProps } from './tools.ts';

const START = 0.36, HALF = 0.75, FULL = 0.88, BURST = 1.22; // the outline is 1

// Hold to blow, let go when it fills the outline. Letting go too early costs
// nothing: hold again.
export function Balloon({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [perSecond] = useState(() => 0.3 + dice(seed)() * 0.09);
  const [holding, setHolding] = useState(false);
  const [face, setFace] = useState<'calm' | 'ready' | 'scared'>('calm');
  const body = useRef<SVGGElement>(null), size = useRef(tries ? HALF : START);

  useEffect(() => {
    if (!holding || end) return;
    let frame = 0, last = performance.now(), squeaked = size.current;
    const grow = (t: number) => {
      // A phone that stutters must not skip straight past the outline.
      // Once full it swells slowly, so there is time to notice and let go.
      size.current += (Math.min(60, Math.max(0, t - last)) / 1000) * perSecond * (size.current < FULL ? 1 : 0.6);
      last = t;
      const s = size.current, wobble = s > FULL ? Math.sin(t / 22) * 1.8 : 0;
      body.current?.setAttribute('transform', `translate(150 280) rotate(${wobble}) scale(${s}) translate(-150 -280)`);
      setFace(s < FULL ? 'calm' : s < 1.08 ? 'ready' : 'scared');
      if (s - squeaked > 0.07) { squeaked = s; squeak(s); }
      if (s >= BURST) { noises.pop(); setHolding(false); return onWrong(); }
      frame = requestAnimationFrame(grow);
    };
    frame = requestAnimationFrame(grow);
    // The finger may leave the button, the page or the screen.
    const stop = () => { setHolding(false); if (size.current >= FULL) onDone(); };
    for (const e of ['pointerup', 'pointercancel', 'keyup', 'blur']) addEventListener(e, stop);
    return () => { cancelAnimationFrame(frame); for (const e of ['pointerup', 'pointercancel', 'keyup', 'blur']) removeEventListener(e, stop); };
  }, [holding, end]);

  const start = () => { if (!end) setHolding(true); };
  return (
    <>
      <p className="shout">Fill the outline</p>
      <svg className={`balloon ${end ?? ''}`} viewBox="0 0 300 300" aria-hidden="true" onPointerDown={start}>
        <g dangerouslySetInnerHTML={{ __html: balloonOutline }} />
        {end === 'lost' ? <g dangerouslySetInnerHTML={{ __html: popped }} />
          : <g className="flight"><g ref={body} transform={`translate(150 280) scale(${size.current}) translate(-150 -280)`} dangerouslySetInnerHTML={FACES[face]} /></g>}
      </svg>
      <button className={`press pump ${face}`} onPointerDown={start} onKeyDown={e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) start(); }}>{face === 'calm' ? 'Hold to blow' : 'Let go'}</button>
    </>
  );
}
const FACES = { calm: { __html: balloon('calm') }, ready: { __html: balloon('ready') }, scared: { __html: balloon('scared') } };
