// Takes pictures of the game: the shots of scripts/photo_shots.mjs, each a
// scene of the match's own sim and renderer seen by a free camera, with
// nothing of the interface in it (photo.html, src/dev/photo.ts).
//
//   node scripts/photo_shoot.mjs <outDir> [id...]        the kept take of each shot, in full
//     --proof        every take of each shot, small, on one sheet: <id>.proof.jpg
//     --take 2       that take instead of the one the shot keeps
//     --samples 8    fewer draws a picture (rougher, faster) or more
//
// A shot: its id, its family, what it shows (`about`), its `scene`
// (src/dev/photo.ts Scene), and its `takes`, each a moment `t` in seconds of
// the scene, a `view` (eye, look, lens) and an exposure `ev`; `keep` is the
// index of the best one. A shot with a `clip` is filmed as well, frame by
// frame on the page's own clock: { from, seconds, fps, path: [{ t, view }] }.
// `size` asks for other pixels than 1920 by 1080.
//
// Needs the Vite client running (CLIENT_PORT, default 5178) and ffmpeg. A
// software-rendered browser takes seconds a draw; the frames come out whole
// whatever it takes.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { SHOTS } from './photo_shots.mjs';

const CHROME =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';
const PORT = process.env.CLIENT_PORT ?? '5178';
export const FULL = [1920, 1080];
export const PROOF = [640, 360];

export function openBrowser() {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    protocolTimeout: 1_800_000,
    args: [
      '--no-sandbox',
      '--mute-audio',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
}

// A page standing at the scene's zero, its canvas `size` pixels.
export async function openScene(browser, scene, size = FULL) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => {
    if (m.type() === 'warn' && m.text().startsWith('refused')) console.error(m.text());
  });
  await page.setViewport({ width: size[0], height: size[1] });
  const hash = encodeURIComponent(JSON.stringify(scene));
  await page.goto(`http://localhost:${PORT}/photo.html#${hash}`, { waitUntil: 'load' });
  const ready = (timeout) => page.waitForFunction('window.__photoReady === true', { timeout });
  // A load that stalled is asked for once more.
  await ready(180_000).catch(async () => {
    await page.reload({ waitUntil: 'load' });
    await ready(300_000);
  });
  return page;
}

export async function takePicture(page, t, take) {
  await page.evaluate((s) => window.__photo.seek(s), t);
  return Buffer.from(await page.evaluate((s) => window.__photo.take(s), take), 'base64');
}

export function sheet(files, out, columns = 3) {
  spawnSync('montage', [
    '-label',
    '%t',
    ...files,
    '-tile',
    `${columns}x`,
    '-geometry',
    '+6+6',
    '-background',
    '#111',
    '-fill',
    '#ddd',
    '-quality',
    '90',
    out,
  ]);
}

// One frame after another straight into the film: none of them kept on disk.
export async function film(page, clip, file, options = {}) {
  const fps = clip.fps ?? 30;
  const every = options.every ?? 1;
  const mpeg = spawn(
    'ffmpeg',
    [
      ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `${fps / every}`],
      ...['-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17'],
      ...['-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', `${fps}`, file],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise((resolve, reject) => {
    mpeg.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`))));
  });
  const frames = Math.round(clip.seconds * fps);
  for (let i = 0; i < frames; i += every) {
    const t = clip.from + i / fps;
    const view = await page.evaluate((path, s) => window.__photo.along(path, s), clip.path, t);
    const frame = await takePicture(page, t, {
      view,
      ev: clip.ev,
      samples: options.samples ?? clip.samples ?? 2,
      type: 'image/jpeg',
    });
    if (!mpeg.stdin.write(frame)) await new Promise((r) => mpeg.stdin.once('drain', r));
    if (i % fps === 0) console.log(`${file}: ${i} of ${frames} frames`);
  }
  mpeg.stdin.end();
  await done;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
  const samples = Number(flag('--samples') ?? 0) || undefined;
  const only = flag('--take');
  const proof = args.includes('--proof');
  const [out, ...ids] = args.filter((a) => !a.startsWith('--'));
  const shots = SHOTS.filter((s) => ids.length === 0 || ids.includes(s.id));
  if (!out || shots.length === 0) {
    console.error('usage: node scripts/photo_shoot.mjs <outDir> [id...] [--proof] [--take n]');
    process.exit(2);
  }
  mkdirSync(out, { recursive: true });
  for (const shot of shots) {
    // A browser each: a scene holds a map's textures, and lets go of them all.
    const browser = await openBrowser();
    try {
      const page = await openScene(browser, shot.scene, proof ? PROOF : (shot.size ?? FULL));
      const takes = shot.takes.map((take, n) => ({ ...take, n }));
      const wanted = proof
        ? takes
        : takes.filter((take) => take.n === Number(only ?? shot.keep ?? 0) && !shot.clip);
      const files = [];
      // In the scene's order: its time only runs forward.
      for (const { n, t, ...take } of wanted.sort((a, b) => a.t - b.t)) {
        const picture = await takePicture(page, t, {
          samples: samples ?? (proof ? 2 : 32),
          ...take,
        });
        const file = join(out, proof ? `${shot.id}.${n}.png` : `${shot.id}.png`);
        writeFileSync(file, picture);
        files.push(file);
        console.log(file);
      }
      if (proof && files.length > 0) sheet(files, join(out, `${shot.id}.proof.jpg`));
      if (shot.clip) {
        const file = join(out, `${shot.id}${proof ? '.proof' : ''}.mp4`);
        // A proof is a few frames a second, drawn once each.
        await film(page, shot.clip, file, proof ? { every: 6, samples: 1 } : { samples });
        console.log(file);
      }
    } finally {
      await browser.close();
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
