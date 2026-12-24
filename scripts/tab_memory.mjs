// What one tab keeps of the matches played in it: practice matches one
// after the other without a reload, and after each the page's WebGL
// contexts still in memory. A match left behind holds its context, its
// canvas and hundreds of megabytes; enough of them and the page stops
// answering (src/render/renderer_hold.ts). Exits 1 when any is still held.
//
//   node scripts/tab_memory.mjs [matches, default 2]
//
// About half a minute a match on a software-drawn browser. Needs the local
// stack (the dev-server skill); URL and CHROME as in the other scripts.

import puppeteer from 'puppeteer-core';
import { clickTile, e2eName, HOME_UP, signIn } from './e2e_signin.mjs';

const CHROME =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const URL = process.env.URL ?? 'http://localhost:5173';
const matches = Number(process.argv[2] ?? 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  // A page that stops answering fails here instead of hanging the script.
  protocolTimeout: 90_000,
  args: [
    '--no-sandbox',
    '--mute-audio',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--js-flags=--expose-gc',
  ],
  defaultViewport: { width: 1280, height: 720 },
});

const page = await browser.newPage();
const until = (what) => page.waitForFunction(what, { timeout: 90_000, polling: 300 });
// A button by a pattern on its words.
const press = (label) =>
  page.evaluate((l) => {
    const b = [...document.querySelectorAll('button')].find(
      (e) => new RegExp(l).test((e.textContent ?? '').trim()) && !e.disabled,
    );
    b?.click();
    return b !== undefined;
  }, label);
const pressSoon = async (label, before = async () => {}) => {
  for (let i = 0; i < 40; i++) {
    await before();
    await sleep(500);
    if (await press(label)) return;
  }
  throw new Error(`no button: ${label}`);
};

let failed = false;
try {
  await page.evaluateOnNewDocument(() => {
    window.__contexts = new Map();
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const context = get.call(this, type, ...rest);
      if (context && /webgl/.test(type) && !this.__counted) {
        this.__counted = true;
        window.__contexts.set(window.__contexts.size, new WeakRef(context));
      }
      return context;
    };
  });
  await page.goto(URL, { waitUntil: 'load', timeout: 90_000 });
  await signIn(page, e2eName('tab', Date.now().toString(36).slice(-6)), 60_000);
  await until(HOME_UP);
  for (let i = 1; i <= matches; i++) {
    const from = Date.now();
    await clickTile(page, 'practice');
    await until(`document.querySelector('button.menu-champ') !== null`);
    await pressSoon('^Lock in', () =>
      page.evaluate(() =>
        [...document.querySelectorAll('button.menu-champ')]
          .find((b) => /fenn/i.test(b.textContent ?? ''))
          ?.click(),
      ),
    );
    await until(`document.querySelector('.hud') !== null`);
    const up = Date.now() - from;
    await sleep(2000);
    // The pause menu's way out of the match.
    await pressSoon('^\\S+ match$', () => page.keyboard.press('Escape'));
    await until(HOME_UP);
    await sleep(1500);
    const held = await page.evaluate(async () => {
      for (let n = 0; n < 3; n++) {
        window.gc();
        await new Promise((r) => setTimeout(r, 100));
      }
      return [...window.__contexts.values()].filter((c) => c.deref()).length;
    });
    if (held > 0) failed = true;
    console.log(`match ${i}: up in ${(up / 1000).toFixed(1)} s, contexts still held: ${held}`);
  }
} catch (e) {
  failed = true;
  console.error('failed:', e.message);
} finally {
  await Promise.race([browser.close(), sleep(5000)]);
  browser.process()?.kill('SIGKILL');
}
process.exit(failed ? 1 : 0);
