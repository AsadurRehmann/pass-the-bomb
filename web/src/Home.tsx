import { Bomb } from './parts.tsx';
import { forgetHostRoom } from './net.ts';

const go = (hash: string) => () => { location.hash = hash; };

// The front door: one link for everyone.
export const Home = () => (
  <FrontDoor lines={['Pass', 'the bomb']} options={[
    ['Host a game', 'Create a room and invite friends', go('new')],
    ['Join a game', 'Got a room code? Jump in', go('join')],
  ]} aside={<button className="quiet" onClick={go('practice')}>Practise the tasks</button>} />
);

// Choosing a big screen always means a new room. Refreshing one does not come
// through here, so it keeps its room.
export const HowHosting = () => (
  <FrontDoor asking lines={['How are', 'you hosting?']} options={[
    ["I'm playing too", 'You get a seat and the start button', go('play')],
    ['Big screen only', 'Shows the game to the room, no seat', () => { forgetHostRoom(); location.hash = 'host'; }],
  ]} />
);

type Option = [label: string, hint: string, onClick: () => void];

function FrontDoor({ lines, options, asking = false, aside }: { lines: string[]; options: Option[]; asking?: boolean; aside?: React.ReactNode }) {
  return (
    <main className={asking ? 'home asking' : 'home'}>
      <div className="slab-edge" /><div className="slab" />
      <h1 className="shout cut">{lines.map(line => <span key={line}>{line}</span>)}</h1>
      <Bomb mood={0} pose="stand" className="hero" />
      <nav>{options.map(([label, hint, onClick]) => <button key={label} className="press" onClick={onClick}>{label}<small>{hint}</small></button>)}{aside}</nav>
    </main>
  );
}
