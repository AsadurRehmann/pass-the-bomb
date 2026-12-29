// Puts the phone screenshots side by side in one image for review.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const names = ['host-lobby', 'host-game', 'phone-bomb', 'explosion'];
const img = n => 'data:image/png;base64,' + readFileSync(new URL(`./shots/${n}-phone.png`, import.meta.url)).toString('base64');
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2000, height: 1080 } });
await p.setContent(`<body style="margin:20px;display:flex;gap:20px;align-items:start;background:#999">${names.map(n => `<img width="470" src="${img(n)}">`).join('')}`);
await p.screenshot({ path: 'shots/all-phones.png' });
await b.close();
