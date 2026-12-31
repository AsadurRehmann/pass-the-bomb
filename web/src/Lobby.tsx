import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { INK } from './art.ts';
import { copyText } from './copy.ts';
import type { Seen } from './net.ts';
import { Bomb, letters } from './parts.tsx';
import { joinLink } from './route.ts';

// Phones cannot open "localhost", so point them at this computer instead.
const phoneOrigin = () => (['localhost', '127.0.0.1'].includes(location.hostname) && __LAN_ADDRESS__ ? `${location.protocol}//${__LAN_ADDRESS__}:${location.port}` : location.origin);

// The same lobby for a projector and for a host who plays. me is that player.
export function Lobby({ state, me, starting, onStart }: { state: Seen; me?: string; starting: boolean; onStart: () => void }) {
  const link = joinLink(phoneOrigin(), state.roomId);
  const qr = useMemo(() => {
    const { modules } = QRCode.create(link, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { d, box: `-3 -3 ${modules.size + 6} ${modules.size + 6}` };
  }, [link]);
  const here = state.players.filter(p => p.connected).length;
  return (
    <main className={me ? 'lobby playing' : 'lobby'}>
      <div className="slab-edge" /><div className="slab" />
      <h1 className="shout cut">{me ? <><span>Bring</span> <span>victims</span></> : <><span>Somebody</span><span>has to</span><span>hold it</span></>}</h1>
      <Bomb mood={0} pose="point" className="hero" />
      <div className="join">
        <svg className="qr" viewBox={qr.box} shapeRendering="crispEdges" role="img" aria-label="QR code to join"><path d={qr.d} fill={INK} /></svg>
        <div className="how">
          <p>Scan to clock in,<br />or use this code</p>
          <b className="shout code">{state.roomId}</b>
          <Copy code={state.roomId} link={link} />
          <p className="address">{link.replace(/^https?:\/\//, '').split('.').map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}<span>{i > 0 && '.'}{part}</span></Fragment>)}</p>
        </div>
      </div>
      <section className="shift">
        <h2 className="shout">{here ? `${here} on shift` : 'Nobody yet'}</h2>
        <ol>{state.players.map(p => <li key={p.id} className={p.connected ? '' : 'away'} style={{ '--letters': letters(p.name) + (p.id === me ? 5 : 0) } as React.CSSProperties}>{p.name}{p.id === me && ' (you)'}</li>)}</ol>
        {import.meta.env.DEV && <button className="bots" onClick={() => void fetch(`/dev/bots?room=${state.roomId}&count=5`, { method: 'POST' })}>Add 5 bots (testing only)</button>}
        <button className="press" disabled={here < 2 || starting} onClick={onStart}>{here < 2 ? 'Needs two' : starting ? 'Lighting…' : 'Light the fuse'}</button>
      </section>
    </main>
  );
}

// Two buttons that copy. If the browser refuses, show the text already selected,
// so it can still be copied by hand.
function Copy({ code, link }: { code: string; link: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [byHand, setByHand] = useState<string | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (text: string) => {
    const ok = await copyText(text);
    clearTimeout(timer.current);
    setCopied(ok ? text : null);
    setByHand(ok ? null : text);
    if (ok) timer.current = window.setTimeout(() => setCopied(null), 2000);
  };
  const button = (label: string, text: string) => (
    <button className={`press ${copied === text ? 'copied' : ''}`} onClick={() => void copy(text)}><span className="face">{label}</span>{copied === text && <span className="done">Copied!</span>}</button>
  );
  return (
    <>
      <div className="copy">{button('Copy code', code)}{button('Copy link', link)}</div>
      <span className="unseen" role="status">{copied && 'Copied'}</span>
      {byHand && (
        <div className="by-hand" role="dialog" aria-label="Copy by hand">
          <p>Your browser blocked copying. Copy it from here instead.</p>
          <input readOnly value={byHand} aria-label="Text to copy" ref={box => box?.select()} onFocus={e => e.target.select()} />
          <button className="press" onClick={() => setByHand(null)}>Close</button>
        </div>
      )}
    </>
  );
}
