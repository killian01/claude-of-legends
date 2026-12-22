// Dev-only harness for the planet's renderer (planet.html): the real
// presentation (renderer, HUD, minimap, input) over a stand-in world on the
// Wanderseed (planet_demo_world.ts), stepped at the sim's 20 Hz. Query
// flags: ?drop=8 seconds of drop over the globe (0 lands at once),
// ?dusk=near puts the Dusk's edge a few meters off, ?seed=n, ?royale=1 the
// battle royale's HUD (Respawn), ?fray=points&moment=play a Thornfray's
// game with its screen (fray_demo_world.ts; moment=end its end screen). A
// probe at window.__planetDemo lets a
// headless browser steer it (fall() shows the Respawn wait's globe). Never
// imported by the game.

import { startPresentation } from '../game/boot';
import { whenChampionModelsReady } from '../render/champions/readiness';
import { DUSK_UNIFORMS } from '../render/planet_dusk';
import { loadPlanetGround, planetTerrain } from '../render/planet_terrain';
import type { Renderer } from '../render/renderer';
import { DT } from '../sim/types';
import { type FrayDemoMoment, FrayDemoWorld } from './fray_demo_world';
import { PlanetDemoWorld } from './planet_demo_world';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('missing #app root element');

const params = new URLSearchParams(window.location.search);
const dropS = Number(params.get('drop') ?? 8);
const coarse =
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

// ?hud=0: the renderer and the minimap alone, for a clean look.
if (params.get('hud') === '0') {
  const style = document.createElement('style');
  style.textContent = '.hud { display: none !important; }';
  document.head.appendChild(style);
}

const [ground] = await Promise.all([
  // ?light=1: the phone's model on any screen.
  loadPlanetGround({ light: coarse || params.get('light') === '1' }),
  whenChampionModelsReady(),
]);
const at = params.get('at')?.split(',').map(Number);
const seed = Number(params.get('seed') ?? 3);
const fray = params.get('fray');
const moment = params.get('moment') ?? 'play';
const game = fray
  ? new FrayDemoWorld(ground, fray, (moment === 'end' ? 'won' : moment) as FrayDemoMoment, seed)
  : null;
const stage = {
  ...(at && at.length === 3 && at.every(Number.isFinite)
    ? { at: { x: at[0]!, y: at[1]!, z: at[2]! } }
    : {}),
  dropS: Number.isFinite(dropS) ? dropS : 8,
  duskNear: params.get('dusk') === 'near',
  ...(params.has('near') ? { near: Number(params.get('near')) } : {}),
  seed,
};
const world = game ?? new PlanetDemoWorld(ground, stage);
const terrain = planetTerrain(ground);
let renderer: Renderer | null = null;
// The draw's own time, frame by frame (the last 120), for the probe.
const frameMs: number[] = [];
const pres = startPresentation(app, world, world.selfId, 0, () => undefined, {
  terrain,
  fullscreen: false,
  guide: game ? 'play' : 'watch',
  ...(params.get('royale') === '1' || game ? { royale: 'respawn' as const } : {}),
  ...(game ? { fray: game.frayStart(), mode: 'online' as const } : {}),
  onRenderer: (r) => {
    renderer = r;
    const render = r.render.bind(r);
    r.render = (alpha: number) => {
      const t0 = performance.now();
      render(alpha);
      frameMs.push(performance.now() - t0);
      if (frameMs.length > 120) frameMs.shift();
    };
  },
});

if (game && moment === 'end') pres.showFrayResult(game.result(params.get('lost') !== '1'));

let paused = params.get('paused') === '1';
let last = performance.now();
let acc = 0;
function frame(now: number): void {
  if (!paused) {
    acc += Math.min(250, now - last);
    while (acc >= DT * 1000) {
      acc -= DT * 1000;
      pres.onWorldTick(world.step());
    }
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

(window as unknown as { __planetDemo: unknown }).__planetDemo = {
  world,
  pres,
  ground,
  get renderer() {
    return renderer;
  },
  // Steps the world by hand (for a still shot), n ticks.
  step(n = 1) {
    for (let i = 0; i < n; i++) pres.onWorldTick(world.step());
  },
  pause(on = true) {
    paused = on;
  },
  // The player taken down: the Respawn wait and its globe.
  fall(waitS = 5) {
    world.fall(waitS);
  },
  placeholder: ground.placeholder,
  // The draw's cost over the last frames: milliseconds and draw calls.
  frameStats() {
    const sorted = [...frameMs].sort((x, y) => x - y);
    const at = (q: number) =>
      sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
    return {
      frames: sorted.length,
      medianMs: at(0.5),
      p95Ms: at(0.95),
      ...(renderer ? renderer.renderStats() : {}),
    };
  },
  // The props' see-through around the champions on or off (its radius).
  fade(on = true) {
    DUSK_UNIFORMS.colFadeR.value = on ? 2.4 : 0;
  },
  // One draw without the shadow pass, for its share of the cost.
  withoutShadows() {
    if (!renderer) return null;
    const gl = (renderer as unknown as { gl: { shadowMap: { enabled: boolean } } }).gl;
    gl.shadowMap.enabled = false;
    renderer.render(1);
    const stats = renderer.renderStats();
    gl.shadowMap.enabled = true;
    return stats;
  },
};
