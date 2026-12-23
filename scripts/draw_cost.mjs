// What a 5v5 costs to draw, to compare before and after a change that
// shows through a whole match (draw_cost.html, src/dev/draw_cost.ts).
//
//   node scripts/draw_cost.mjs [seconds of match, default 60]
//
// Prints the triangles and the draw calls of one picture, the median time of
// a picture (a software-drawn browser: compare it, never read it as a
// player's), and the shader programs linked after the first seconds, each a
// possible freeze mid-fight. Run it on the change and on main without it,
// one after the other on a quiet machine. Triangles, draws and programs come
// out the same every time; the milliseconds vary by a few in a hundred.
//
// Needs the Vite client running (CLIENT_PORT, default 5178).

import puppeteer from 'puppeteer-core';

const CHROME =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const PORT = process.env.CLIENT_PORT ?? '5178';
const seconds = Number(process.argv[2] ?? 60);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 1_800_000,
  args: ['--no-sandbox', '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  // Small while the match plays, a screen's size for the still.
  await page.setViewport({ width: 240, height: 136 });
  await page.goto(`http://localhost:${PORT}/draw_cost.html?quality=full&map=light`, {
    waitUntil: 'load',
    timeout: 180_000,
  });
  await page.waitForFunction('window.__cost !== undefined', { timeout: 600_000 });
  for (let s = 0; s < seconds; s += 5) await page.evaluate(() => window.__cost.play(5));
  const late = await page.evaluate(() => window.__cost.late);
  await page.setViewport({ width: 1280, height: 720 });
  await page.evaluate(() => window.__cost.still(3));
  const still = await page.evaluate(() => window.__cost.still(15));
  console.log(`a picture: ${still.triangles} triangles, ${still.draws} draws, ${still.ms} ms here`);
  console.log(`programs linked mid-match: ${late.length}`);
  for (const p of late) console.log(`  at ${p.at} s: ${p.name}`);
} finally {
  await browser.close();
}
