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
// the shop with the item's card lit among the legendaries and its page beside
// them, taken with --scale 3 --frames 0:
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
    // The whole shop, 16:9, a little of the map around it: the item's lit
    // card among the other legendaries, its page beside them. The HUD behind
    // it and the shelves above the legendaries step out of the picture, so
    // nothing in it is cut.
    await page.evaluate(() => {
      const { sim } = window.__practice;
      for (const u of sim.units.values())
        if (u.kind === 'champion' && u.id !== window.__match.selfId)
          u.pos = { x: sim.map.size / 2, z: sim.map.size / 2 };
      const shop = document.querySelector('.hud-shop.open');
      for (let el = shop; el.parentElement && el !== document.body; el = el.parentElement)
        for (const other of el.parentElement.children)
          if (other !== el && !other.contains(document.querySelector('canvas')))
            other.style.visibility = 'hidden';
      const card = [...shop.querySelectorAll('.hud-card')].find((c) =>
        c.textContent?.includes('Throngbreaker'),
      );
      let shelf = card;
      while (!/LEGENDARY UPGRADES/i.test(shelf.previousElementSibling?.textContent ?? ''))
        shelf = shelf.parentElement;
      for (let el = shelf.previousElementSibling.previousElementSibling; el; ) {
        const above = el.previousElementSibling;
        el.style.display = 'none';
        el = above;
      }
    });
    await sleep(500);
    const clip = await page.evaluate(() => {
      const r = document.querySelector('.hud-shop.open').getBoundingClientRect();
      const pad = 10;
      const width = Math.max(r.width + 2 * pad, ((r.height + 2 * pad) * 16) / 9);
      const height = (width * 9) / 16;
      const x = Math.max(0, r.x + r.width / 2 - width / 2);
      const y = Math.max(0, r.y + r.height / 2 - height / 2);
      return { x, y, width, height };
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
