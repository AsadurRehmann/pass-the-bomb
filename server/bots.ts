// Pretend players. They are ordinary WebSocket clients, so they go through
// exactly the same rules as a phone.
// Usage: npm run bots -- ROOM [count]
import WebSocket from 'ws';
import { RESEND_MS } from '../shared/constants.ts';
import { follow } from '../shared/changes.ts';
import type { ClientMessage, ServerMessage, Snapshot } from '../shared/messages.ts';

const NAMES = ['Rusty', 'Sprocket', 'Big Dave', 'Mavis', 'Bolts', 'Nigel', 'Clanky', 'Doris', 'Gasket', 'Not Steve', 'Widget', 'Olga', 'Crumpet', 'Fergus', 'Spanner', 'Captain Tea', 'Pickles', 'Brenda', 'Wobbles', 'Kev', 'Sir Reginald', 'Tuna', 'Marge', 'Bricks', 'Gloria', 'Dusty', 'Piston', 'Agnes', 'Noodle', 'Trevor', 'Biscuit', 'Hilda', 'Cogsworth', 'Mo', 'Tinny', 'Beryl', 'Lunchbox', 'Ravi', 'Grit', 'Wendy'];

type Options = { url: string; roomId: string; count: number; thinkMs?: [number, number]; onState?: (s: Snapshot) => void };

export function addBots(options: Options) {
  const names = NAMES.slice().sort(() => Math.random() - 0.5);
  return Array.from({ length: options.count }, () => addBot(options, names));
}

function addBot({ url, roomId, thinkMs = [2500, 6000], onState }: Options, names: string[]) {
  const socket = new WebSocket(url);
  // Ask again if nothing comes back, like the web app does.
  let resend: NodeJS.Timeout | undefined;
  const send = (m: ClientMessage) => {
    const say = () => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m)); };
    say();
    clearInterval(resend);
    resend = setInterval(say, RESEND_MS);
  };
  // The same keepalive as the web app, which also catches lost timers.
  const beat = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send('{"type":"ping"}'); }, 20_000);
  const game = follow();
  socket.on('close', () => { clearInterval(resend); clearInterval(beat); });
  let me = '', busyWith = -1, latest: Snapshot | undefined;
  const tryName = () => { const name = names.pop(); if (name) send({ type: 'join', roomId, name }); else socket.close(); };

  socket.on('open', tryName);
  socket.on('error', e => console.error('Bot could not connect:', e.message));
  socket.on('message', data => {
    const got = JSON.parse(String(data)) as ServerMessage;
    if (!got.type) return; // an error from the gateway, not from our server
    if (got.type !== 'pong') clearInterval(resend);
    if (got.type === 'error' && got.code === 'not-here') return;
    if (got.type === 'error') return got.code === 'name-taken' ? tryName() : socket.close();
    if (got.type === 'joined') me = got.playerId;
    if (got.type !== 'state' && got.type !== 'change' && got.type !== 'refused') return;
    if (got.type === 'refused' && got.passSeq === busyWith) busyWith = -1; // pick someone else
    const m = game.take(got.type === 'refused' ? got.state : got);
    if (game.behind()) setTimeout(() => { if (game.behind() && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'sync', roomId } satisfies ClientMessage)); }, 500);
    if (!m) return;
    latest = m;
    onState?.(m);
    if (m.phase === 'over') return void setTimeout(() => socket.close(), 1000);
    if (m.phase !== 'live' || m.holderId !== me || m.passSeq === busyWith) return;
    busyWith = m.passSeq;
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'shown', roomId, roundId: m.roundId!, passSeq: m.passSeq } satisfies ClientMessage));
    if (m.stuck) return;
    setTimeout(() => {
      const targets = latest!.players.filter(p => p.alive && p.connected && p.id !== me);
      const target = targets[Math.floor(Math.random() * targets.length)];
      if (target) socket.send(JSON.stringify({ type: 'solved', roomId, roundId: m.roundId!, passSeq: m.passSeq } satisfies ClientMessage));
      if (target) send({ type: 'pass', roomId, roundId: m.roundId!, passSeq: m.passSeq, targetId: target.id });
    }, thinkMs[0] + Math.random() * (thinkMs[1] - thinkMs[0]));
  });
  return socket;
}

if (import.meta.main) {
  const [roomId, count = '5'] = process.argv.slice(2);
  if (!roomId) {
    console.log('Usage: npm run bots -- ROOM [count]');
    process.exit(1);
  }
  addBots({ url: process.env.WS_URL ?? 'ws://127.0.0.1:8787/ws', roomId: roomId.toUpperCase(), count: Number(count) });
}
