// Builds the presentation as one file that needs no internet, then checks and
// screenshots every slide. Usage: node slides.mjs   (output: ../presentation/)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = f => readFileSync(new URL(f, import.meta.url));
const css = read('poster.css').toString().replace('fonts/archivo.woff2', `data:font/woff2;base64,${read('fonts/archivo.woff2').toString('base64')}`);
const html = read('slides.html').toString()
  .replace('<link rel="stylesheet" href="poster.css">', () => `<style>\n${css}</style>`)
  .replace('<script src="art.js"></script>', () => `<script>\n${read('art.js')}</script>`);
const out = new URL('../presentation/pass-the-bomb-slides.html', import.meta.url);
writeFileSync(out, html);

const dir = fileURLToPath(new URL('./shots/slides/', import.meta.url));
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, offline: true });
const page = await context.newPage();
page.on('pageerror', e => console.log(`ERROR ${e.message}`));
page.on('request', r => { if (!/^(file|data):/.test(r.url())) console.log(`NETWORK ${r.url()}`); });
await page.goto(out.href);
await page.evaluate(() => document.fonts.ready);
if (!await page.evaluate(() => document.fonts.check('900 40px Archivo') && [...document.fonts].some(f => f.status === 'loaded'))) console.log('FONT missing');
const count = await page.evaluate(() => slides.length);
for (let i = 1; i <= count; i++) {
  // Text must stay on the slide, clear of the fuse, inside its box and off other text.
  const faults = await page.evaluate(() => {
    const found = [], items = [];
    const walk = document.createTreeWalker(document.querySelector('.slide.on'), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (!n.data.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) items.push({ t: n.data.trim().slice(0, 26), el: n.parentElement, x: r.left, r: r.right, y: r.top + r.height * .1, b: r.bottom - r.height * .1 });
    }
    const floor = document.querySelector('#fuse.off') ? 1080 : 1026;
    for (const a of items) {
      if (a.x < 20 || a.r > 1900 || a.y < 20 || a.b > floor) found.push(`EDGE "${a.t}"`);
      const box = a.el.closest('.plate, .strip, .col, .stat')?.getBoundingClientRect();
      if (box && (a.r > box.right || a.b > box.bottom)) found.push(`OUT OF BOX "${a.t}"`);
      for (const c of items) if (a.el !== c.el && a.el.parentElement !== c.el.parentElement && a.x < c.r && c.x < a.r && a.y < c.b && c.y < a.b && items.indexOf(a) < items.indexOf(c)) found.push(`OVERLAP "${a.t}" / "${c.t}"`);
    }
    return [...new Set(found)];
  });
  faults.forEach(f => console.log(`slide ${i}: ${f}`));
  await page.waitForTimeout(550);
  await page.screenshot({ path: `${dir}${String(i).padStart(2, '0')}.png` });
  await page.keyboard.press('PageDown'); // what a clicker sends
}
await page.waitForTimeout(900); await page.screenshot({ path: `${dir}13-shaking.png` });
await page.waitForTimeout(620); await page.screenshot({ path: `${dir}14-exploding.png` });
await page.waitForTimeout(2200); await page.screenshot({ path: `${dir}15-boom.png` });
await browser.close();
console.log(`${count} slides, ${(html.length / 1024).toFixed(0)} KB`);
