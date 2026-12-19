// The picture of a 5v5's first spell learned by its key: a guest's Classic
// 5v5 against bots, the opening shop closed,
// then Q pressed while the first skill point waits, and the line under it.
//
//   node scripts/news_first_spell.mjs <outDir> [--size 1280x720] [--champion Fenn]
//
// Needs the local stack (the dev-server skill; CLIENT_PORT, default 5173).
// Takes a few frames after the press (the toast lasts about two seconds and
// a software-drawn match runs at 1 to 3 fps); pick one, then make it WebP:
//   ffmpeg -i <outDir>/q-1.png -vf scale=1280:720 -c:v libwebp -quality 80 \
//     src/ui/news_art/<name>.webp
// With --crop the frames hold the champion, the line and the spell bar under
// it (16 by 9, drawn at twice the pixels), the camera close and the objective
// timers put away, so the learned key and who learned it are the subject.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_first_spell.mjs <outDir> [--size WxH]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const [width, height] = arg('--size', '1280x720').split('x').map(Number);
const champion = arg('--champion', 'Fenn');
const crop = process.argv.includes('--crop');
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A button by a regex on its text: the landing's labels change.
async function press(page, re) {
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate((src) => {
      const r = new RegExp(src, 'i');
      const b = [...document.querySelectorAll('button')].find(
        (x) => r.test(x.textContent ?? '') && x.offsetParent !== null,
      );
      b?.click();
      return Boolean(b);
    }, re.source);
    if (ok) return;
    await sleep(1000);
  }
  throw new Error(`no button ${re}`);
}

// The champion, the line under it and the spell bar, centred: from a quarter of
// the way down the screen to the bar's foot, widened to 16 by 9.
function cropBox(w, h) {
  const foot = document.querySelector('.hud-bottom')?.getBoundingClientRect();
  if (!foot) return { x: 0, y: 0, width: w, height: h };
  const top = h * 0.27;
  const ch = Math.min(h, foot.bottom + 4) - top;
  const cw = Math.min(w, (ch * 16) / 9);
  return { x: (w - cw) / 2, y: top, width: cw, height: (cw * 9) / 16 };
}

mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: crop ? 2 : 1 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  await sleep(3000);
  await press(page, /Play (the )?5v5/);
  await press(page, /Start now/);
  await sleep(3000);
  await page.evaluate((name) => {
    const c = [...document.querySelectorAll('.menu-champ')].find((x) =>
      x.textContent?.includes(name),
    );
    c?.click();
  }, champion);
  await sleep(500);
  await press(page, /Lock in/);
  for (let i = 0; i < 120; i++) {
    if (await page.evaluate(() => Boolean(document.querySelector('.hud-shop.open')))) break;
    await sleep(1000);
  }
  await sleep(4000);
  // The shop closed by its own button: the champion stays on the spot the
  // camera opens on.
  await press(page, /Close \(P\)/);
  await sleep(2000);
  // A short step toward the lens, so the champion turns to face it.
  await page.mouse.click(width * 0.5, height * 0.62, { button: 'right' });
  await sleep(4000);
  // The stage: the camera closer than play allows, so the champion stands large, and
  // the objective timers' strip, the guide card and the key hints put away,
  // so nothing crosses the champion or is cut at the crop's edge.
  await page.evaluate(() => {
    const r = window.__match?.renderer;
    if (r) r.zoom = 0.42;
  });
  await page.addStyleTag({
    content: '.hud-meta, .hud-steps, .hud-hints { display: none !important; }',
  });
  await page.keyboard.press(' ');
  await sleep(3000);
  // The cursor over the base's floor, so the next press has ground to aim at.
  await page.mouse.move(width * 0.6, height * 0.45);
  await page.keyboard.press('q');
  // The cursor out of the crop once the key is down, clear of the screen's
  // edge (which pans the camera).
  await page.mouse.move(width * 0.92, height * 0.4);
  if (crop) {
    // The line lasts two seconds and a software-drawn match takes about one
    // per frame: hold it once it reads, while the slot under it lights.
    for (let i = 0; i < 40; i++) {
      const t = await page.evaluate(() => document.querySelector('.hud-toast')?.textContent);
      if (t?.includes('learned')) break;
      await sleep(100);
    }
    await page.addStyleTag({
      content: '.hud-toast { opacity: 1 !important; transition: none !important; }',
    });
    await sleep(3000);
    await page.screenshot({ path: join(outDir, 'full.png'), type: 'png' });
  }
  for (let i = 1; i <= 6; i++) {
    const clip = crop ? await page.evaluate(cropBox, width, height) : undefined;
    await page.screenshot({ path: join(outDir, `q-${i}.png`), type: 'png', clip });
  }
} finally {
  await browser.close();
}
