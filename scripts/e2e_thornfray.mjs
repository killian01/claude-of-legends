// E2E for a Thornfray in the browser (docs/design/thornfray.md): a Guest picks
// a game on the landing, sees its title and its line on the pick and on the
// gathering, Starts now, is counted in and called to it, plays on one socket
// and one guarded match layer (the browser's Back opens the pause menu, Back
// again resumes), and, once the match is over, goes through Another game to
// the choice of games and home. GAME names the game (team_takedowns by
// default); SHOTS a folder for a picture of each screen; WAIT_END=0 leaves
// before the end.
//
//   CHROME=<chrome> URL=http://localhost:5173 node scripts/e2e_thornfray.mjs
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.env.URL ?? 'http://localhost:5173';
const GAME = process.env.GAME ?? 'team_takedowns';
const SHOTS = process.env.SHOTS;
const WAIT_END = process.env.WAIT_END !== '0';
const W = 1280;
const H = 800;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(ok, what) {
  if (!ok) throw new Error(what);
  console.log(`ok: ${what}`);
}

async function waitFor(page, body, label, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(body)) return;
    await sleep(250);
  }
  throw new Error(`timeout waiting for: ${label}`);
}

const run = async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      `--window-size=${W},${H}`,
      '--mute-audio',
    ],
    defaultViewport: { width: W, height: H },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // The game sockets the page opens (the server's /ws, not the dev server's
  // own), and the call as the page wrote it: software WebGL draws a frame or
  // two a second, and a poll from outside can miss its three seconds.
  await page.evaluateOnNewDocument(() => {
    const Native = window.WebSocket;
    window.__sockets = 0;
    window.WebSocket = class extends Native {
      constructor(url, ...rest) {
        super(url, ...rest);
        if (new URL(String(url), location.href).pathname === '/ws') window.__sockets += 1;
      }
    };
    window.__called = null;
    new MutationObserver(() => {
      const call = document.querySelector('.fray-call.said:not([hidden])');
      if (call) window.__called = call.innerText;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const shot = async (name) => {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  };
  const text = (pick) => page.$eval(pick, (e) => e.textContent.trim());

  await page.goto(URL, { waitUntil: 'networkidle2' });
  const tile = await page.waitForSelector(`button[data-fray="${GAME}"]`, { timeout: 30000 });
  const title = await tile.$eval('b', (e) => e.textContent);
  const line = await tile.$eval('span', (e) => e.textContent);
  await tile.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await sleep(600);
  await shot('menu');
  await tile.click();

  await page.waitForSelector('.br-pick-play', { timeout: 30000 });
  check((await text('.br-pick h1')) === title, `the pick is titled ${title}`);
  check((await text('.br-pick-head p')) === line, `and says ${line}`);
  check((await page.$('.br-pick-crews')) === null, 'with no Crew row');
  await shot('pick');
  await page.click('.br-pick-play');

  await page.waitForSelector('.tf-gather', { timeout: 120000 });
  check((await text('.tf-gather h1')) === title, 'the gathering has the same title');
  await shot('gathering');
  await waitFor(
    page,
    `(() => { const b = document.querySelector('.tf-gather .primary');
      if (b && !b.hidden && !b.disabled) b.click(); return !!document.querySelector('.hud.fray'); })()`,
    'the match',
    180000,
  );
  await waitFor(page, '!!document.querySelector(".fray-panel:not([hidden])")', 'the panel', 120000);
  check((await text('.fray-title')) === title, 'the panel has the same title');
  const called = await page.evaluate(() => window.__called);
  check(called?.includes(line), `the start called it: ${called?.replace(/\s+/g, ' ')}`);
  await shot('play');

  const pauseUp = '!!document.querySelector(".hud.paused")';
  await page.goBack();
  await waitFor(page, pauseUp, 'the pause menu on Back');
  await page.goBack();
  await waitFor(
    page,
    `!(${pauseUp}) && !!document.querySelector('.hud.fray')`,
    'the match resumed',
  );
  check((await page.evaluate(() => window.__sockets)) === 1, 'one socket for the whole match');

  if (WAIT_END) {
    await waitFor(page, '!!document.querySelector(".fray-end")', 'the end screen', 1200000);
    await sleep(800);
    await shot('end');
    const seats = await page.$$eval('.fray-seat:not(.cols)', (rows) => rows.length);
    check(seats === 8, 'the end screen holds the eight champions');
    await page.click('.fray-end [data-exit="other"]');
    await page.waitForSelector('.fray-choice .fray-tile', { timeout: 30000 });
    await shot('choice');
    await page.click('.fray-choice > .menu-btn');
    await waitFor(page, '!!document.querySelector(".pg-ways-sec")', 'the landing again');
  }
  if (errors.length > 0) throw new Error(`page errors: ${errors.join(' | ')}`);
  console.log('e2e_thornfray: OK');
  await browser.close();
};

run().catch((err) => {
  console.error('e2e_thornfray: FAILED', err);
  process.exit(1);
});
