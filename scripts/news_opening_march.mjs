// The picture of the Opening march: a guest's 5v5 against bots, the walk to
// lane started from the lane card, then the first waves meeting in mid.
//
//   node scripts/news_opening_march.mjs <outDir> [--champion Fenn] [--phone | --picture]
//
// Needs the local stack (the dev-server skill; CLIENT_PORT, default 5173).
// Writes card.png (the lane card over the base), then one march-<s>.png every
// few seconds of the match until it is a minute old, and prints where the
// champion stood and how fast it walked at each. --phone plays it at 844 by
// 390 with touch; --picture sets off at once and keeps only the clock of the
// HUD. Make the picture WebP, cut clear of the minimap:
//   ffmpeg -i <outDir>/march-<s>.png -vf crop=980:551:110:0,scale=1280:720 \
//     -c:v libwebp -quality 82 src/ui/news_art/<name>.webp

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error(
    'usage: node scripts/news_opening_march.mjs <outDir> [--champion Fenn] [--phone | --picture]',
  );
  process.exit(2);
}
const named = process.argv.indexOf('--champion');
const champion = named > 0 ? process.argv[named + 1] : 'Fenn';
// Sets off at the first moment, for the picture of the waves meeting early.
const picture = process.argv.includes('--picture');
const phone = process.argv.includes('--phone');
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A button (or a row that plays) by a regex on its text.
async function press(page, re, sel = 'button') {
  for (let i = 0; i < 240; i++) {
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
    await sleep(250);
  }
  throw new Error(`no button ${re}`);
}

const look = (page) =>
  page.evaluate(() => {
    const m = window.__match;
    const me = m?.world.units.get(m.selfId);
    if (!me) return null;
    return {
      time: m.world.time,
      x: me.pos.x,
      z: me.pos.z,
      base: me.moveSpeed,
      lane: me.lane,
      card: document.querySelector('.hud-lane-card.on')?.textContent ?? '',
      shop: Boolean(document.querySelector('.hud-shop.open')),
    };
  });

// On into the middle of the lane, striking what it meets, with the camera
// closer and the guides put away.
async function setOff(page) {
  await page.evaluate(() => {
    const m = window.__match;
    m.renderer.zoom = 0.42;
    // Halfway between the two first towers of mid.
    const [a, b] = m.world.map.towers.filter((t) => t.lane === 'mid' && t.tier === 1);
    m.world.orderAttackMove(m.selfId, (a.x + b.x) / 2, (a.z + b.z) / 2);
  });
  // For the picture the clock stays; the rest of the HUD steps aside.
  if (picture) {
    await page.addStyleTag({
      content: '.hud-bottom, .hud-kda, .hud-allies, .minimap { visibility: hidden !important; }',
    });
  }
  await page.addStyleTag({
    content: `.hud-steps, .hud-hints, .hud-meta, .hud-lane-card, .hud-nudge, details { display: none !important; } .hud-chat {
      display: none !important; }`,
  });
}

mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.setViewport(
    phone
      ? { width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true }
      : { width: 1280, height: 720 },
  );
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  await sleep(3000);
  await press(page, /Classic 5v5|Play (the )?5v5/, 'button, a, [role=button], .pg-row, li');
  await press(page, /Start now/);
  await sleep(2000);
  await page.evaluate((name) => {
    const c = [...document.querySelectorAll('.menu-champ')].find((x) =>
      x.textContent?.includes(name),
    );
    c?.click();
  }, champion);
  await sleep(500);
  await press(page, /Lock in/);
  while (!(await look(page))) await sleep(200);
  if (picture) await setOff(page);
  if (!phone) await press(page, /Close \(P\)/);
  // The guide takes the slot first: the spell learned, the lane card comes up.
  await page.keyboard.press('q');
  for (let i = 0; !picture && i < 40 && !(await look(page)).card; i++) await sleep(250);
  console.log('card', JSON.stringify(await look(page)));
  await sleep(700);
  await page.screenshot({ path: join(outDir, 'card.png') });
  if (!picture) {
    await page.evaluate(() => document.querySelector('.hud-lane-card')?.click());
    await sleep(500);
    await setOff(page);
  }
  let was = await look(page);
  while (was.time < (picture ? 52 : 70)) {
    await sleep(picture ? 100 : 400);
    const now = await look(page);
    const span = now.time - was.time;
    const pace = span > 0 ? Math.hypot(now.x - was.x, now.z - was.z) / span : 0;
    console.log(
      now.time.toFixed(1),
      now.lane,
      `at ${now.x.toFixed(0)},${now.z.toFixed(0)}`,
      `${pace.toFixed(2)} m/s (own pace ${now.base})`,
      now.card,
    );
    was = now;
    await page.screenshot({ path: join(outDir, `march-${Math.round(now.time)}.png`) });
  }
} finally {
  await browser.close();
}
