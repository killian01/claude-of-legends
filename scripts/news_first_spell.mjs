// The picture of a 5v5's first spell learned by its key: a guest's Classic
// 5v5 against bots, the opening shop stepped aside by a click on the map,
// then Q pressed while the first skill point waits, and the line under it.
//
//   node scripts/news_first_spell.mjs <outDir> [--size 1280x720] [--champion Fenn]
//
// Needs the local stack (the dev-server skill; CLIENT_PORT, default 5173).
// Takes a few frames after the press (the toast lasts about two seconds and
// a software-drawn match runs at 1 to 3 fps); pick one, then make it WebP:
//   ffmpeg -i <outDir>/q-1.png -c:v libwebp -quality 80 src/ui/news_art/<name>.webp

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

mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  await sleep(3000);
  await press(page, /Play the 5v5/);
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
  // A right click on the ground beside the shop: it steps aside and the
  // champion walks a step toward the middle of the base.
  const left = await page.evaluate(
    () => document.querySelector('.hud-shop.open')?.getBoundingClientRect().left ?? 0,
  );
  await page.mouse.click(Math.max(10, left / 2), height / 2, { button: 'right' });
  await sleep(4000);
  // The cursor over the base's floor, so the next press has ground to aim at.
  await page.mouse.move(width * 0.62, height * 0.42);
  await page.keyboard.press('q');
  for (let i = 1; i <= 3; i++) {
    await page.screenshot({ path: join(outDir, `q-${i}.png`), type: 'png' });
  }
} finally {
  await browser.close();
}
