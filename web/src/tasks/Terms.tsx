import { Fragment, useState } from 'react';
import { dice, shuffle, type TaskProps } from './tools.ts';

const CLAUSES = [
  'The bomb is shy and must not be stared at.',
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
  'Complaints must be submitted before the explosion, in triplicate.',
];
// Big, bold and wrong. Read to the end of it.
const FAKES = ['I agree to explode', 'I agree to everything', 'I agree to pay for this'];

export function contract(seed: number) {
  const random = dice(seed), agreeAt = 4 + Math.floor(random() * 2);
  return { clauses: shuffle(CLAUSES, random).slice(0, agreeAt + 3), agreeAt, fakeAt: 1 + Math.floor(random() * 2), fake: shuffle(FAKES, random)[0]!, right: random() < 0.5 };
}

export function Terms({ seed, end, onDone, onWrong }: TaskProps) {
  const [page] = useState(() => contract(seed));
  return (
    <>
      <p className="shout">Find the tiny “I agree”</p>
      <div className={`scroll ${end ?? ''}`} tabIndex={0}>
        {page.clauses.map((text, i) => (
          <Fragment key={text}>
            <p>{i + 1}. {text}</p>
            {i === page.fakeAt && <button className="decoy" onClick={onWrong}>{page.fake}</button>}
            {i === page.agreeAt && <div className={page.right ? 'agree right' : 'agree'}><button onClick={onDone}>I agree</button></div>}
          </Fragment>
        ))}
      </div>
    </>
  );
}
