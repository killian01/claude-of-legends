// The pictures that present a champion, with one command: standing,
// mid-stride, the auto and each spell at its fullest frame, on the Star
// Orchard at the game's highest quality, the camera closer than a match
// allows, and the kit cast in order as an animated WebP.
//
//   node scripts/present_champion.mjs <championId> <outDir> [--size 1600x1000] [--keep]
//     [--keys Q,R] (only those beats, `none` for the standing and the stride alone)
//     [--near x,y,z,up] (the close camera's offset, for a taller frame; `up` raises
//     what it looks at, for the face and the hands from close)
//     [--at x,z] [--face dx,dz] [--focus dx,dz,height] (where the standing champion
//     stands, which way it turns, and where the lens looks from its feet)
//     [--stand] (the standing picture alone)
//     [--alone Q=dx,dz,back,near|view] (that key cast with the champion alone,
//     aimed dx,dz from its spot, from `back` units behind it so a dash ends
//     there, the lens riding along; repeatable)
//     [--with R=foe,dx,dz,near|view,look] (that key cast at `ally`, `foe` or a foe
//     by its id, `vesk`, standing dx,dz from the champion, nobody else in the frame, the lens
//     `look` of the way along, 0 to 1; for a trade of places)
//     [--walk] (also the stride across the frame, every tick, as walk.webp at the
//     sim's own pace, and walk_sheet.jpg to read the feet frame by frame)
//
// Needs the Vite client running (the dev-server skill; CLIENT_PORT, default
// 5173). Drives present.html (src/dev/present.ts) on a clock of its own, so a
// software-rendered browser at a few frames a second draws every beat; ffmpeg
// makes the WebP. The fullest frame of a key is the busiest one: the frame of
// its burst whose PNG is the largest.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [championId, outDir] = process.argv.slice(2);
if (!championId || !outDir) {
  console.error('usage: node scripts/present_champion.mjs <championId> <outDir> [--size WxH]');
  process.exit(2);
}
const sizeArg = process.argv.indexOf('--size');
const [width, height] = (sizeArg > 0 ? process.argv[sizeArg + 1] : '1600x1000')
  .split('x')
  .map(Number);
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';

// Ticks (20 a second) drawn after each order, one frame every `every` ticks.
const ALL_BEATS = [
  { name: 'attack', ticks: 30, every: 2 },
  { name: 'Q', ticks: 36, every: 2 },
  { name: 'W', ticks: 36, every: 2 },
  { name: 'E', ticks: 60, every: 2 },
  { name: 'R', ticks: 60, every: 2 },
];

const keysArg = process.argv.indexOf('--keys');
const only = keysArg > 0 ? process.argv[keysArg + 1].split(',') : null;
// The close camera's offset from the subject (x,y,z), for a body whose held
// thing stands over its head: `--near 0,2.6,8` steps the lens back.
const nearArg = process.argv.indexOf('--near');
const nearQuery = nearArg > 0 ? `&near=${process.argv[nearArg + 1]}` : '';
const standQuery = ['at', 'face', 'focus']
  .filter((name) => process.argv.includes(`--${name}`))
  .map((name) => `&${name}=${process.argv[process.argv.indexOf(`--${name}`) + 1]}`)
  .join('');
const standOnly = process.argv.includes('--stand');
// Keys cast with the champion alone, for the picture that announces them.
const alone = new Map();
process.argv.forEach((arg, i) => {
  if (arg !== '--alone') return;
  const [key, spec] = process.argv[i + 1].split('=');
  const [dx, dz, back, camera] = spec.split(',');
  alone.set(key, [Number(dx), Number(dz), Number(back ?? 0), camera ?? 'near']);
});
// Keys cast at one other champion alone in the frame with it.
const paired = new Map();
process.argv.forEach((arg, i) => {
  if (arg !== '--with') return;
  const [key, spec] = process.argv[i + 1].split('=');
  const [who, dx, dz, camera, look] = spec.split(',');
  paired.set(key, [who, Number(dx), Number(dz), camera ?? 'near', Number(look ?? 0.5)]);
});
// The tick each beat's armed strike is ordered on.
const strikeAt = new Map();
const BEATS = standOnly ? [] : only ? ALL_BEATS.filter((b) => only.includes(b.name)) : ALL_BEATS;

