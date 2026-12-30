import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, HowHosting } from './Home.tsx';
import { Host } from './Host.tsx';
import { HostAndPlay, Phone, type Pending } from './Phone.tsx';
import { route } from './route.ts';
import './poster.css';
import './game.css';

function App() {
  const [hash, setHash] = useState(location.hash);
  const [pending, setPending] = useState<Pending | null>(null);
  const [name, setName] = useState(''); // kept, so a wrong code does not cost them their nickname
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  const onJoin = useCallback((next: Pending | null) => { setPending(next); if (next) { setName(next.name); location.hash = next.room; } }, []);
  const to = route(hash);
  if (to.screen === 'home') return <Home />;
  if (to.screen === 'new') return <HowHosting />;
  if (to.screen === 'play') return <HostAndPlay />;
  if (to.screen === 'host') return <Host />;
  return <Phone key={to.room} room={to.room} name={name} pending={pending} onJoin={onJoin} />;
}

createRoot(document.getElementById('root')!).render(<App />);
