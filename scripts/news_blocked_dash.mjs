// The picture of a dash's aim turned red over a blocked path: the champion
// alone on the Star Orchard at the game's highest quality, holding its dash
// (Q) toward a ledge, drawn by the match's own renderer and asked of the
// sim's own flight rule (present.html, src/dev/present.ts holdAim).
//
//   node scripts/news_blocked_dash.mjs <outDir> [--champion fenn]
//     [--probe x,z;x,z] (print which of 16 aims from x,z are refused, no picture)
//     [--from x,z --aim x,z --look x,z --turn dx,dz] [--near x,y,z] [--size 1600x900]
//
// Needs the Vite client running (the dev-server skill; CLIENT_PORT, default
// 5173). The PNG is cut to 1280x720 and made WebP by ffmpeg afterwards.
// The news picture (src/ui/news_art/blocked-dash-aim.webp), Fenn on the
// Sanctum's railing aiming Lunge over the drop:
//   node scripts/news_blocked_dash.mjs .dev/shots --from 72.5,90 --aim 69,95 \
//     --look 71.2,92.6 --near 1.8,5,-5
//   ffmpeg -i .dev/shots/aim.png -vf "crop=1440:810:140:50,scale=1280:720" \
//     -c:v libwebp -quality 80 src/ui/news_art/blocked-dash-aim.webp

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: node scripts/news_blocked_dash.mjs <outDir> [--probe x,z]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const point = (s) => {
  const [x, z] = s.split(',').map(Number);
  return { x, z };
};
const champion = arg('--champion', 'fenn');
const [width, height] = arg('--size', '1600x900').split('x').map(Number);
const near = arg('--near', '0,3.2,7.2');
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';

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
  await page.goto(
    `http://localhost:${port}/present.html?champion=${champion}&quality=full&near=${near}`,
    { waitUntil: 'load' },
  );
  await page.waitForFunction('window.__presentReady === true', { timeout: 120_000 });

  const probe = arg('--probe', null);
  if (probe) {
    for (const at of probe.split(';')) {
      const from = point(at);
      const row = await page.evaluate((f) => {
        let out = '';
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const aim = { x: f.x + Math.cos(a) * 6, z: f.z + Math.sin(a) * 6 };
          out += window.__present.refused('Q', f, aim) ? 'X' : '.';
        }
        return out;
      }, from);
      console.log(`${at}: ${row} (i/16 of a turn from +x toward +z)`);
    }
  } else {
    // Models and pictures arrive over real time: draw slowly until they have.
    for (let i = 0; i < 12; i++) {
      await page.evaluate(() => window.__present.step(2));
      await new Promise((r) => setTimeout(r, 1000));
    }
    const from = point(arg('--from', '75,83.5'));
    const aim = point(arg('--aim', '75,89'));
    const turnArg = arg('--turn', null);
    const turn = turnArg ? point(turnArg) : undefined;
    const look = point(arg('--look', `${(from.x + aim.x) / 2},${(from.z + aim.z) / 2}`));
    const refused = await page.evaluate(
      (f, a, l, t) => window.__present.holdAim('Q', f, a, l, t),
      from,
      aim,
      look,
      turn,
    );
    console.log(`refused: ${refused}`);
    // The body settles into its idle (turned again, as the stage turns it
    // only while drawn walking); the aim is drawn every frame.
    await page.evaluate(() => window.__present.step(20));
    await page.screenshot({ path: join(outDir, 'aim.png'), type: 'png' });
  }
} finally {
  await browser.close();
}