mkdirSync(outDir, { recursive: true });
const burstDir = join(outDir, 'burst');
rmSync(burstDir, { recursive: true, force: true });
mkdirSync(burstDir, { recursive: true });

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
    `http://localhost:${port}/present.html?champion=${championId}&quality=full${nearQuery}${standQuery}`,
    {
      waitUntil: 'load',
    },
  );
  await page.waitForFunction('window.__presentReady === true', { timeout: 120_000 });
  // Models and pictures arrive over real time: draw slowly until they have.
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => window.__present.step(2));
    await new Promise((r) => setTimeout(r, 1000));
  }

  const shoot = (file) => page.screenshot({ path: file, type: 'png' });

  await page.evaluate(() => window.__present.stand());
  await page.evaluate(() => window.__present.step(20));
  await shoot(join(outDir, 'stand.png'));

  if (!standOnly) {
    await page.evaluate(() => window.__present.stride());
    // About halfway across: the champion near the frame's middle.
    await page.evaluate(() => window.__present.step(36));
    await shoot(join(outDir, 'stride.png'));
  }

  if (process.argv.includes('--walk')) {
    // The whole crossing, one frame a tick, the lens held where the stride
    // picture is taken: the feet are read here, frame by frame.
    const walkDir = join(outDir, 'walk');
    rmSync(walkDir, { recursive: true, force: true });
    mkdirSync(walkDir, { recursive: true });
    await page.evaluate(() => window.__present.stride());
    for (let t = 0; t < 80; t++) {
      await page.evaluate(() => window.__present.step(1));
      await shoot(join(walkDir, `frame-${String(t).padStart(4, '0')}.png`));
    }
    const walkIn = join(walkDir, 'frame-%04d.png');
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      '20',
      '-i',
      walkIn,
      '-vf',
      'scale=960:-2',
      '-vcodec',
      'libwebp_anim',
      '-q:v',
      '70',
      '-loop',
      '0',
      join(outDir, 'walk.webp'),
    ]);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      walkIn,
      '-frames:v',
      '1',
      '-vf',
      'scale=400:-2,tile=8x10',
      join(outDir, 'walk_sheet.jpg'),
    ]);
    if (!process.argv.includes('--keep')) rmSync(walkDir, { recursive: true, force: true });
  }

  let frame = 0;
  for (const beat of BEATS) {
    await page.evaluate(() => window.__present.stand());
    await page.evaluate(() => window.__present.step(6));
    const ok = await page.evaluate(
      (name, by, pair) =>
        pair
          ? window.__present.castWith(name, ...pair)
          : by
            ? window.__present.castAlone(name, ...by)
            : name === 'attack'
              ? window.__present.attack()
              : window.__present.cast(name),
      beat.name,
      alone.get(beat.name) ?? null,
      paired.get(beat.name) ?? null,
    );
    if (!ok) console.error(`${beat.name}: refused`);
    // A key that arms the next strike is shown with that strike.
    if (!alone.has(beat.name) && beat.name !== 'attack') strikeAt.set(beat.name, 12);
    let best = { size: -1, file: '' };
    const first = frame;
    for (let t = 0; t < beat.ticks; t += beat.every) {
      if (t === strikeAt.get(beat.name))
        await page.evaluate((key) => window.__present.strikeAfter(key), beat.name);
      await page.evaluate((n) => window.__present.step(n), beat.every);
      const file = join(burstDir, `frame-${String(frame++).padStart(4, '0')}.png`);
      await shoot(file);
      const size = statSync(file).size;
      if (size > best.size) best = { size, file };
    }
    execFileSync('cp', [best.file, join(outDir, `${beat.name.toLowerCase()}.png`)]);
    // The whole burst on one sheet, a tenth of a second a cell, so the frame
    // worth keeping is chosen by eye (the --keep flag keeps every frame).
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-start_number',
      String(first),
      '-i',
      join(burstDir, 'frame-%04d.png'),
      '-frames:v',
      '1',
      '-vf',
      `scale=320:-2,tile=6x${Math.ceil((frame - first) / 6)}`,
      join(outDir, `${beat.name.toLowerCase()}_sheet.jpg`),
    ]);
  }
} finally {
  await browser.close();
}

// The kit in order, ten frames a second.
const frames = readdirSync(burstDir).filter((f) => f.endsWith('.png'));
if (frames.length > 0) {
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    '10',
    '-i',
    join(burstDir, 'frame-%04d.png'),
    '-vf',
    'scale=960:-2',
    '-vcodec',
    'libwebp_anim',
    '-q:v',
    '70',
    '-loop',
    '0',
    join(outDir, 'kit.webp'),
  ]);
}
if (!process.argv.includes('--keep')) rmSync(burstDir, { recursive: true, force: true });
console.log(
  standOnly
    ? `wrote ${outDir}: stand`
    : `wrote ${outDir}: stand, stride, ${BEATS.map((b) => b.name.toLowerCase()).join(', ')}, kit.webp`,
);
