// The connection to the game. It sends what the player wants and keeps the
// newest snapshot from the server. It never works out game state by itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { RESEND_MS } from '../../shared/constants.ts';
import type { ClientMessage, ErrorCode, ServerMessage, Snapshot } from '../../shared/messages.ts';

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

export function useGame(role: 'host' | 'player', roomId = '', pingEveryMs = 20_000) {
  const [state, setState] = useState<Seen | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [online, setOnline] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const socket = useRef<WebSocket | null>(null);

  const resend = useRef(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const ping = useRef(() => {});

  // Ask again if nothing comes back, because a busy gateway drops messages.
  // Every request is safe to repeat: the server ignores one it already did.
  const send = useCallback((message: ClientMessage) => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    const text = JSON.stringify(message);
    ws.send(text);
    if (message.type === 'ping' || message.type === 'shown' || message.type === 'solved') return true; // no answer comes, and none is needed
    clearInterval(resend.current);
    let left = 4;
    resend.current = window.setInterval(() => {
      if (left-- === 0 || ws.readyState !== WebSocket.OPEN) return clearInterval(resend.current);
      ws.send(text);
    }, RESEND_MS);
    return true;
  }, []);

  useEffect(() => {
    let stopped = false, tries = 0, retry = 0, deadline = 0, askedAt = 0;

    function open() {
      const ws = new WebSocket(WS_URL);
      socket.current = ws;
      ws.onopen = () => {
        tries = 0;
        setOnline(true);
        if (role === 'host') return void send({ type: 'host', ...loadHost() });
        const seat = load<Seat>(seatKey(roomId));
        if (seat) send({ type: 'rejoin', roomId, ...seat });
      };
      ws.onmessage = event => {
        clearTimeout(deadline);
        const m = JSON.parse(event.data as string) as ServerMessage;
        if (m.type === 'pong') setPingMs(Math.round(performance.now() - askedAt));
        if (m.type && m.type !== 'pong') clearInterval(resend.current);
        if (m.type === 'state') setState(old => (old && old.roomId === m.roomId && old.version > m.version ? old : { ...m, receivedAt: performance.now() }));
        if (m.type === 'hosting') saveHost({ roomId: m.roomId, secret: m.secret });
        if (m.type === 'joined') {
          save(seatKey(m.roomId), { playerId: m.playerId, secret: m.secret });
          setMe(m.playerId);
          setError(null);
        }
        if (m.type === 'replaced') { stopped = true; setReplaced(true); }
        if (m.type === 'error') {
          const lostSeat = m.code === 'no-room' || m.code === 'bad-seat';
          if (role === 'host' && lostSeat) { forgetHostRoom(); setState(null); return void send({ type: 'host' }); }
          if (role === 'player' && lostSeat) { forget(seatKey(roomId)); setMe(null); setState(null); }
          setError(m.code);
        }
      };
      ws.onclose = () => {
        if (socket.current !== ws) return;
        clearTimeout(deadline);
        setOnline(false);
        // Wait longer each time, with some randomness so 40 phones do not
        // all come back in the same instant.
        if (!stopped) retry = window.setTimeout(open, Math.min(300 * 2 ** tries++, 4000) * (0.5 + Math.random()));
      };
    }

    // Notice a dead connection, and stop API Gateway closing a quiet one.
    ping.current = () => {
      if (!send({ type: 'ping' })) return;
      askedAt = performance.now();
      clearTimeout(deadline);
      deadline = window.setTimeout(() => { const ws = socket.current; ws?.close(); ws?.onclose?.(new CloseEvent('close')); }, 5000);
    };
    const onVisible = () => { if (!document.hidden) ping.current(); };

    open();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(resend.current);
      clearTimeout(retry);
      clearTimeout(deadline);
      document.removeEventListener('visibilitychange', onVisible);
      const ws = socket.current;
      socket.current = null;
      ws?.close();
    };
  }, [role, roomId, send]);

  useEffect(() => {
    const beat = setInterval(() => ping.current(), pingEveryMs);
    if (pingEveryMs < 20_000) ping.current();
    return () => clearInterval(beat);
  }, [pingEveryMs]);

  return { state, me, error, pingMs, online, replaced, send, clearError: () => setError(null) };
}
