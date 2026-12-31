// Plays the tasks in a real page the way a thumb would: it reads the command,
// then taps, drags and holds with human delays. Used for timing, pictures and recordings.
export const KINDS = ['runaway', 'stroop', 'terms', 'balloon', 'popups', 'wires', 'feed', 'fly'];
// notice: from the task appearing to the first move. tap: between two taps.
// react: from seeing something to letting go. think: extra for a trick question.
export const PEOPLE = {
  quick: { notice: 550, tap: 330, react: 220, think: 250 },
  ordinary: { notice: 900, tap: 480, react: 300, think: 450 },
  slow: { notice: 1400, tap: 720, react: 430, think: 700 },
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const about = ms => ms * (0.75 + Math.random() * 0.5);
const middle = async (page, selector) => page.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, selector);

export async function open(page, url, kind) {
  await page.goto(`${url}/#practice`);
  await page.waitForSelector('.victims button');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.victims button').nth(KINDS.indexOf(kind)).click();
  await page.waitForSelector(`.task.${kind}`);
}

// One try. wrong makes the mistake on purpose. Ends when the stamp lands.
export async function attempt(page, kind, person, wrong = false) {
  const over = () => page.$('.verdict, .result'), { tap, react } = person;
  const press = async p => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await wait(55); await page.mouse.up(); };
  const click = async selector => { const p = await middle(page, selector); if (p) await press(p); };
  await wait(about(person.notice));
  const from = Date.now();
  while (!(await over()) && Date.now() - from < 15000) {
    if (kind === 'stroop' || kind === 'wires') await wait(about(person.think));
    if (kind === 'runaway') {
      if (wrong) { const b = await middle(page, '.run'), y = await middle(page, '.yard'); await press({ x: b.x > y.x ? y.x - y.w / 2 + 12 : y.x + y.w / 2 - 12, y: y.y + (b.y > y.y ? -1 : 1) * (y.h / 2 - 10) }); await wait(60); continue; }
      const p = await middle(page, '.run'); await wait(about(react * 0.5)); if (p) await press(p);
    } else if (kind === 'stroop') {
      const ink = await page.evaluate(() => document.querySelector('.word svg')?.getAttribute('aria-label')?.match(/in (\w+) ink/)?.[1]);
      const i = await page.evaluate(([ink, wrong]) => [...document.querySelectorAll('.answers button')].findIndex(b => (b.textContent.trim().toLowerCase() === ink) !== wrong), [ink, wrong]);
      if (i >= 0) await click(`.answers button:nth-child(${i + 1})`);
    } else if (kind === 'terms') {
      const aim = wrong ? '.decoy' : '.agree button';
      const s = await middle(page, '.scroll'), b = await middle(page, aim);
      if (!s || !b) break;
      if (b.y > s.y + s.h / 2 - 14 || b.y < s.y - s.h / 2 + 14) { await page.mouse.move(s.x, s.y); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, Math.min(170, Math.max(12, b.y - s.y)) / 6); await wait(16); } } else await press(b);
    } else if (kind === 'balloon') {
      const p = await middle(page, '.pump'); if (!p) break; await page.mouse.move(p.x, p.y); await page.mouse.down();
      if (wrong) await page.waitForSelector('.verdict'); else { await page.waitForSelector('.pump.ready, .pump.scared, .verdict'); await wait(about(react)); }
      await page.mouse.up();
    } else if (kind === 'popups') {
      if (wrong) { await wait(700); await click('.offer:last-child button'); } else { await page.waitForSelector('.verdict, .result'); break; }
    } else if (kind === 'wires') {
      const i = await page.evaluate(wrong => { const ink = document.querySelector('.task > p').textContent.trim().split(/\s+/).at(-1).toLowerCase(); return [...document.querySelectorAll('.strands button')].findIndex(b => (b.textContent.trim().toLowerCase() !== ink) !== wrong); }, wrong);
      if (i >= 0) await click(`.strands button:nth-child(${i + 1})`);
    } else if (kind === 'feed') {
      const i = await page.evaluate(wrong => { const want = document.querySelector('.task > p').textContent.trim().split(' ').at(-1).toLowerCase(); return [...document.querySelectorAll('.foods button')].findIndex(b => !b.classList.contains('eaten') && (b.getAttribute('aria-label') === want) !== wrong); }, wrong);
      const a = await middle(page, `.foods button:nth-child(${i + 1})`), b = await middle(page, '.mouth');
      if (a && b) { await page.mouse.move(a.x, a.y); await page.mouse.down(); const from = Date.now(), ms = about(tap); for (let s = 0; s < 1;) { s = Math.min(1, (Date.now() - from) / ms); await page.mouse.move(a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s); await wait(8); } await page.mouse.up(); }
    } else if (kind === 'fly') {
      if (wrong) { const f = await middle(page, '.bug'), b = await middle(page, '.pass'); if (f && b) await press({ x: f.x > b.x ? b.x - b.w / 2 + 14 : b.x + b.w / 2 - 14, y: b.y }); }
      else if (await page.$('.bug.flat')) await click('.pass'); else { const p = await middle(page, '.bug'); await wait(about(react * 0.5)); if (p) await press(p); }
    }
    await wait(30);
    if (await over()) break;
    await wait(about(tap));
  }
}

// Until it is done, after this many mistakes made on purpose.
export async function finish(page, kind, person, mistakes = 0) {
  for (let tries = 0; tries < 8; tries++) {
    await attempt(page, kind, person, tries < mistakes);
    await page.waitForSelector('.verdict, .result', { timeout: 15000 });
    await page.waitForSelector('.result, .task:not(.won):not(.lost)', { timeout: 5000 });
    if (await page.$('.result')) return { seconds: parseFloat(await page.textContent('.result h1')), slips: tries };
  }
}
