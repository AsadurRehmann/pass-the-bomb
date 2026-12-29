import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Host } from './Host.tsx';
import { Phone, type Pending } from './Phone.tsx';
import './poster.css';
import './game.css';

// #host is the projector. #KTMW is a phone joining room KTMW. Using the hash
// means CloudFront needs no special routing.
const readHash = () => location.hash.slice(1);

function App() {
  const [hash, setHash] = useState(readHash);
  const [pending, setPending] = useState<Pending | null>(null);
  useEffect(() => {
    const update = () => setHash(readHash());
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  const onJoin = useCallback((next: Pending | null) => { setPending(next); if (next) location.hash = next.room; }, []);
  if (hash === 'host') return <Host />;
  const room = hash.toUpperCase();
  return <Phone key={room} room={room} pending={pending} onJoin={onJoin} />;
}

createRoot(document.getElementById('root')!).render(<App />);
