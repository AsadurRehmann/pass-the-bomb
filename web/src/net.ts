// The game as the screens see it. link.ts keeps the connection, and this keeps
// the seat, and hands over the newest snapshot. It never works out game state.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ErrorCode, Snapshot } from '../../shared/messages.ts';
import { openLink, type Act, type Aside } from './link.ts';

export type Seen = Snapshot & { receivedAt: number };
type Seat = { playerId: string; secret: string };
type HostKey = { roomId: string; secret: string };

const WS_URL = import.meta.env.VITE_WS_URL ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const HOST_KEY = 'bomb-host';
const seatKey = (roomId: string) => `bomb-seat-${roomId}`;
const load = <T,>(key: string, from: () => Storage = () => localStorage): T | null => { try { return JSON.parse(from().getItem(key) ?? 'null') as T | null; } catch { return null; } };
const save = (key: string, value: unknown, to: () => Storage = () => localStorage) => { try { to().setItem(key, JSON.stringify(value)); } catch { /* private mode: play on, just no reconnect */ } };
const forget = (key: string, from: () => Storage = () => localStorage) => { try { from().removeItem(key); } catch { /* same */ } };

// The secret that proves this browser created the room. Each tab keeps its own,
// so hosting a second room elsewhere cannot swap the room under a refresh. The
// shared copy brings the room back if the tab was closed.
const tab = () => sessionStorage;
const loadHost = () => load<HostKey>(HOST_KEY, tab) ?? load<HostKey>(HOST_KEY);
const saveHost = (key: HostKey) => { save(HOST_KEY, key, tab); save(HOST_KEY, key); };
export const forgetHostRoom = () => { forget(HOST_KEY, tab); forget(HOST_KEY); };

// Random, so that a join asked for twice still means one seat. Not randomUUID,
// which browsers only have on https.
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

const keys = new Map<string, string>(); // one for each room, so pressing twice is still one seat
const keyFor = (room: string) => { if (!keys.has(room)) keys.set(room, newKey()); return keys.get(room)!; };

export type Refused = { roundId: string; passSeq: number };

export function useGame(role: 'host' | 'player', roomId = '', pingEveryMs = 20_000, withRoom = false) {
  const [state, setState] = useState<Seen | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [online, setOnline] = useState(false);
  const [weak, setWeak] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [busy, setBusy] = useState<Act | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const link = useRef<ReturnType<typeof openLink> | null>(null);

  useEffect(() => {
    const mine = openLink(WS_URL, {
      hello() {
        if (role === 'host') return { type: 'host', ...loadHost() };
        const seat = load<Seat>(seatKey(roomId));
        return seat && { type: 'rejoin', roomId, ...seat };
      },
      state: next => setState({ ...next, receivedAt: performance.now() }),
      online: setOnline, weak: setWeak, pingMs: setPingMs, busy: setBusy,
      message(m) {
        if (m.type === 'hosting') saveHost({ roomId: m.roomId, secret: m.secret });
        if (m.type === 'joined') {
          save(seatKey(m.roomId), { playerId: m.playerId, secret: m.secret });
          setMe(m.playerId);
          setError(null);
        }
        if (m.type === 'refused') setRefused({ roundId: m.roundId, passSeq: m.passSeq });
        if (m.type === 'replaced') setReplaced(true);
        if (m.type === 'error') {
          const lostSeat = m.code === 'no-room' || m.code === 'bad-seat';
          if (lostSeat) { mine.forget(); setState(null); }
          if (role === 'host' && lostSeat) { forgetHostRoom(); return mine.greet({ type: 'host' }); }
          if (role === 'player' && lostSeat) { forget(seatKey(roomId)); setMe(null); }
          setError(m.code);
        }
      },
    });
    link.current = mine;
    return () => { link.current = null; mine.close(); };
  }, [role, roomId]);

  useEffect(() => {
    const beat = setInterval(() => link.current?.ping(withRoom), pingEveryMs);
    if (pingEveryMs < 20_000) link.current?.ping(withRoom);
    return () => clearInterval(beat);
  }, [pingEveryMs, withRoom]);

  const ask = useCallback((act: Act) => { setRefused(null); setError(null); link.current?.ask(act.type === 'join' ? { ...act, key: keyFor(act.roomId) } : act); }, []);
  const mention = useCallback((aside: Aside) => link.current?.mention(aside), []);
  return { state, me, error, pingMs, online, weak, busy, refused, replaced, ask, mention };
}
