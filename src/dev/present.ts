// Dev-only presentation stage (present.html?champion=<id>): one champion on
// the Star Orchard, the real sim and renderer, the camera closer and lower
// than a match allows, two foes to strike, and a clock of its own so a
// headless browser at a few frames a second still draws every beat.
// scripts/present_champion.mjs drives it through window.__present and
// writes the set (standing, mid-stride, each key at its fullest). Never
// imported by the game.

import { loadStarOrchardMatch } from '../game/star_orchard';
import { swapsFrom } from '../game/swap_notes';
import { orchardSim } from '../net/replay';
import { Renderer } from '../render/renderer';
import { CHAMPIONS } from '../sim/content/champions';
import type { AbilityKey, Vec2 } from '../sim/types';
import { DT } from '../sim/types';
import type { Unit } from '../sim/unit';

// The page's own clock: every frame is drawn at the time the sim says, not
// at the time the slow browser took (the renderer, its clips and effects
// all read performance.now).
let clockMs = 1000;
performance.now = () => clockMs;

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('missing #app root element');
const params = new URLSearchParams(window.location.search);
const championId = params.get('champion') ?? 'dain';
if (!CHAMPIONS[championId]) throw new Error(`no champion ${championId}`);

// Where the champion stands, and the two foes in front of it: to the
// picture's right and toward the camera (the sim's -z, the scene mirrors z),
// so a champion facing them shows its face three-quarters on.
const HOME: Vec2 = { x: 75, z: 75 };
const FOES: readonly [string, Vec2][] = [
  ['korrath', { x: 79, z: 72.5 }],
  ['vesk', { x: 77.5, z: 70.5 }],
];
const STRIDE_FROM: Vec2 = { x: 69, z: 76.5 };
const STRIDE_TO: Vec2 = { x: 83, z: 73.5 };

const { orchard, terrain } = await loadStarOrchardMatch(() => {});
const sim = orchardSim(orchard, 7);
const hero: Unit = sim.addChampion(0, { ...HOME }, championId);
const foes = FOES.map(([id, at]) => sim.addChampion(1, { ...at }, id));

function topUp(): void {
  for (const u of sim.units.values()) {
    if (u.kind !== 'champion') continue;
    u.level = 11;
    u.abilityRanks = { Q: 3, W: 3, E: 3, R: 2 };
    u.hp = u.maxHp;
    u.mana = u.maxMana;
    u.cooldowns = {};
  }
}

function place(): void {
  topUp();
  hero.pos = { ...HOME };
  hero.path = [];
  sim.orderStop(hero.id);
  for (const [i, foe] of foes.entries()) {
    const at = FOES[i]?.[1];
    if (!at) continue;
    foe.pos = { ...at };
    foe.path = [];
    sim.orderStop(foe.id);
  }
}
place();

const renderer = new Renderer(app, sim, terrain);
renderer.setViewerTeam(0);
renderer.setEdgePanGate(() => false);
// The close, low camera: the renderer's own offset and zoom, reached past
// the match's bounds (TS privacy is compile-time only).
const cam = renderer as unknown as {
  cameraOffset: { set(x: number, y: number, z: number): void };
  zoom: number;
  freeCam: { y: number } | null;
  groundHeight(x: number, z: number): number;
  tracked: Map<number, { overhead?: { visible: boolean } }>;
};
// Nothing of the interface in the picture: the bars and name plates over
// every head are hidden before each frame is drawn.
function hideOverheads(): void {
  for (const t of cam.tracked.values()) if (t.overhead) t.overhead.visible = false;
}
const view = (params.get('view') ?? '0,5.5,8.5').split(',').map(Number);
cam.cameraOffset.set(view[0] ?? 0, view[1] ?? 10, view[2] ?? 14);
cam.zoom = 1;

function aimCamera(at: Vec2): void {
  renderer.lookAtPoint(at.x, at.z);
  if (cam.freeCam) cam.freeCam.y = cam.groundHeight(at.x, at.z) + 1.6;
}
const FOCUS: Vec2 = { x: 76.5, z: 73.5 };
aimCamera(FOCUS);

function step(ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    topUp();
    clockMs += DT * 1000;
    const casts: { unitId: number; key?: AbilityKey }[] = [];
    const attacks: { unitId: number; targetId: number }[] = [];
    const events = sim.tick();
    for (const ev of events) {
      if (ev.type === 'cast') casts.push({ unitId: ev.unitId, key: ev.key });
      else if (ev.type === 'attack') attacks.push({ unitId: ev.unitId, targetId: ev.targetId });
    }
    renderer.onSimTick();
    try {
      renderer.onCombatNotes({ golds: [], casts, hits: [], attacks, swaps: swapsFrom(events) });
    } catch {
      // Audio may be unavailable headless; the picture goes on.
    }
  }
  hideOverheads();
  renderer.render(1);
}

// What the driver asks for. Each returns false when the sim refused it.
const present = {
  step,
  // Back home, still, for the standing picture, after a short step toward
  // the foes so the champion faces them, and the camera.
  stand(): boolean {
    place();
    hero.pos = { x: HOME.x - 0.6, z: HOME.z + 0.6 };
    sim.orderMove(hero.id, HOME.x, HOME.z);
    aimCamera(FOCUS);
    return true;
  },
  // Across the frame at the champion's plain speed.
  stride(): boolean {
    place();
    hero.pos = { ...STRIDE_FROM };
    sim.orderMove(hero.id, STRIDE_TO.x, STRIDE_TO.z);
    aimCamera(FOCUS);
    return true;
  },
  attack(): boolean {
    place();
    const target = foes[0];
    if (!target) return false;
    sim.orderAttack(hero.id, target.id);
    return true;
  },
  cast(key: AbilityKey): boolean {
    place();
    const target = foes[0];
    if (!target) return false;
    // A spell on the caster or an ally is refused at a foe: aimed at the
    // caster's own feet then.
    return (
      sim.castAbility(hero.id, key, { ...target.pos }) ||
      sim.castAbility(hero.id, key, { ...hero.pos })
    );
  },
  heroAt(): Vec2 {
    return { ...hero.pos };
  },
};
(window as unknown as { __present: typeof present }).__present = present;
// The champion's model and the map's pictures load while the first frames draw.
step(1);
(window as unknown as { __presentReady: boolean }).__presentReady = true;
