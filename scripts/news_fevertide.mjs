// Superseded for the news picture by scripts/news_fevertide_frame.py (Dain close, mid cast).
// The picture of Respawn's Fevertide: a guest plays Respawn on the local
// stack and, once the Fevertide runs (its pill beside the rank line), strikes
// and casts its spells at the nearest enemy on screen every few hundred
// milliseconds and writes a frame every second, so the one where the storm
// is loudest can be chosen by eye from the folder.
//
//   node scripts/news_fevertide.mjs <outDir> [--champion Sylra] [--size 1280x720]
//     [--scale 1] [--frames 24]
//
// Needs the dev stack (the dev-server skill; CLIENT_PORT, default 5173). To
// meet it within a minute, the stack is started over a local, reverted
// change of src/sim/content/royale_events.ts: FEVERTIDE_AT_S 150 to 60,
// which gives the bots time to walk to the fights at its call (the
// client reads it too, so keep the change until the frames are
// written, then revert; never commit it).
//
// The news picture (src/ui/news_art/fevertide.webp):
//   ffmpeg -i <outDir>/fever-NN.png -vf "scale=1280:720:flags=lanczos" \
//     -c:v libwebp -quality 84 src/ui/news_art/fevertide.webp
// Chrome's profile goes to /dev/shm: on a full root disk the tab dies at
// the capture.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_fevertide.mjs <outDir> [--champion Sylra]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const champion = arg('--champion', 'Sylra');
const [width, height] = arg('--size', '1280x720').split('x').map(Number);
const scale = Number(arg('--scale', '1'));
const frames = Number(arg('--frames', '24'));
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--user-data-dir=/dev/shm/news-fevertide',
    '--disable-dev-shm-usage',
  ],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/?quality=full`, { waitUntil: 'domcontentloaded' });
  await sleep(4000);
  const clickText = (sel, re) =>
    page.evaluate(
      (s, r) => {
        const el = [...document.querySelectorAll(s)].find((e) =>
          new RegExp(r, 'i').test(e.textContent ?? ''),
        );
        el?.click();
        return Boolean(el);
      },
      sel,
      re,
    );
  await clickText('.royale-tile', 'Respawn');
  await page.waitForSelector('.menu-champ', { timeout: 30000 });
  await clickText('.menu-champ', champion);
  await sleep(500);
  await clickText('button', '^\\s*Play\\s*$');

  // Until it is called: a Graft offer is taken through (its first card) so it
  // does not cover the map.
  let running = false;
  for (let i = 0; i < 120 && !running; i++) {
    await sleep(1000);
    running = await page.evaluate(() => {
      document.querySelector('.br-grafts .br-graft')?.click();
      const pill = document.querySelector('.br-fever');
      const called = /The Fevertide in/.test(document.body.textContent ?? '');
      return called || Boolean(pill && !pill.hidden);
    });
  }
  if (!running) throw new Error('the Fevertide was never called');
  // The warm edge pulses; a still holds it at its fullest.
  // The keys' reminder in the corner is not the event's.
  await page.addStyleTag({
    content:
      '.br-fever-glow, .br-fever { animation: none !important; } .hud-hints { visibility: hidden; }',
  });
  console.log('called');

  // The nearest enemy champion on screen, in CSS pixels, or the screen's
  // right third when none is.
  const aim = () =>
    page.evaluate(() => {
      const m = window.__match;
      const self = m?.world?.units?.get?.(m?.selfId);
      let best = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const u of m?.world?.units?.values?.() ?? []) {
        if (u.kind !== 'champion' || u.dead || !self || u.team === self.team) continue;
        const d = Math.hypot(u.pos.x - self.pos.x, u.pos.y - self.pos.y, u.pos.z - self.pos.z);
        if (d < bestD) {
          bestD = d;
          best = u;
        }
      }
      // On the planet the sphere point's y comes fourth (renderer.ts).
      const p = best ? m.renderer?.projectToScreen?.(best.pos.x, 0, best.pos.z, best.pos.y) : null;
      return p
        ? { ...p, foe: true }
        : { x: window.innerWidth * 0.66, y: window.innerHeight * 0.45, foe: false };
    });
  // Its start's spotlight holds three seconds: until it shows, the guest
  // walks to the nearest foe and nothing else is asked of the page, then
  // the frame is written at once.
  for (let i = 0; i < 60; i++) {
    const lit = await page.evaluate(() =>
      [...document.querySelectorAll('.hud *')].some(
        (e) => e.children.length === 0 && (e.textContent ?? '').trim() === 'FEVERTIDE',
      ),
    );
    if (lit) {
      await page.screenshot({ path: join(outDir, 'fever-start.png') });
      console.log('start written');
      break;
    }
    const p = await aim();
    if (p.foe) await page.mouse.click(p.x, p.y);
    await sleep(200);
  }
  const keys = ['q', 'w', 'e', 'r'];
  let seen = false;
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < 3; k++) {
      const p = await aim();
      // A foe on screen is walked to and struck (a click on it), so the
      // frame holds a fight.
      // None in sight: walk on up the screen to meet one.
      if (k === 0) {
        await page.mouse.click(p.foe ? p.x : width * 0.5, p.foe ? p.y : height * 0.2);
      }
      await page.mouse.move(p.x, p.y);
      await page.keyboard.press(keys[(f * 3 + k) % keys.length]);
      await sleep(250);
    }
    await page.screenshot({ path: join(outDir, `fever-${String(f).padStart(2, '0')}.png`) });
    const pill = await page.evaluate(() => {
      const el = document.querySelector('.br-fever');
      return el && !el.hidden ? el.textContent : null;
    });
    console.log(f, pill ?? 'not running');
    if (pill) seen = true;
    else if (seen) break;
  }
} finally {
  await browser.close();
}
