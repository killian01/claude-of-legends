// The pictures of Throngbreaker (docs/design/throngbreaker.md): an offline
// practice match, the shop open on the item's own page, then its carrier in
// the middle of three foes, the bag's slot glowing with their count.
//
//   node scripts/news_throngbreaker.mjs <outDir> [--champion Dain]
//     [--size 1280x720] [--scale 2] [--touch] [--frames 8] [--zoom 0.6] [--gold 1450]
//
// Needs the local stack (the dev-server skill; CLIENT_PORT, default 5173):
// the match is the browser's own sim, and the dev server hands the page a
// probe to it (`__practice`), which this gives gold, levels and a place on
// the lane to. Writes shop.png and fight-NN.png and prints what the slot said
// in each. The news picture (src/ui/news_art/throngbreaker.webp) is news.png,
// the item's page from its painting to Fray, taken with --scale 4 --frames 0:
//   ffmpeg -i <outDir>/news.png -vf "scale=1280:720:flags=lanczos" \
//     -c:v libwebp -quality 88 src/ui/news_art/throngbreaker.webp
// Chrome's profile goes to /dev/shm.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { clickTile, e2eName, signIn } from './e2e_signin.mjs';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_throngbreaker.mjs <outDir> [--champion Dain]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const champion = arg('--champion', 'Dain');
const [width, height] = arg('--size', '1280x720').split('x').map(Number);
const scale = Number(arg('--scale', '2'));
const frames = Number(arg('--frames', '8'));
const zoom = Number(arg('--zoom', '0.6'));
const gold = Number(arg('--gold', '1450'));
const touch = process.argv.includes('--touch');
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
    '--user-data-dir=/dev/shm/news-throngbreaker',
    '--disable-dev-shm-usage',
  ],
});
try {
  const page = await browser.newPage();
  await page.setViewport({
    width,
    height,
    deviceScaleFactor: scale,
    isMobile: touch,
    hasTouch: touch,
  });
  page.on('error', (e) => console.error('tab:', e.message));
  page.on('pageerror', (e) => console.error('page error:', e.message));
  // Every champion open for this practice match: the page reads the account's
  // collection as holding the one asked for.
  await page.evaluateOnNewDocument((id) => {
    const real = window.fetch;
    window.fetch = async (...args) => {
      const res = await real(...args);
      if (!String(args[0]?.url ?? args[0]).endsWith('/api/collection')) return res;
      const body = await res.json();
      if (Array.isArray(body.collection)) body.collection.push(id);
      return new Response(JSON.stringify(body), { status: res.status, headers: res.headers });
    };
  }, champion.toLowerCase());
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'domcontentloaded' });
  // A control by a regex on its text, waited for: the labels change.
  const press = async (sel, re) => {
    for (let i = 0; i < 30; i++) {
      const hit = await page.evaluate(
        (s, r) => {
          const el = [...document.querySelectorAll(s)].find(
            (e) => new RegExp(r, 'i').test(e.textContent ?? '') && e.offsetParent !== null,
          );
          el?.click();
          return Boolean(el);
        },
        sel,
        re,
      );
      if (hit) return;
      await sleep(500);
    }
    await page.screenshot({ path: join(outDir, 'stuck.png') });
    throw new Error(`nothing to press for ${re}`);
  };
  // The practice match is an account's: a throwaway one on the local stack.
  await signIn(page, e2eName('throng', String(Date.now()).slice(-9)));
  await clickTile(page, 'practice');
  await press('.menu-champ', champion);
  await press('button', 'lock in');
  await page.waitForFunction(() => window.__practice && window.__match, { timeout: 40000 });
  await sleep(4000);

  // The shop on the item's page, its Stone Bulwark already in the bag.
  await page.evaluate((purse) => {
    const { sim } = window.__practice;
    const me = sim.units.get(window.__match.selfId);
    sim.setLevel(me.id, 9);
    me.items.splice(0, me.items.length, 'stone_bulwark', 'iron_blade', 'swift_treads');
    me.gold = purse;
    for (const key of ['Q', 'W', 'E', 'R']) sim.levelAbility(me.id, key);
    for (const key of ['Q', 'E', 'W', 'Q', 'E']) sim.levelAbility(me.id, key);
  }, gold);
  if (touch) await press('.touchbar-btn', '^Shop$');
  else if (!(await page.$('.hud-shop.open'))) await page.keyboard.press('p');
  await sleep(1500);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.hud-card')].find((c) =>
      c.textContent?.includes('Throngbreaker'),
    );
    card?.click();
    card?.scrollIntoView({ block: 'center' });
  });
  await sleep(2500);
  await page.screenshot({ path: join(outDir, 'shop.png') });
  console.log(
    'shop',
    JSON.stringify(
      await page.evaluate(() => {
        const r = document.querySelector('.hud-shop.open')?.getBoundingClientRect();
        const d = document.querySelector('.hud-shop-detail');
        return { shop: r && [r.x, r.y, r.width, r.height], detail: d?.textContent };
      }),
    ),
  );

  if (!touch) {
    // The page alone, 16:9, whole from the painting to Fray. The list beside
    // it is scrolled to the gap at the end of a section, so that no other
    // item's card is cut by the left edge.
    const clip = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const grid = document.querySelector('.hud-shop-grid');
      const panel = box('.hud-shop-detail');
      const top = box('.hud-detail-head img').top;
      const bottom = box('.hud-detail-passive').bottom;
      const height = bottom - top + 20;
      const width = (height * 16) / 9;
      const x = panel.right - 1 - width;
      const y = top - 10;
      const cut = () =>
        [...grid.querySelectorAll('.hud-card')].some((c) => {
          const r = c.getBoundingClientRect();
          return r.right > x && r.bottom > y && r.top < y + height;
        });
      for (grid.scrollTop = 0; cut(); grid.scrollTop += 4) {
        if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 1) break;
      }
      return { x, y, width, height, cut: cut() };
    });
    console.log('news', JSON.stringify(clip));
    await sleep(1000);
    const { x, y, width: w, height: h } = clip;
    await page.screenshot({
      path: join(outDir, 'news.png'),
      clip: { x, y, width: w, height: h },
    });
  }

  if (frames === 0) {
    await browser.close();
    process.exit(0);
  }
  // Bought by its own button, then the shop put away.
  await press('.hud-buy', '^Buy');
  await sleep(1000);
  await page.evaluate(() => document.querySelector('.hud-shop.open .hud-shop-close')?.click());
  // Its carrier on the middle lane, three of the foes around it.
  await page.evaluate((z) => {
    const { sim } = window.__practice;
    const me = sim.units.get(window.__match.selfId);
    const mid = sim.map.size / 2;
    const near = (dx, dz) => ({ x: mid + dx, z: mid + dz });
    me.pos = near(0, 0);
    const foes = [...sim.units.values()].filter((u) => u.kind === 'champion' && u.team !== me.team);
    const at = [near(2.6, 0.6), near(-2.4, 1.6), near(0.6, -2.8)];
    for (const [i, f] of foes.slice(0, 3).entries()) {
      sim.setLevel(f.id, 9);
      f.hp = f.maxHp;
      f.pos = at[i];
    }
    me.hp = me.maxHp;
    window.__match.renderer.zoom = z;
  }, zoom);
  const keys = ['q', 'e', 'w', 'r'];
  for (let f = 0; f < frames; f++) {
    if (!touch) {
      await page.mouse.move(width * 0.56, height * 0.42);
      await page.keyboard.press(keys[f % keys.length]);
    }
    await sleep(500);
    await page.screenshot({ path: join(outDir, `fight-${String(f).padStart(2, '0')}.png`) });
    console.log(
      f,
      await page.evaluate(() => {
        const me = window.__practice.sim.units.get(window.__match.selfId);
        const slot = document.querySelector('.hud-inv-slot[data-foes]');
        return `slot ${slot?.dataset.foes ?? '-'} items ${me.items.join()} hp ${Math.round(me.hp)}`;
      }),
    );
  }
} finally {
  await browser.close();
}
