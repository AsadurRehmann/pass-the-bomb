// Plays one whole game with bots and reports how it went.
// Usage: npm run simulate -- wss://xxxx.cloudfront.net/ws [players]
import WebSocket from 'ws';
import { follow } from '../shared/changes.ts';
import type { ServerMessage, Snapshot } from '../shared/messages.ts';
import { addBots } from './bots.ts';

const [url = 'ws://127.0.0.1:8787/ws', players = '40'] = process.argv.slice(2);
const count = Number(players);
const began = performance.now();
const secs = (from: number) => `${((performance.now() - from) / 1000).toFixed(1)}s`;
const problems: string[] = [];
const LONGEST_S = 65;
const spread: number[] = []; // ms between the first and last screen seeing a change
const seen = new Map<number, { first: number; last: number }>();
const rounds: number[] = [];
let state: Snapshot | undefined, started = false, roundBegan = 0, passes = 0, forced = 0, stuck = 0, lastChange = performance.now();

function note(s: Snapshot) {
  const now = performance.now(), at = seen.get(s.version);
  if (at) at.last = now; else seen.set(s.version, { first: now, last: now });
}

const host = new WebSocket(url), game = follow();
const send = (m: object) => host.send(JSON.stringify(m));
host.on('open', () => send({ type: 'host' }));
setInterval(() => { if (host.readyState === WebSocket.OPEN) send({ type: 'ping', roomId: state?.roomId }); }, 2000); // like the projector
host.on('error', e => finish(`Host connection failed: ${e.message}`));
host.on('close', () => finish('Host was disconnected'));
host.on('message', data => {
  const got = JSON.parse(String(data)) as ServerMessage;
  if (!got.type) return void problems.push(`Gateway error: ${String(data).slice(0, 120)}`);
  if (got.type === 'hosting') { console.log(`Room ${got.roomId} open after ${secs(began)}`); addBots({ url, roomId: got.roomId, count, onState: note }); }
  if (got.type !== 'state' && got.type !== 'change') return;
  const m = game.take(got);
  if (game.behind()) setTimeout(() => { if (game.behind()) send({ type: 'sync', roomId: state?.roomId }); }, 500);
  if (!m) return;
  note(m);
  const before = state;
  state = m;
  lastChange = performance.now();
  if (!started && m.players.length === count) { started = true; console.log(`All ${count} in after ${secs(began)}`); send({ type: 'start' }); }
  if (m.phase === 'live' && m.roundId !== before?.roundId) roundBegan = performance.now();
  if (m.phase === 'live' && m.passSeq !== before?.passSeq) { if (m.move === 'pass') passes++; if (m.move === 'forced') forced++; }
  if (m.phase === 'exploded' && before?.phase === 'live') {
    rounds.push((performance.now() - roundBegan) / 1000);
    // The longest fuse, then five overtime throws and the stuck bomb. A late
    // timer does not show here, but the server's log has it: "A timer was lost".
    const secs = rounds.at(-1)!;
    if (before.stuck) stuck++;
    if (secs > LONGEST_S) problems.push(`Round ${rounds.length} ran ${secs.toFixed(1)}s`);
    console.log(`Round ${rounds.length}: ${secs.toFixed(1)}s${before.stuck ? ' (stuck)' : secs > 20.6 ? ' (overtime)' : ''}`);
    if (m.goneIds.length) problems.push(`${m.goneIds.length} bot(s) lost connection in round ${rounds.length}`);
  }
  if (m.phase === 'over') finish();
});
const watch = setInterval(() => { if (state?.phase === 'live' && performance.now() - roundBegan > (LONGEST_S + 10) * 1000) return finish('A round never exploded'); if (performance.now() - lastChange > 30_000) finish(`Stuck in "${state?.phase}" for 30 seconds with ${state?.players.length ?? 0} players`); }, 1000);

function finish(problem?: string) {
  clearInterval(watch);
  if (problem) problems.push(problem);
  for (const { first, last } of seen.values()) spread.push(last - first);
  spread.sort((a, b) => a - b);
  const at = (p: number) => Math.round(spread[Math.floor((spread.length - 1) * p)] ?? 0);
  console.log(`Rounds ${rounds.length}, passes ${passes}, moved by the server ${forced}, total ${secs(began)}`);
  if (rounds.length) console.log(`Round length ${Math.min(...rounds).toFixed(1)}s to ${Math.max(...rounds).toFixed(1)}s (the fuse is 10 to 20s, then overtime), bomb stuck in ${stuck}`);
  console.log(`First to last screen: usually ${at(0.5)} ms, slow ones ${at(0.95)} ms, worst ${at(1)} ms`);
  const winner = state?.players.find(p => p.id === state?.winnerId)?.name;
  if (!winner) problems.push('No winner');
  const deaths = state?.deaths ?? [], lines = deaths.map(d => d.line).filter(line => line !== null);
  const causes = [...new Set(deaths.map(d => d.cause))].map(cause => `${cause} ${deaths.filter(d => d.cause === cause).length}`);
  console.log(`Certificates ${deaths.length}: ${causes.join(', ')}`);
  if (deaths.length !== state?.players.filter(p => !p.alive).length) problems.push('Someone is out without a certificate');
  if (new Set(lines).size !== lines.length) problems.push('A line was used twice');
  console.log(problems.length ? `PROBLEMS:\n- ${problems.join('\n- ')}` : `OK. Winner: ${winner}`);
  process.exit(problems.length ? 1 : 0);
}
