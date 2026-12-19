// The picture of a Graft card in its offer: a guest plays Respawn on the
// local stack, the offer is opened from its chip, any offer without the
// wanted card is taken through (its first card), and the frame is written
// once the wanted card stands in the open offer, hovered so its border
// lights. Prints the card's box in CSS pixels for the crop.
//
//   node scripts/news_graft_offer.mjs <outDir> --card Sapstride [--champion Sylra]
//     [--size 1280x720] [--scale 2] [--clean]
//
// --clean hides the interface but the cards, and every body with its bars,
// plates and rings: the frame is the whole offer over the map.
//
// Needs the dev stack (the dev-server skill; CLIENT_PORT, default 5173). To
// meet a Heartwood at once, the stack is started over a local, reverted
// change of src/sim/content/grafts.ts: Respawn's arrival offers a
// 'heartwood', its drop a 'sprout', and the Heartwoods not wanted get
// `offerIf: () => false`. The server is built at `stack.sh up`, so revert
// the change once it answers; never commit it.
//
// Sapstride's news picture (src/ui/news_art/sapstride-heartwoods.webp):
//   node scripts/news_graft_offer.mjs /dev/shm --card Sapstride --scale 2 --clean
//   ffmpeg -i /dev/shm/offer.png -vf "crop=1616:909:472:0,scale=1280:720:flags=lanczos" \
//     -c:v libwebp -quality 86 src/ui/news_art/sapstride-heartwoods.webp
// Chrome's profile goes to /dev/shm: on a full root disk the tab dies at
// the capture.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_graft_offer.mjs <outDir> --card <name>');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const card = arg('--card', 'Sapstride');
const champion = arg('--champion', 'Sylra');
const [width, height] = arg('--size', '1280x720').split('x').map(Number);
const scale = Number(arg('--scale', '2'));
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
    '--user-data-dir=/dev/shm/news-graft-offer',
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

  let shot = false;
  for (let i = 0; i < 90 && !shot; i++) {
    await sleep(2000);
    const st = await page.evaluate(() => ({
      cards: document.querySelectorAll('.br-grafts .br-graft').length,
      folded: Boolean(document.querySelector('.br-graft-chip:not([hidden])')),
      open: Boolean(document.querySelector('.br-grafts')?.offsetParent),
      text: document.querySelector('.br-grafts')?.textContent ?? '',
    }));
    if (st.folded && !st.open) {
      await page.evaluate(() => document.querySelector('.br-graft-chip')?.click());
      continue;
    }
    if (st.cards < 3 || !st.open) continue;
    if (!st.text.includes(card)) {
      await page.evaluate(() => document.querySelector('.br-grafts .br-graft')?.click());
      continue;
    }
    await sleep(2500);
    // The kill feed on the right is the match's, not the offer's.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.hud *')) {
        if (el.closest('.br-grafts')) continue;
        const t = el.textContent ?? '';
        const right = el.getBoundingClientRect().left > window.innerWidth * 0.7;
        if (el.children.length < 8 && right && /elsewhere|BOT/.test(t)) {
          el.style.visibility = 'hidden';
        }
      }
    });
    // A clean frame of the offer alone: every piece of the interface but the
    // cards goes, and so do the bodies with their bars, plates and rings, so
    // the cards stand whole over the map.
    if (process.argv.includes('--clean')) {
      await page.evaluate(() => {
        const offer = document.querySelector('.br-grafts');
        for (let el = offer; el && el !== document.body; el = el.parentElement) {
          for (const sib of el.parentElement?.children ?? []) {
            if (sib !== el && !(sib instanceof HTMLCanvasElement) && !sib.querySelector('canvas')) {
              sib.style.visibility = 'hidden';
            }
          }
        }
        // The renderer sets these every frame: pin them hidden.
        const pin = (o) => {
          if (o) Object.defineProperty(o, 'visible', { get: () => false, set() {} });
        };
        for (const t of window.__match?.renderer?.tracked?.values() ?? []) {
          pin(t.overhead);
          pin(t.mesh);
        }
      });
      await sleep(2500);
    }
    const box = await page.evaluate((name) => {
      const c = [...document.querySelectorAll('.br-grafts .br-graft')].find((e) =>
        (e.textContent ?? '').includes(name),
      );
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    }, card);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(800);
    await page.screenshot({ path: join(outDir, 'offer.png') });
    const offer = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.br-grafts .br-graft')].map((e) =>
        e.getBoundingClientRect(),
      );
      const x = Math.min(...cards.map((r) => r.left));
      const y = Math.min(...cards.map((r) => r.top));
      const right = Math.max(...cards.map((r) => r.right));
      const bottom = Math.max(...cards.map((r) => r.bottom));
      return { x, y, width: right - x, height: bottom - y };
    });
    console.log(`card box (css px): ${JSON.stringify(box)}`);
    console.log(`all cards box (css px): ${JSON.stringify(offer)}`);
    shot = true;
  }
  if (!shot) console.error(`no offer with ${card} came`);
} finally {
  await browser.close();
}
