import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, HowHosting } from './Home.tsx';
import { later } from './later.ts';
import { HostAndPlay, Phone, type Pending } from './Phone.tsx';
import { route } from './route.ts';
import './poster.css';
import './game.css';

// Phones never need the projector's code. A projector asks for it at once.
const getHost = later(() => import('./Host.tsx').then(m => ({ default: m.Host })));
const Host = lazy(getHost);

const Practice = lazy(later(() => import('./Practice.tsx').then(m => ({ default: m.Practice }))));
const Opening = <main className="notice"><h1 className="shout">Opening the factory</h1></main>;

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
  if (to.screen === 'new') void getHost().catch(() => {}); // likely next
  if (to.screen === 'new') return <HowHosting />;
  if (to.screen === 'play') return <HostAndPlay />;
  if (to.screen === 'host') return <Suspense fallback={Opening}><Host /></Suspense>;
  if (to.screen === 'practice') return <Suspense fallback={Opening}><Practice /></Suspense>;
  return <Phone key={to.room} room={to.room} name={name} pending={pending} onJoin={onJoin} />;
}

createRoot(document.getElementById('root')!).render(<App />);
