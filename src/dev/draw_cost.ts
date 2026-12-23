// Dev-only (draw_cost.html): what a 5v5 costs to draw. The house fighters
// play the same match every time, seen from the middle lane by the match's
// own renderer: the shader programs linked after the first picture, each a
// possible freeze mid-fight, then one moment frozen and drawn again and
// again. scripts/draw_cost.mjs drives it. Never imported by the game.

import type * as THREE from 'three';
import { practiceLineup } from '../game/match_lineup';
import { loadStarOrchardMatch } from '../game/star_orchard';
import { orchardSim } from '../net/replay';
import { snowsOn } from '../net/snow_days';
import { whenChampionModelsReady } from '../render/champions/readiness';
import { Renderer } from '../render/renderer';
import { attachBot } from '../sim/content/bots';
import { SILTWIGHTS } from '../sim/content/wights';
import type { TeamId } from '../sim/types';
import { createWight } from '../sim/unit';

const SEED = 11;
const MINE = 'dain';
// Time for the match's own warm-up to finish, as a player's walk to lane is.
const WARM_MS = 45_000;

interface Insides {
  gl: THREE.WebGLRenderer;
  freeCam: THREE.Vector3 | null;
  camera: THREE.PerspectiveCamera;
  warmup: { holds(now: number): boolean } | null;
}

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('missing #app root element');
const { orchard, terrain } = await loadStarOrchardMatch(() => {});
const sim = orchardSim(orchard, SEED, undefined, snowsOn(new Date()));
const seats = practiceLineup(SEED, { championId: MINE, lane: 'mid' }, 'normal');
const self = sim.addChampion(0, undefined, MINE, 0);
sim.pickLanes(self.id, ['mid']);
attachBot(sim, self.id, undefined);
for (const [team, seated] of [seats.allies, seats.rivals].entries()) {
  seated.forEach((seat, i) => {
    const u = sim.addChampion(team as TeamId, undefined, seat.championId, i % 3);
    sim.pickLanes(u.id, [seat.lane]);
    attachBot(sim, u.id, seat.bot);
  });
}
await whenChampionModelsReady();
const renderer = new Renderer(app, sim, terrain);
const r = renderer as unknown as Insides;
renderer.setViewerTeam(0);
renderer.setEdgePanGate(() => false);
renderer.followUnit(self.id);

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const known = new Set<unknown>();
const late: { at: number; name: string }[] = [];
function draw(note: boolean): void {
  renderer.render(0.5);
  for (const p of r.gl.info.programs ?? []) {
    if (known.has(p)) continue;
    known.add(p);
    const { name, type } = p as unknown as { name: string; type: string };
    if (note) late.push({ at: Math.round(sim.time), name: name || type });
  }
}
renderer.onSimTick();
while (r.warmup?.holds(performance.now())) await wait(20);
draw(false);
await wait(WARM_MS);
draw(false);

// The dead put down by crowd(), to take away again.
let raised: number[] = [];

const cost = {
  // Stands `count` Siltwights about the middle of the map, half of them a
  // foe's, one in ten a Mourner and one in three hurt: a hundred is past
  // what the map's budget holds. Seen by all, so that a picture with none
  // and one with many differ by the dead alone.
  crowd(count: number): void {
    sim.isVisible = () => true;
    for (const id of raised) sim.units.delete(id);
    const mid = sim.map.size / 2;
    const side = Math.ceil(Math.sqrt(count));
    const owner = sim.units.get(self.id)!;
    raised = Array.from({ length: count }, (_, i) => {
      const x = mid + ((i % side) - side / 2) * 1.4;
      const z = mid + (Math.floor(i / side) - side / 2) * 1.4;
      const w = createWight(900_000 + i, owner, { x, z }, SILTWIGHTS, sim.time - 10);
      w.team = (i % 2) as TeamId;
      w.mourner = i % 10 === 0;
      w.maxHp = 100;
      w.hp = i % 3 === 0 ? 40 : 100;
      sim.units.set(w.id, w);
      return w.id;
    });
    renderer.onSimTick();
    renderer.onSimTick();
  },
  // Plays `seconds` of the match, a picture every fifth of a second.
  play(seconds: number): void {
    for (let i = 0; i < seconds * 20; i++) {
      sim.tick();
      renderer.onSimTick();
      if (i % 4 === 0) draw(true);
    }
  },
  late,
  // The middle of the map as it stands, drawn `times` over, each picture
  // waited for: the median in milliseconds, and what one picture holds.
  still(times: number): { ms: number; triangles: number; draws: number } {
    const mid = sim.map.size / 2;
    r.freeCam = r.camera.position.clone().set(mid, 0, mid);
    const gl = r.gl.getContext();
    const pixel = new Uint8Array(4);
    const took: number[] = [];
    for (let i = 0; i < times; i++) {
      const from = performance.now();
      renderer.render(0.5);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      took.push(performance.now() - from);
    }
    took.sort((a, b) => a - b);
    const { triangles, calls } = r.gl.info.render;
    return { ms: Math.round(took[times >> 1] ?? 0), triangles, draws: calls };
  },
};
(window as unknown as { __cost: typeof cost }).__cost = cost;
