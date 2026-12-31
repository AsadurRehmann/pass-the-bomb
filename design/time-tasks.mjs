// How long each task takes three kinds of thumb, and whether the windows fit.
// These are pretend people. Usage: node time-tasks.mjs [runs] [fly,balloon]
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { KINDS, PEOPLE, finish, open } from './thumb.mjs';
import { MIN_WINDOW_MS, WINDOW_MS } from '../shared/constants.ts';

const root = fileURLToPath(new URL('../web', import.meta.url)), runs = Number(process.argv[2] ?? 5);
const vite = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port: 5320, host: '127.0.0.1' }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch(), CHOOSE = { quick: 700, ordinary: 1200, slow: 1800 };
const WHO = [['quick', 0], ['ordinary', 0], ['ordinary', 1], ['slow', 0]];
const at = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))];
const rows = {};
const only = process.argv[3]?.split(',') ?? KINDS;
const jobs = only.flatMap(kind => WHO.flatMap(who => Array.from({ length: runs }, () => [kind, who])));
await Promise.all(Array.from({ length: 14 }, async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.on('pageerror', e => console.log('ERROR', e.message));
  for (let job; (job = jobs.shift());) {
    const [kind, [who, mistakes]] = job, key = `${who}${mistakes}`;
    await open(page, `http://127.0.0.1:${vite.httpServer.address().port}`, kind);
    const r = await finish(page, kind, PEOPLE[who], mistakes).catch(e => { console.log(kind, who, e.message.split('\n')[0]); });
    if (r) ((rows[kind] ??= {})[key] ??= []).push(r);
    await page.goto('about:blank');
  }
}));
console.log('task      doing it, middle and slowest of ten | with choosing, against the window');
for (const kind of only) {
  const t = Object.fromEntries(WHO.map(([who, m]) => [`${who}${m}`, (rows[kind]?.[`${who}${m}`] ?? []).map(r => r.seconds)]));
  const all = key => `${at(t[key], 0.5)?.toFixed(1)}-${at(t[key], 0.9)?.toFixed(1)}`, plus = (key, who) => (at(t[key], 0.9) + CHOOSE[who] / 1000).toFixed(1);
  console.log(kind.padEnd(9), `quick ${all('quick0')} | ordinary ${all('ordinary0')} | ordinary, one slip ${all('ordinary1')} | slow ${all('slow0')} || slow ${plus('slow0', 'slow')}, one slip ${plus('ordinary1', 'ordinary')} of ${WINDOW_MS[kind] / 1000} || quick ${plus('quick0', 'quick')}, ordinary ${plus('ordinary0', 'ordinary')} of ${MIN_WINDOW_MS[kind] / 1000}`);
}
await browser.close(); await vite.close(); process.exit();
