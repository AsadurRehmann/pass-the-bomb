// Pictures of every task: as it appears, done and failed. And with --record, one
// looping recording of them all. Usage: node shoot-tasks.mjs [--record]
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KINDS, PEOPLE, attempt, open } from './thumb.mjs';

const root = fileURLToPath(new URL('../web', import.meta.url)), dir = fileURLToPath(new URL('./shots/tasks/', import.meta.url));
mkdirSync(dir, { recursive: true });
const vite = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port: 5330, host: '127.0.0.1' }, logLevel: 'error' });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}`, browser = await chromium.launch(), record = process.argv.includes('--record');
await Promise.all(KINDS.map(async kind => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.on('pageerror', e => console.log(kind, 'ERROR', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log(kind, m.text()); });
  await open(page, url, kind);
  if (record) {
    const cdp = await page.context().newCDPSession(page), frames = [], from = Date.now();
    cdp.on('Page.screencastFrame', f => { frames.push({ at: Date.now() - from, data: f.data }); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 360, maxHeight: 640 });
    await attempt(page, kind, PEOPLE.ordinary, true);
    await page.waitForSelector('.task:not(.lost)');
    await attempt(page, kind, PEOPLE.ordinary);
    await page.waitForSelector('.result'); await page.waitForTimeout(400);
    await cdp.send('Page.stopScreencast');
    writeFileSync(`${dir}${kind}.json`, JSON.stringify(frames));
  } else {
    await page.waitForTimeout(kind === 'popups' ? 1500 : 700); await page.screenshot({ path: `${dir}${kind}-play.png` });
    await attempt(page, kind, PEOPLE.quick, true); await page.waitForTimeout(260); await page.screenshot({ path: `${dir}${kind}-lost.png` });
    await page.waitForSelector('.task:not(.lost)');
    await attempt(page, kind, PEOPLE.quick); await page.waitForTimeout(170); await page.screenshot({ path: `${dir}${kind}-won.png` });
  }
  await page.close();
}));
console.log('done'); process.exit();
