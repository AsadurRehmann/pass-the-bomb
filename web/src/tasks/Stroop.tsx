import { useEffect, useMemo, useState } from 'react';
import { inkWord, swatch, type Ink } from '../art.ts';
import { Art } from '../parts.tsx';
import { noises } from '../sound.ts';
import { dice, shuffle, type TaskProps } from './tools.ts';

const INKS: Ink[] = ['Red', 'Yellow', 'Black', 'White'];
const ROUNDS = 2;
const SWAP_AFTER_MS = 450;

export function questions(seed: number, tries: number) {
  const random = dice(seed), length = tries ? 1 : ROUNDS;
  let last: Ink | undefined;
  const rounds = Array.from({ length }, () => {
    const [ink, word] = shuffle(INKS.filter(i => i !== last), random) as [Ink, Ink];
    last = ink;
    return { ink, word, answers: random() < 0.5 ? [ink, word] : [word, ink] };
  });
  return { rounds, swapIn: Math.floor(random() * length) };
}

// A colour word in the wrong ink, and two answers: the ink and the word. Once per
// try the answers change places. Each ink also has its own pattern.
export function Stroop({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [{ rounds, swapIn }] = useState(() => questions(seed, tries));
  const [at, setAt] = useState(0);
  const [swapped, setSwapped] = useState(false);
  const round = rounds[at]!;
  const art = useMemo(() => inkWord(round.word, round.ink), [round]);

  useEffect(() => {
    setSwapped(false);
    if (at !== swapIn) return;
    const timer = setTimeout(() => { setSwapped(true); noises.dodge(); }, SWAP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [at]);

  const choose = (ink: Ink) => {
    if (ink !== round.ink) return onWrong();
    if (at + 1 === rounds.length) return onDone();
    noises.good();
    setAt(at + 1);
  };
  return (
    <>
      <p className="shout">Tap the ink colour</p>
      <div key={at} className={`word ${end ?? ''}`}><Art svg={art} /></div>
      <div key={`a${at}`} className={swapped ? 'answers swapped' : 'answers'}>
        {round.answers.map(ink => <button key={ink} onClick={() => choose(ink)}><Art svg={SWATCHES[ink]} />{ink}</button>)}
      </div>
    </>
  );
}
const SWATCHES = Object.fromEntries(INKS.map(i => [i, swatch(i)])) as Record<Ink, string>;
