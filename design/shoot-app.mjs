// Screenshots every screen of the real app with a pretend server, and reports
// errors, sideways overflow and text that spills out.
// Usage: npm run shoot:app [name filter]
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../web', import.meta.url));
const dir = fileURLToPath(new URL('./shots/app/', import.meta.url));
mkdirSync(dir, { recursive: true });
const NAMES = 'Bartholomew Mo WWWWWWWWWWWW Priya Christopher Zed Aaliyah Tom Maximiliano Ines Oluwaseun Kai Montgomerie Bea Alexandrina Raj Konstantinos Yu Persephone Al Guinevere Sam Wilhelmina Jo Evangeline Max Theodora Eli Balthazar Nia Cassiopeia Lee Fitzwilliam Uma Marguerite Dev Thaddeus Ana Ignatius Viv'.split(' ').map(n => n.slice(0, 12));
const death = (id, over = {}) => ({ playerId: id, cause: 'terms', task: 'terms', heldMs: 9400, fromId: 'p2', move: 'pass', line: 'Extra seconds were supplied. They want them back.', ...over });
const people = (n, out = []) => NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name, alive: !out.includes(i), connected: i !== 9 }));
const snap = (phase, players, over = {}) => ({ type: 'state', version: 1, roomId: 'KTMW', phase, players, roundId: 'r', passSeq: 4, passes: 131, holderId: null, move: 'pass', fromId: null, task: null, stuck: false, elapsedMs: 0, victimId: null, goneIds: [], deaths: over.victimId || phase === 'live' ? [death(over.victimId ?? 'p3')] : [], winnerId: null, stopped: null, bigScreen: true, hostId: null, ...over });
// The same moments when a player hosts and there is no big screen. p0 hosts.
const party = state => ({ ...state, bigScreen: false, hostId: 'p0' });
const some = [3, 7, 11, 12, 20, 21, 30, 33];
const live = (n, holder, from, over = {}) => snap('live', people(n, n > 20 ? some : []), { holderId: `p${holder}`, fromId: from === null ? null : `p${from}`, task: { kind: 'runaway', seed: 7 }, elapsedMs: 5000, ...over });
const task = kind => ({ task: { kind, seed: 42 } });

