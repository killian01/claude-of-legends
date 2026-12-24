// A body as a player meets it: the match's own ground, light, renderer and
// spells, near and from the match's camera, on one sheet: standing, striking,
// then Q, W, E and R at four moments each.
//
//   node scripts/body_in_game.mjs <champion id> <out.jpg> [port]
//
// Blender's light hides what the game's does to a body: dark cloth lost on
// dark paving, a coat its own spell turns pale. Starts a Vite client of its
// own; needs ImageMagick's montage. Exit 0 with the sheet written, 1 without.

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [who, out, port = '5931'] = process.argv.slice(2);
if (!who || !out) {
  console.error('body_in_game.mjs <champion id> <out.jpg> [port]');
  process.exit(1);
}
const repo = fileURLToPath(new URL('..', import.meta.url));
process.env.CLIENT_PORT = port;
const dir = mkdtempSync(join(tmpdir(), 'body-in-game-'));
const client = spawn(join(repo, 'node_modules/.bin/vite'), ['--port', port, '--strictPort'], {
  cwd: repo,
  stdio: 'ignore',
  detached: true,
});
const end = (code) => {
  try {
    process.kill(-client.pid);
  } catch {}
  rmSync(dir, { recursive: true, force: true });
  process.exit(code);
};
setTimeout(() => {
  console.error('too long');
  end(1);
}, 14 * 60_000).unref();

// Offsets right, away and up from the middle of an open place of the map, nothing in front of the eye when a dash carries the body off.
const [x0, z0] = [114.5, 114.5];
const [ax, az] = [-1, -1].map((v) => v / Math.SQRT2);
const at = (right, away) => [x0 + right * az + away * ax, z0 - right * ax + away * az];
const point = ([r, a, h]) => {
  const [x, z] = at(r, a);
  return [x, h, z];
};
const view = (eye, look, fov) => ({ eye: point(eye), look: point(look), fov });
const NEAR = view([3.6, -9.2, 3.6], [0.6, 0, 2], 36);
const BACK = view([-4.6, 8.6, 3.8], [0, 0, 2], 36);
const MATCH = view([0, -11, 17], [0, 0, 0.5], 40);
// To the side: neither a dash nor the dummy ever stands between the eye and the body.
const foe = at(6.4, 1.4);
const friend = at(4.2, 0.6);
const KEYS = ['Q', 'W', 'E', 'R'];
// A spell that wants an ally is refused on the first stage: it is cast again
// on a second one, at an ally standing by.
const stageOf = (keys, ally) => ({
  place: 'orchard',
  shadow: 14,
  cast: [
    { who, at: at(0, 0), face: foe },
    { who: 'vesk', team: 1, at: foe, face: at(0, 0) },
    ...(ally ? [{ who: 'sylra', at: friend, face: foe }] : []),
  ],
  script: [
    ...(ally
      ? []
      : [
          { t: 2, who: 0, do: 'attack', target: 1 },
          { t: 3.2, who: 0, do: 'stop' },
        ]),
    ...keys.flatMap((key, n) => [
      // All back to their marks, whatever the spell before did to them.
      { t: 3.5 + n * 4, who: 0, do: 'place', at: at(0, 0) },
      { t: 3.5 + n * 4, who: 1, do: 'place', at: foe },
      ...(ally ? [{ t: 3.5 + n * 4, who: 2, do: 'place', at: friend }] : []),
      { t: 3.55 + n * 4, who: 0, do: 'face', at: ally ? friend : foe },
      {
        t: 4 + n * 4,
        who: 0,
        do: 'cast',
        key,
        at: ally ? friend : foe,
        target: ally ? 2 : 1,
      },
    ]),
  ],
});
const spells = (keys, label = '') =>
  keys.flatMap((key, n) => [
    ...[0.15, 0.35, 0.6, 1].map((s) => ({
      key,
      name: `${key}${label}-${s}s`,
      t: 4 + n * 4 + s,
      view: NEAR,
    })),
    { key, name: `${key}${label}-match`, t: 4 + n * 4 + 1.05, view: MATCH },
  ]);
const first = [
  { name: 'stands-near', t: 1, view: NEAR },
  { name: 'stands-back', t: 1.1, view: BACK },
  { name: 'stands-match', t: 1.2, view: MATCH },
  { name: 'strikes-0.25s', t: 2.25, view: NEAR },
  { name: 'strikes-0.45s', t: 2.45, view: NEAR },
  ...spells(KEYS),
];

try {
  const { openBrowser, openScene } = await import('./photo_shoot.mjs');
  for (let i = 0; i < 90; i++) {
    if (
      await fetch(`http://localhost:${port}/photo.html`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const browser = await openBrowser();
  // The pictures of a stage, and the spells it refused.
  const play = async (scene, takes) => {
    const page = await openScene(browser, scene, [800, 500]);
    const refused = new Set();
    page.on('console', (m) => {
      const key = m.text().match(/^refused: \S+ ([QWER]) /)?.[1];
      if (key) refused.add(key);
    });
    const shots = [];
    for (const { key, name, t, view: v } of takes) {
      const data = await page.evaluate(
        async (s, shot) => {
          const p = window.__photo;
          p.seek(s);
          // A dash carries the body off: the eye goes with it.
          const body = [...p.renderer.tracked.values()].find((x) => x.kind === 'champion');
          window.__from ??= body && [body.mesh.position.x, body.mesh.position.z];
          const [dx, dz] = body
            ? [body.mesh.position.x - window.__from[0], body.mesh.position.z - window.__from[1]]
            : [0, 0];
          const move = ([x, y, z]) => [x + dx, y, z + dz];
          return p.take({
            samples: 3,
            view: { ...shot, eye: move(shot.eye), look: move(shot.look) },
          });
        },
        t,
        v,
      );
      const file = join(dir, `${name}.png`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      shots.push({ key, file });
    }
    await page.close();
    return { shots, refused };
  };
  let files;
  try {
    const { shots, refused } = await play(stageOf(KEYS, false), first);
    const left = KEYS.filter((k) => refused.has(k));
    const again = left.length
      ? await play(stageOf(left, true), spells(left, '-on-an-ally'))
      : { shots: [], refused };
    // What neither stage can cast has no picture: nothing is shown of it.
    files = [
      ...shots.filter((s) => !s.key),
      ...KEYS.flatMap((k) =>
        (refused.has(k) ? again : { shots, refused }).shots.filter(
          (s) => s.key === k && !(refused.has(k) && again.refused.has(k)),
        ),
      ),
    ].map((s) => s.file);
    const unseen = left.filter((k) => again.refused.has(k));
    if (unseen.length) console.error(`not cast on either stage: ${unseen.join(', ')}`);
  } finally {
    await browser.close();
  }
  const m = spawnSync(
    'montage',
    [
      '-label',
      '%t',
      ...files,
      '-tile',
      '5x',
      '-geometry',
      '640x400+4+4',
      '-background',
      '#222',
      '-fill',
      '#ddd',
      '-quality',
      '88',
      out,
    ],
    { stdio: 'inherit' },
  );
  end(m.status === 0 ? 0 : 1);
} catch (e) {
  console.error(e.message);
  end(1);
}
