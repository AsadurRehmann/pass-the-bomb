// Screenshots every mock at phone and projector size, and reports errors or
// sideways overflow. Usage: node shoot.mjs [name filter]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const dir = new URL('./shots/', import.meta.url);
mkdirSync(dir, { recursive: true });
const sizes = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
  projector: { viewport: { width: 1920, height: 1080 } },
};
const pages = ['host-lobby', 'host-game', 'phone-bomb', 'explosion', 'bomb-sheet'].filter(p => p.includes(process.argv[2] ?? ''));
const browser = await chromium.launch();
await Promise.all(Object.entries(sizes).flatMap(([size, options]) => pages.map(async name => {
  const page = await browser.newPage(options);
  page.on('pageerror', e => console.log(`ERROR ${name} ${size}: ${e.message}`));
  const long = name === 'host-game' && process.env.LONG ? '?to=Bartholomew' : '';
  const query = long || (name === 'explosion' && size === 'phone' ? '?view=phone' : '');
  await page.goto(new URL(`./${name}.html${query}`, import.meta.url).href);
  await page.evaluate(() => document.fonts.ready);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) console.log(`OVERFLOW ${name} ${size}: ${over}px`);
  await page.waitForTimeout(100);
  await page.screenshot({ path: new URL(`${name}-${size}.png`, dir).pathname.slice(process.platform === 'win32' ? 1 : 0), fullPage: name === 'bomb-sheet' });
})));
await browser.close();
console.log('done');
