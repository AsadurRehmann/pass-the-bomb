import { useState } from 'react';
import { CREAM, INK, MUSTARD, RED } from '../art.ts';
import { dice, shuffle, type TaskProps } from './index.ts';

// Four inks that differ in lightness as well as hue, so they can be told apart
// with any common kind of colour blindness.
const COLOURS = [
  { name: 'Red', ink: RED },
  { name: 'Yellow', ink: MUSTARD },
  { name: 'Black', ink: INK },
  { name: 'White', ink: CREAM },
];
const ROUNDS = 2;

export function Stroop({ seed, onDone, onWrong }: TaskProps) {
  const [rounds] = useState(() => {
    const random = dice(seed);
    return Array.from({ length: ROUNDS }, () => {
      const [word, ink] = shuffle(COLOURS, random) as [(typeof COLOURS)[number], (typeof COLOURS)[number]];
      const askInk = random() < 0.65;
      return { word, ink, askInk, answer: askInk ? ink : word };
    });
  });
  const [at, setAt] = useState(0);
  const round = rounds[at]!;

  const choose = (name: string) => {
    if (name !== round.answer.name) return onWrong();
    if (at + 1 === ROUNDS) onDone(); else setAt(at + 1);
  };
  return (
    <div className="task stroop">
      <p className="shout">{round.askInk ? 'Tap the ink colour' : 'Tap what it says'}<small>{at + 1} of {ROUNDS}. {round.askInk ? 'Ignore what the word says.' : 'Ignore the ink.'}</small></p>
      <div key={at} className="word shout cut" style={{ color: round.ink.ink }}>{round.word.name}</div>
      <div className="answers">{COLOURS.map(c => <button key={c.name} onClick={() => choose(c.name)}>{c.name}</button>)}</div>
    </div>
  );
}
