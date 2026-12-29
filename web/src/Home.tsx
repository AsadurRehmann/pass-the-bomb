import { Bomb } from './parts.tsx';
import { forgetHostRoom } from './net.ts';

// The front door: one link for the projector and the phones.
export function Home() {
  // Asking to host always means a new room. Refreshing the projector does not
  // come through here, so it keeps its room.
  const host = () => { forgetHostRoom(); location.hash = 'host'; };
  return (
    <main className="home">
      <div className="slab-edge" /><div className="slab" />
      <h1 className="shout cut"><span>Pass</span><span>the bomb</span></h1>
      <Bomb mood={0} pose="stand" className="hero" />
      <nav>
        <button className="press" onClick={host}>Host a game<small>On the big screen</small></button>
        <button className="press join-game" onClick={() => { location.hash = 'join'; }}>Join a game<small>On your phone</small></button>
      </nav>
    </main>
  );
}
