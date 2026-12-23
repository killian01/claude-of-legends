// The picture of the Opening march's news: a real 5v5 of house bots on the
// Star Orchard with the two mids played by order, stepped tick by tick to the
// first waves meeting, the lens beside the lane so that blue stands on the
// left, red on the right and the fight between them.
//
//   node scripts/news_opening_march_stage.mjs <outDir> [options]
//
// The defaults are the shot the news shows (its frame is f-28.60.png):
//   --hero dain --foe rhoka     the two mids
//   --key none --foe-key none   a spell each opens with, before the blows
//   --at 27.7 --until 29        the match's seconds the lens is open
//   --cast 27.9 --every 2       when the two strike; ticks between two frames
//   --view 0,4.3,7.3            the lens: along the lane, up, away from it
//   --look 0.3,3.2              what it looks at: along the lane, across it
//   --gap 1.9 --side 4.4        each one's distance from the front until the
//                               blow, and from the lane toward the lens
//   --plates 0.45 --drop 1.5    the name plates' size, and how far lowered
//   --seed 3 --size 1600x900
//
// Needs the Vite client alone (the dev-server skill; CLIENT_PORT, default
// 5173). The page's clock is the sim's, so a slow browser draws every beat.
// Writes one f-<seconds>.png every few ticks. Make the picture WebP:
//   ffmpeg -i <outDir>/f-<s>.png -vf scale=1280:720 -c:v libwebp -quality 84 <name>.webp

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2];
if (!outDir || outDir.startsWith('--')) {
  console.error('usage: node scripts/news_opening_march_stage.mjs <outDir> [options]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const numbers = (name, fallback) => arg(name, fallback).split(',').map(Number);
const stage = {
  hero: arg('hero', 'dain'),
  foe: arg('foe', 'rhoka'),
  key: arg('key', 'none'),
  foeKey: arg('foe-key', 'none'),
  at: Number(arg('at', '27.7')),
  cast: Number(arg('cast', '27.9')),
  view: numbers('view', '0,4.3,7.3'),
  look: numbers('look', '0.3,3.2'),
  side: Number(arg('side', '4.4')),
  gap: Number(arg('gap', '1.9')),
  plates: Number(arg('plates', '0.45')),
  drop: Number(arg('drop', '1.5')),
  seed: Number(arg('seed', '3')),
};
const [width, height] = arg('size', '1600x900').split('x').map(Number);
const until = Number(arg('until', '29'));
const every = Number(arg('every', '2'));
const port = process.env.CLIENT_PORT ?? '5173';
const chrome =
  process.env.CHROME ?? '/root/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';

// Runs in the page: the match, its presentation, and window.__step.
async function build(o) {
  let clock = 1000;
  performance.now = () => clock;
  let frames = [];
  window.requestAnimationFrame = (f) => frames.push(f);
  const [{ loadStarOrchardMatch }, { buildMatchSim }, { startPresentation }, swaps] =
    await Promise.all([
      import('/src/game/star_orchard.ts'),
      import('/src/net/replay.ts'),
      import('/src/game/boot.ts'),
      import('/src/game/swap_notes.ts'),
    ]);
  const { DEFAULT_BOT_ID } = await import('/src/sim/content/bots/index.ts');
  const { orchard, terrain } = await loadStarOrchardMatch(() => {});
  const others = ['maera', 'vesk', 'ostrand', 'elowen'];
  const picks = [0, 1].flatMap((team) =>
    [team === 0 ? o.hero : o.foe, ...others].map((championId, i) => ({
      name: championId[0].toUpperCase() + championId.slice(1),
      team,
      championId,
      sigils: ['riftstep', 'mend'],
      lanes: [['mid'], ['top'], ['bot'], ['bot'], ['top']][i],
      ...(i === 0 ? {} : { bot: DEFAULT_BOT_ID }),
    })),
  );
  const { sim, unitIds } = buildMatchSim(orchard, o.seed, picks);
  const hero = sim.units.get(unitIds[0]);
  const foe = sim.units.get(unitIds[5]);
  const [a, b] = sim.map.towers.filter((t) => t.lane === 'mid' && t.tier === 1);
  const [blue, red] = a.team === 0 ? [a, b] : [b, a];
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const len = Math.hypot(red.x - blue.x, red.z - blue.z);
  const u = { x: (red.x - blue.x) / len, z: (red.z - blue.z) / len };
  // Toward the lens: the lane's right hand, blue to red.
  const v = { x: u.z, z: -u.x };
  const spot = (along, side) => ({
    x: mid.x + u.x * along + v.x * side,
    z: mid.z + u.z * along + v.z * side,
  });
  const send = (c, p) => sim.orderMove(c.id, p.x, p.z);
  send(hero, spot(-o.gap, o.side));
  send(foe, spot(o.gap, o.side));
  while (sim.time < o.at) sim.tick();
  const pres = startPresentation(document.querySelector('#app'), sim, hero.id, 0, () => {}, {
    terrain,
    guide: 'watch',
    onRenderer: (r) => (window.__renderer = r),
  });
  const r = window.__renderer;
  // Every tick moves the bodies' clips; only the frame photographed is drawn.
  let draw = true;
  const render = r.render.bind(r);
  r.render = (alpha, frameAt) => render(alpha, frameAt, draw);
  // Closer than a match's lens, so the plates are drawn smaller to match.
  const place = r.placePlates.bind(r);
  const shrunk = new Set();
  r.placePlates = () => {
    for (const { plate } of r.tracked.values()) {
      if (!plate || shrunk.has(plate)) continue;
      shrunk.add(plate);
      plate.sprite.scale.multiplyScalar(o.plates);
      plate.sprite.position.y -= o.drop;
    }
    place();
  };
  // The minimap steps aside.
  for (const c of document.querySelectorAll('canvas')) {
    if (c !== r.domElement) c.style.display = 'none';
  }
  // The scene mirrors the sim's z.
  const at = (along, up, away) => [u.x * along + v.x * away, up, -(u.z * along + v.z * away)];
  r.cameraOffset.set(...at(...o.view));
  r.setEdgePanGate(() => false);
  const fight = () => {
    if (sim.time < o.cast) return;
    for (const [c, t, key] of [
      [hero, foe, o.key],
      [foe, hero, o.foeKey],
    ]) {
      if (!c.done && key !== 'none') {
        sim.levelAbility(c.id, key);
        c.done = sim.castAbility(c.id, key, { ...t.pos });
      } else if (c.attacking === undefined) {
        c.attacking = true;
        sim.orderAttack(c.id, t.id);
      }
    }
  };
  window.__step = (ticks) => {
    for (let i = 0; i < ticks; i++) {
      clock += 50;
      draw = i === ticks - 1;
      fight();
      const events = sim.tick();
      const pick = (type, f) => events.filter((e) => e.type === type).map(f);
      pres.onWorldTick({
        kills: [],
        golds: [],
        casts: pick('cast', (e) => ({ unitId: e.unitId, key: e.key })),
        hits: events.filter((e) => e.type === 'damage' && e.sourceId === hero.id),
        attacks: pick('attack', (e) => ({ unitId: e.unitId, targetId: e.targetId })),
        swaps: swaps.swapsFrom(events),
      });
      r.zoom = 1;
      const look = spot(o.look[0], o.look[1]);
      r.lookAtPoint(look.x, look.z);
      r.freeCam.y = r.groundHeight(look.x, look.z) + 1.5;
      const due = frames;
      frames = [];
      for (const f of due) f(clock);
    }
    return `${sim.time.toFixed(2)} hero ${hero.hp.toFixed(0)}/${hero.maxHp} foe ${foe.hp.toFixed(0)}/${foe.maxHp}`;
  };
  window.__settle = () => {
    const due = frames;
    frames = [];
    clock += 1;
    for (const f of due) f(clock);
  };
}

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
  // An empty page of the client's own address, for its modules.
  await page.setRequestInterception(true);
  page.on('request', (q) =>
    new URL(q.url()).pathname === '/march-stage'
      ? q.respond({
          contentType: 'text/html',
          body: '<!doctype html><style>html,body,#app{margin:0;height:100%;overflow:hidden}</style><div id="app"></div>',
        })
      : q.continue(),
  );
  await page.goto(`http://localhost:${port}/march-stage?quality=full`);
  await page.evaluate(build, stage);
  // Of the HUD, the kills and the clock stay.
  await page.addStyleTag({
    content: `.hud-bottom, .hud-kda, .hud-allies, .minimap, .hud-steps, .hud-hints, .hud-meta,
      .hud-lane-card, .hud-nudge, .hud-chat, .hud-shop, details { display: none !important; }`,
  });
  // The bodies and the pictures arrive over real time.
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => window.__settle());
    await new Promise((r) => setTimeout(r, 700));
  }
  for (;;) {
    const said = await page.evaluate((n) => window.__step(n), every);
    console.log(said);
    await page.screenshot({ path: join(outDir, `f-${said.split(' ')[0]}.png`) });
    if (Number.parseFloat(said) >= until) break;
  }
} finally {
  await browser.close();
}
