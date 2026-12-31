import { useEffect, useState, type SyntheticEvent } from 'react';
import { noises } from '../sound.ts';
import { dice, shuffle, type TaskProps } from './tools.ts';

const OFFERS = [
  ['You have won a boat', 'Claim boat'],
  ['Free Wi-Fi nearby', 'Connect'],
  ['Skip this task?', 'Skip'],
  ['Your lunch is ready', 'Eat it'],
  ['The bomb needs an update', 'Update'],
  ['Defuse the bomb?', 'Defuse'],
  ['Someone likes your boots', 'Who?'],
] as const;
const EVERY_MS = 1000;

// Three offers turn up, and give up one by one. The only right move is none.
export function Popups({ seed, tries, end, onDone, onWrong }: TaskProps) {
  const [offers] = useState(() => {
    const random = dice(seed);
    return shuffle(OFFERS, random).slice(0, tries ? 2 : 3).map(offer => ({ offer, x: random() }));
  });
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (end) return;
    if (step === offers.length) return onDone();
    const timer = setTimeout(() => { noises.stamp(); setStep(step + 1); }, EVERY_MS + (step === 0 ? 250 : 0));
    return () => clearTimeout(timer);
  }, [step, end]);

  const touch = (e: SyntheticEvent) => { e.preventDefault(); onWrong(); };
  return (
    <div className="bait" onPointerDown={touch}>
      <p className="shout">Don't touch</p>
      <div className="offers">
        {offers.map(({ offer: [title, button], x }, i) => i <= step && (
          <div key={title} className={i < step ? 'offer ignored' : 'offer'} style={{ '--x': `${x * 40}px`, '--tilt': `${x * 4 - 2}deg` } as React.CSSProperties}>
            <span>{title}</span><button onClick={touch}>{button}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