// at: freeze the animations this many ms in. Otherwise wait for them to end.
const scenes = {
  'home': {},
  'home-new': { hash: 'new' },
  'party-nickname': { hash: 'play' },
  'party-lobby': { me: 0, state: party(snap('lobby', people(40))) },
  'party-lobby-first': { me: 0, state: party(snap('lobby', people(1))) },
  'party-guest': { me: 2, state: party(snap('lobby', people(12))) },
  'party-start': { me: 1, state: party(live(12, 0, null, { move: 'start' })) },
  'party-throw': { me: 1, state: party(live(12, 8, 2)) },
  'party-throw-mid': { me: 1, state: party(live(12, 8, 2)), at: 200 },
  'party-my-throw': { me: 0, state: party(live(12, 3, 0)) },
  'party-slow': { me: 1, state: party(live(12, 0, 2, { move: 'forced', elapsedMs: 9000 })) },
  'party-got-it': { me: 0, state: party(live(12, 0, 2, task('stroop'))) },
  'party-host-out': { me: 0, state: party(snap('live', people(12, [0, 4]), { holderId: 'p3', fromId: 'p2', task: { kind: 'terms', seed: 1 }, elapsedMs: 5000 })) },
  'party-boom': { me: 1, state: party(snap('exploded', people(12, [2]), { victimId: 'p2', goneIds: ['p9'] })) },
  'party-host-wins': { me: 0, state: party(snap('over', people(12, some), { winnerId: 'p0' })) },
  'party-host-loses': { me: 0, state: party(snap('over', people(12, some), { winnerId: 'p2' })) },
  'party-guest-loses': { me: 1, state: party(snap('over', people(12, some), { winnerId: 'p2' })) },
  'host-lobby-copied': { state: snap('lobby', people(12)), click: 'Copy link', wait: 300 },
  'host-lobby-blocked': { state: snap('lobby', people(12)), click: 'Copy link', blocked: true, wait: 300 },
  'phone-join-typed': { me: null, hash: 'join' },
  'phone-wrong-code': { me: null, refuse: 'no-room' },
  'phone-full': { me: null, refuse: 'full' },
  'phone-started': { me: null, refuse: 'started' },
  'host-lobby': { state: snap('lobby', people(40)) },
  'host-lobby-stats': { state: snap('lobby', people(12)), stats: true },
  'host-start': { state: live(40, 0, null, { move: 'start', elapsedMs: 0 }) },
  'host-flight': { state: live(40, 14, 0), at: 330 },
  'host-floor': { state: live(40, 0, 14, { elapsedMs: 9000 }), stats: false },
  'host-floor-stats': { state: live(40, 24, 14, { elapsedMs: 9000 }), stats: true },
  'host-flight-near': { state: live(12, 3, 2), at: 420 },
  'host-two': { state: live(2, 0, 1, { move: 'forced' }) },
  'host-boom': { state: snap('exploded', people(40, some), { victimId: 'p0', goneIds: ['p9'] }), at: 190 },
  'host-boom-late': { state: snap('exploded', people(40, some), { victimId: 'p0' }), at: 420 },
  'host-stamping': { state: snap('exploded', people(40, some), { victimId: 'p0' }), at: 790 },
  'host-out': { state: snap('exploded', people(40, some), { victimId: 'p0', goneIds: ['p9'] }) },
  'host-out-wide': { state: snap('exploded', people(40, some), { victimId: 'p2' }) },
  'host-out-still': { state: snap('exploded', people(40, some), { victimId: 'p0' }), still: true },
  'host-winner': { state: snap('over', people(40, some), { winnerId: 'p0' }) },
  'host-danger': { state: live(40, 12, 3, { elapsedMs: 40000 }) },
  'host-stuck': { state: live(40, 2, 3, { elapsedMs: 40000, stuck: true, task: null }) },
  'host-stopped': { state: snap('over', people(40, some), { stopped: 'no-host' }) },
  'host-too-long': { state: snap('over', people(40, some), { stopped: 'too-long' }) },
  'host-winner-short': { state: snap('over', people(40, some), { winnerId: 'p1' }), stats: true },
  'host-offline': { state: live(12, 3, 2), drop: true },
  'phone-join': { me: null },
  'phone-waiting': { me: 2, state: snap('lobby', people(40)) },
  'phone-live': { me: 2, state: live(40, 0, 2) },
  'phone-runaway': { me: 0, state: live(40, 0, 1, task('runaway')) },
  'phone-stroop': { me: 0, state: live(40, 0, 1, { ...task('stroop'), elapsedMs: 9000 }) },
  'phone-terms': { me: 0, state: live(40, 0, 1, task('terms')) },
  'phone-balloon': { me: 0, state: live(40, 0, 1, task('balloon')) },
  'phone-popups': { me: 0, state: live(40, 0, 1, task('popups')) },
  'phone-wires': { me: 0, state: live(40, 0, 1, task('wires')) },
  'phone-feed': { me: 0, state: live(40, 0, 1, task('feed')) },
  'phone-fly': { me: 0, state: live(40, 0, 1, task('fly')) },
  'phone-choose': { me: 0, state: live(40, 0, 1, task('terms')), solve: true },
  'phone-choose-few': { me: 0, state: live(4, 0, 1, task('terms')), solve: true },
  'phone-throwing': { me: 0, state: live(40, 0, 1, task('terms')), solve: true, throwTo: 5, wait: 700 },
  'phone-throwing-few': { me: 0, state: live(4, 0, 1, task('terms')), solve: true, throwTo: 2, wait: 2200 },
  'phone-throwing-slow': { me: 0, state: live(40, 0, 1, task('terms')), solve: true, throwTo: 5, wait: 2200 },
  'phone-refused': { me: 0, state: live(40, 0, 1, task('terms')), solve: true, throwTo: 5, refuseThrow: true },
  'phone-refused-few': { me: 0, state: live(4, 0, 1, task('terms')), solve: true, throwTo: 2, refuseThrow: true },
  'phone-weak': { me: 0, state: live(40, 0, 1, task('stroop')), slow: 2600, wait: 2500 },
  'phone-weak-choose': { me: 0, state: live(40, 0, 1, task('terms')), solve: true, slow: 2600, wait: 2500 },
  'phone-weak-waiting': { me: 2, state: live(40, 0, 2), slow: 2600, wait: 2500 },
  'host-weak': { state: live(40, 0, 14), slow: 2600, wait: 2500 },
  'party-weak': { me: 1, state: party(live(12, 8, 2)), slow: 2600, wait: 2500 },
  'party-weak-lobby': { me: 0, state: party(snap('lobby', people(12))), slow: 2600, wait: 2500 },
  'phone-boom': { me: 0, state: snap('exploded', people(40, some), { victimId: 'p0' }), at: 190 },
  'phone-out': { me: 0, state: snap('exploded', people(40, some), { victimId: 'p0' }) },
  'phone-other-out': { me: 1, state: snap('exploded', people(40, some), { victimId: 'p2' }) },
  'phone-spectate': { me: 3, state: live(40, 0, 1) },
  'host-filing': { state: live(40, 0, null, { move: 'start', elapsedMs: 0 }), wait: 1000 },
  'phone-out-later': { me: 0, state: snap('exploded', people(40, some), { victimId: 'p0', deaths: [death('p0', { cause: 'runaway', task: 'runaway', fromId: null, move: 'start', line: 'The button is fine. It has asked not to be named.' })] }) },
  'phone-out-wide': { me: 2, state: live(40, 0, 1, { players: people(40, [2]), deaths: [death('p2', { cause: 'overtime', task: null, line: 'Should have died sooner. We apologise for the delay.' })] }) },
  'phone-out-left': { me: 3, state: live(40, 0, 1, { deaths: [death('p3', { cause: 'left', task: null, heldMs: null, fromId: null, line: 'The explosion went ahead without {name}.' })] }) },
  'phone-win': { me: 1, state: snap('over', people(40, some), { winnerId: 'p1' }) },
  'phone-danger': { me: 1, state: live(40, 2, 5, { elapsedMs: 40000 }) },
  'phone-hold-danger': { me: 2, state: live(40, 2, 5, { elapsedMs: 40000 }) },
  'phone-stuck': { me: 2, state: live(40, 2, 5, { elapsedMs: 40000, stuck: true, task: null }) },
  'phone-stuck-other': { me: 1, state: live(40, 2, 5, { elapsedMs: 40000, stuck: true, task: null }) },
  'phone-stopped': { me: 3, state: snap('over', people(40, some), { stopped: 'no-host' }) },
  'phone-lose': { me: 3, state: snap('over', people(40, some), { winnerId: 'p2' }) },
  'phone-offline': { me: 2, state: live(40, 0, 2), drop: true },
};
const SIZES = { projector: [1920, 1080], phone: [390, 844], small: [360, 640], sideways: [780, 360] };

