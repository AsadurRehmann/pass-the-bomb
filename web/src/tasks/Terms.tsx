import { Fragment, useState } from 'react';
import { dice, shuffle, type TaskProps } from './index.ts';

const CLAUSES = [
  'The Holder accepts that the bomb is shy and must not be stared at.',
  'Any fingers lost remain the property of the Factory.',
  'The Holder may not name the bomb. Its name is Gerald.',
  'Screaming is permitted between 9 and 5 on weekdays.',
  'The Factory is not responsible for eyebrows.',
  'Running with the bomb is forbidden. Brisk walking is encouraged.',
  'The Holder agrees that this was, in fact, their idea.',
  'Blaming the person to your left is a recognised safety procedure.',
  'Tea breaks are suspended while anything is ticking.',
  'The bomb has read these terms and has some concerns.',
  'Hiding under a desk counts as overtime but is not paid.',
  'By breathing, the Holder accepts clauses 14 to 900.',
  'Lawyers may not be thrown at the bomb, or the other way round.',
  'All complaints must be submitted before the explosion, in triplicate.',
];
const DECOYS = ['I disagree', 'Ask me later', 'Read it aloud'];

export function Terms({ seed, onDone, onWrong }: TaskProps) {
  const [page] = useState(() => {
    const random = dice(seed);
    const decoys = shuffle(DECOYS, random);
    return { clauses: shuffle(CLAUSES, random), agreeAt: 8 + Math.floor(random() * 4), decoyAt: new Map([[3, decoys[0]!], [6, decoys[1]!]]), right: random() < 0.5 };
  });
  return (
    <div className="task terms">
      <p className="shout">Agree to the terms<small>The real button is in there. It is very small.</small></p>
      <div className="scroll" tabIndex={0}>
        {page.clauses.map((text, i) => (
          <Fragment key={text}>
            <p>{i + 1}. {text}</p>
            {page.decoyAt.has(i) && <button className="decoy" onClick={onWrong}>{page.decoyAt.get(i)}</button>}
            {i === page.agreeAt && <div className={page.right ? 'agree right' : 'agree'}><button onClick={onDone}>I agree</button></div>}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
