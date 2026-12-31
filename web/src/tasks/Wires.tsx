import { useEffect, useMemo, useRef, useState } from 'react';
import { swatch, wire, type Ink } from '../art.ts';
import { Art } from '../parts.tsx';
import { noises } from '../sound.ts';
import { dice, shuffle, type TaskProps } from './tools.ts';

const INKS: Ink[] = ['Red', 'Yellow', 'Black', 'White'];
const ROUNDS = 2;

export function bundles(seed: number, tries: number) {
  const random = dice(seed);
  return shuffle(INKS, random).slice(0, tries ? 1 : ROUNDS).map(ink => {
    const other = shuffle(INKS.filter(i => i !== ink), random)[0]!;
    return { ink, wires: shuffle([ink, ink, other], random).map(i => ({ ink: i, wobble: 20 + random() * 40 })) };
  });
}

// Two wires have the named colour and one has not. Cut that one, then once more. The wires
// carry their names and patterns, so nobody has to see the colour.
export function Wires({ seed, tries, onDone, onWrong }: TaskProps) {
  const [rounds] = useState(() => bundles(seed, tries));
  const [at, setAt] = useState(0);
  const [cut, setCut] = useState(-1);
  const timer = useRef(0);
  const round = rounds[at]!;
  const art = useMemo(() => round.wires.map((w, i) => wire(w.ink, w.wobble, i === cut)), [round, cut]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const snip = (i: number) => {
    if (cut >= 0) return;
    setCut(i);
    if (round.wires[i]!.ink === round.ink) { noises.zap(); return onWrong(); }
    noises.snip();
    if (at + 1 === rounds.length) return onDone();
    timer.current = window.setTimeout(() => { setCut(-1); setAt(at + 1); }, 320);
  };
  return (
    <>
      <p className="shout" key={at}>Don't cut <Art svg={SWATCHES[round.ink]} className="chip" />{round.ink}</p>
      <div className="strands" key={`w${at}`}>
        {round.wires.map((w, i) => <button key={i} aria-label={`Cut the ${w.ink.toLowerCase()} wire`} className={i === cut ? 'cut-it' : ''} onPointerDown={() => snip(i)} onClick={e => { if (e.detail === 0) snip(i); }}><Art svg={art[i]!} /><span>{w.ink}</span></button>)}
      </div>
    </>
  );
}
const SWATCHES = Object.fromEntries(INKS.map(i => [i, swatch(i)])) as Record<Ink, string>;