const vite = await createServer({ root, configFile: `${root}/vite.config.ts`, // As long as a real AWS address, once the port is added, so the lobby is tested with the worst one.
  define: { __LAN_ADDRESS__: JSON.stringify('abcde12345.execute-api.ap-south-1.amazon') }, server: { port: 5199, host: '127.0.0.1' }, logLevel: 'error' });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
const browser = await chromium.launch();
const shots = [];

async function shoot(name, scene, size) {
  const [width, height] = SIZES[size];
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: scene.still ? 'reduce' : 'no-preference' });
  const complain = what => console.log(`${name} ${size}: ${what}`);
  page.on('pageerror', e => complain(`ERROR ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !scene.drop) complain(`CONSOLE ${m.text()}`); });
  let down = false;
  await page.routeWebSocket(/\/ws$/, ws => {
    if (down) return ws.close();
    ws.onMessage(raw => {
      const m = JSON.parse(raw), say = o => ws.send(JSON.stringify(o));
      if (m.type === 'ping') return setTimeout(() => say({ type: 'pong' }), scene.slow ?? 40);
      if (m.type === 'shown' || m.type === 'solved') return;
      if (m.type === 'pass') return scene.refuseThrow && say({ type: 'refused', roundId: m.roundId, passSeq: m.passSeq, targetId: m.targetId, state: scene.state });
      if (m.type === 'join' && scene.refuse) return say({ type: 'error', code: scene.refuse });
      if (m.type === 'host') say({ type: 'hosting', roomId: 'KTMW', secret: 's' });
      if (m.type === 'rejoin') say({ type: 'joined', roomId: 'KTMW', playerId: m.playerId, secret: 's' });
      if (scene.state) say(scene.state);
      if (scene.drop) setTimeout(() => { down = true; ws.close(); }, 1200);
    });
  });
  const host = name.startsWith('host');
  if (scene.me != null) await page.addInitScript(id => localStorage.setItem('bomb-seat-KTMW', JSON.stringify({ playerId: id, secret: 's' })), `p${scene.me}`);
  // Stop every animation at the same moment, however slow this computer is.
  if (scene.at !== undefined) await page.addInitScript(at => {
    const hold = () => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = at; } requestAnimationFrame(hold); };
    hold();
  }, scene.at);
  if (scene.blocked) await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; });
  else if (scene.click) await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }));
  await page.goto(`${url}/#${scene.hash ?? (name === 'home' ? '' : host ? 'host' : 'KTMW')}`);
  await page.waitForSelector('main');
  await page.evaluate(() => document.fonts.ready);
  if (scene.stats && await page.isVisible('.stats button')) await page.click('.stats button');
  if (scene.solve) await page.locator('.agree button').click();
  if (scene.throwTo) await page.click(`.victims button >> nth=${scene.throwTo}`);
  if (scene.refuse) { await page.fill('input >> nth=1', 'Bartholomew'); await page.click('.press'); await page.waitForSelector('.error'); }
  if (scene.click) { await page.waitForTimeout(1500); await page.click(`text=${scene.click}`); }
  await page.waitForTimeout(scene.wait ?? (scene.at !== undefined ? 700 : scene.drop ? 2800 : 1700));
  const faults = await page.evaluate(settled => {
    const found = [];
    if (settled && document.documentElement.scrollWidth > innerWidth) found.push('OVERFLOW sideways');
    if (settled) for (const el of document.querySelectorAll('h1, h2, p, dl, button:not(.agree button)')) {
      const r = el.getBoundingClientRect();
      if (r.width && !el.closest('.scroll, .yard') && (r.left < -2 || r.right > innerWidth + 2)) found.push(`OFF SCREEN ${el.className} "${el.textContent.slice(0, 30)}"`);
    }
    return found;
  }, scene.at === undefined);
  faults.forEach(complain);
  await page.screenshot({ path: `${dir}${name}-${size}.png` });
  shots.push(`${name}-${size}`);
  await page.close();
}

const jobs = Object.entries(scenes).filter(([n]) => n.includes(process.argv[2] ?? '')).flatMap(([name, scene]) =>
  (/^(home|party)/.test(name) ? ['projector', 'phone', 'small', ...(/^home|lobby|nick|got/.test(name) ? ['sideways'] : [])] : name.startsWith('host') ? ['projector', 'phone'] : ['phone', 'small', ...(process.env.WIDE ? ['projector'] : [])]).map(size => () => shoot(name, scene, size)));
await Promise.all(Array.from({ length: 6 }, async () => { for (let job; (job = jobs.shift());) await job(); }));

// Contact sheets, so everything can be looked at together.
for (const [sheet, size, w] of [['projector', 'projector', 760], ['host-on-phone', 'phone', 250], ['phones', 'phone', 250], ['phones-small', 'small', 250], ['sideways', 'sideways', 500]]) {
  const mine = shots.filter(s => s.endsWith(`-${size}`) && (size !== 'phone' || !/^host|^phone/.test(s) || s.startsWith('host') === (sheet === 'host-on-phone'))).sort();
  if (!mine.length) continue;
  const page = await browser.newPage({ viewport: { width: sheet === 'projector' ? 1560 : 1580, height: 100 } });
  await page.route('**/shot/*', route => route.fulfill({ path: `${dir}${route.request().url().split('/').pop()}` }));
  await page.goto(`${url}/fonts/OFL.txt`);
  await page.setContent(`<body style="margin:8px;display:flex;flex-wrap:wrap;gap:8px;font:14px sans-serif">${mine.map(s => `<figure style="margin:0;width:${w}px"><img width="${w}" src="/shot/${s}.png"><figcaption>${s}</figcaption></figure>`).join('')}`);
  await page.screenshot({ path: `${dir}sheet-${sheet}.png`, fullPage: true });
}
await browser.close();
await vite.close();
console.log(`${shots.length} screenshots in design/shots/app`);
process.exit();
