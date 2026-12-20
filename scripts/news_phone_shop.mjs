// The picture of a phone's 5v5 opening on the map: a guest's Classic 5v5
// against bots at 844 by 390 with touch, the Shop button glowing at the
// edge, then the shop opened by a tap on it and closed by the first buy.
//
//   node scripts/news_phone_shop.mjs <outDir> [--champion Fenn]
//
// Needs the local stack (the dev-server skill; CLIENT_PORT, default 5173).
// Writes start.png (the whole screen at the top of the match, drawn at twice
// the pixels), crop.png (16 by 9 around the champion and the glowing Shop),
// shop.png after the tap and bought.png after the first buy, and prints what
// it read of the button and the shop at each step. Make the picture WebP:
//   ffmpeg -i <outDir>/crop.png -vf scale=1280:720 -c:v libwebp -quality 80 \
//     src/ui/news_art/<name>.webp

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_phone_shop.mjs <outDir> [--champion Fenn]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const champion = arg('--champion', 'Fenn');
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const width = 844;
const height = 390;

// A button (or a row that plays) by a regex on its text: the landing's labels change.
async function press(page, re, sel = 'button') {
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate(
      (src, s) => {
        const r = new RegExp(src, 'i');
        const b = [...document.querySelectorAll(s)].find(
          (x) => r.test(x.textContent ?? '') && x.offsetParent !== null,
        );
        b?.click();
        return Boolean(b);
      },
      re.source,
      sel,
    );
    if (ok) return;
    await sleep(1000);
  }
  throw new Error(`no button ${re}`);
}

const look = (page) =>
  page.evaluate(() => {
    const shop = [...document.querySelectorAll('.touchbar-btn')].find(
      (b) => b.textContent === 'Shop',
    );
    return {
      shopOpen: Boolean(document.querySelector('.hud-shop.open')),
      glowing: shop?.classList.contains('call') ?? null,
      toast: document.querySelector('.hud-toast')?.textContent ?? '',
    };
  });

// 640 by 360 (1280 by 720 at twice the pixels) from the edge the glowing
// Shop stands on (the left with the thumb controls) toward the champion.
function cropBox(w, h) {
  const shop = [...document.querySelectorAll('.touchbar-btn')]
    .find((b) => b.textContent === 'Shop')
    ?.getBoundingClientRect();
  const left = shop && shop.left < w / 2;
  return { x: left ? 0 : w - 640, y: (h - 360) / 2, width: 640, height: 360 };
}

mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  await sleep(3000);
  await press(page, /Classic 5v5|Play (the )?5v5/, 'button, a, [role=button], .pg-row, li');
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
    if (await page.evaluate(() => Boolean(document.querySelector('.touchbar-btn')))) break;
    await sleep(1000);
  }
  await sleep(6000);
  console.log('start', JSON.stringify(await look(page)));
  // The stage: the camera a step closer, so the champion reads beside the button.
  await page.evaluate(() => {
    const r = window.__match?.renderer;
    if (r) r.zoom = 0.5;
  });
  await sleep(4000);
  await page.screenshot({ path: join(outDir, 'start.png'), type: 'png' });
  // For the picture: the lane card put away so the map is what shows, the
  // top line held where it reads, and the button held at its brightest.
  await page.addStyleTag({
    content: `.hud-lane-card { display: none !important; }
      .hud-toast { opacity: 1 !important; transition: none !important; }
      .touchbar-btn.call { animation: none !important;
        box-shadow: inset 0 0 0 2px #08111b, 0 0 14px 3px #ffcf5acc !important; }`,
  });
  await sleep(4000);
  const clip = await page.evaluate(cropBox, width, height);
  await page.screenshot({ path: join(outDir, 'crop.png'), type: 'png', clip });
  await press(page, /^Shop$/, '.touchbar-btn');
  await sleep(3000);
  console.log('tapped', JSON.stringify(await look(page)));
  await page.screenshot({ path: join(outDir, 'shop.png'), type: 'png' });
  // The first buy: the glowing (suggested) item, then its Buy button.
  await page.evaluate(() => {
    document.querySelector('.hud-shop.open button.suggested')?.click();
  });
  await sleep(1500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.hud-shop.open button')].find((x) =>
      /^Buy/i.test(x.textContent ?? ''),
    );
    b?.click();
  });
  await sleep(3000);
  console.log('bought', JSON.stringify(await look(page)));
  await page.screenshot({ path: join(outDir, 'bought.png'), type: 'png' });
} finally {
  await browser.close();
}
