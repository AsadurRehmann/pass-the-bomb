import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { SETTINGS, type Settings } from './game.ts';
import { createService } from './service.ts';
import { memoryStore } from './memory-store.ts';
import { addBots } from './bots.ts';

// The local stand-in for API Gateway, Lambda, DynamoDB and SQS. Rooms live in
// memory, so they are gone when it stops.
export async function startWsServer({ port = 0, settings = SETTINGS }: { port?: number; settings?: Settings } = {}) {
  const sockets = new Map<string, WebSocket>();
  const timers = new Set<NodeJS.Timeout>();
  const report = (e: unknown) => console.error(e);

  const service = createService({
    store: memoryStore(),
    settings,
    now: Date.now,
    random: Math.random,
    newId: randomUUID, lobbyPauseMs: 50,
    async schedule(timer) {
      const t = setTimeout(() => { timers.delete(t); service.onTimer(timer).catch(report); }, timer.delayMs);
      timers.add(t);
    },
    async send(connId, message) {
      const socket = sockets.get(connId);
      if (socket?.readyState !== 1) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    async close(connId) { sockets.get(connId)?.close(); },
  });

  const http = createServer((req, res) => {
    // Only for testing alone: the lobby's "Add bots" button calls this.
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/dev/bots') {
      const count = Math.min(39, Number(url.searchParams.get('count')) || 5);
      addBots({ url: address(), roomId: url.searchParams.get('room') ?? '', count });
      return void res.writeHead(204).end();
    }
    res.writeHead(404).end();
  });
  const address = () => `ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws`;

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });
  wss.on('connection', socket => {
    const connId = randomUUID();
    sockets.set(connId, socket);
    socket.on('message', data => service.onMessage(connId, String(data)).catch(report));
    socket.on('error', report);
    socket.on('close', () => { sockets.delete(connId); service.onDisconnect(connId).catch(report); });
  });

  // Local only. Phones reach it through Vite, which passes /ws along.
  await new Promise<void>((resolve, reject) => { http.once('error', reject).listen(port, '127.0.0.1', resolve); });
  return {
    url: address(),
    async stop() {
      timers.forEach(clearTimeout);
      for (const s of wss.clients) s.terminate();
      wss.close();
      http.close();
    },
  };
}
