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
import type { ChampionVisual } from '../render/champions/visual';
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
// An ally behind the champion's shoulder, off the picture's edge, for a spell
// that needs one (a jump onto a friend).
const ALLY_AT: Vec2 = { x: 72.5, z: 77 };
// Where the others wait while the champion is shown alone: out of the frame.
const AWAY: Vec2 = { x: 75, z: 50 };
// Where the champion stands alone: on the pale stone past the dark dais, so
// a dark costume reads against the floor.
// `at=x,z` stands it elsewhere on the map, `face=dx,dz` turns it, and
// `focus=dx,dz,height` moves the point the lens looks at from its feet.
const numbers = (name: string, fallback: string): number[] =>
  (params.get(name) ?? fallback).split(',').map(Number);
const [atX = 75, atZ = 83.5] = numbers('at', '75,83.5');
const STAND_AT: Vec2 = { x: atX, z: atZ };
const [faceX = -0.4, faceZ = -0.9] = numbers('face', '-0.4,-0.9');
const [focusX = 0, focusZ = 0, focusHeight = 1.6] = numbers('focus', '0,0,1.6');
// The standing and the stride show the champion's off-hand side to the lens:
// a staff or a blade held in the weapon hand then stands beside or beyond the
// body, never across the face. The stride crosses the pale stone of the stand
// toward the lens and to its left, so the face reads three quarters on and
// no bush of the garden stands between.
const STRIDE_FROM: Vec2 = { x: 80, z: 87 };
const STRIDE_TO: Vec2 = { x: 68, z: 80.5 };

const { orchard, terrain } = await loadStarOrchardMatch(() => {});
const sim = orchardSim(orchard, 7);
const hero: Unit = sim.addChampion(0, { ...HOME }, championId);
const foes = FOES.map(([id, at]) => sim.addChampion(1, { ...at }, id));
const ally: Unit = sim.addChampion(0, { ...ALLY_AT }, championId === 'maera' ? 'sylra' : 'maera');

function topUp(): void {
  for (const u of sim.units.values()) {
    // The orchard's towers hold their fire: the stage shows the spell alone.
    if (u.kind === 'tower') u.stats.attackRange = 0;
    if (u.kind !== 'champion') continue;
    u.level = 11;
    u.abilityRanks = { Q: 3, W: 3, E: 3, R: 2 };
    u.hp = u.maxHp;
    u.mana = u.maxMana;
    u.cooldowns = {};
  }
}

// While a cast travels (a dash), the lens rides with the champion.
let following = false;
// Set down on a chosen spot, the champion keeps the way it was turned: the
// renderer would turn it toward where it was moved from.
let held = false;

// alone: the others stand out of the frame (a body announced by itself).
function place(alone = false): void {
  following = false;
  held = false;
  topUp();
  ally.pos = alone ? { ...AWAY } : { ...ALLY_AT };
  ally.path = [];
  sim.orderStop(ally.id);
  hero.pos = { ...HOME };
  hero.path = [];
  sim.orderStop(hero.id);
  for (const [i, foe] of foes.entries()) {
    const at = FOES[i]?.[1];
    if (!at) continue;
    foe.pos = alone ? { x: AWAY.x + 3 * (i + 1), z: AWAY.z } : { ...at };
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
  championVisuals: Map<number, ChampionVisual>;
  cameraOffset: { set(x: number, y: number, z: number): void };
  zoom: number;
  freeCam: { y: number } | null;
  groundHeight(x: number, z: number): number;
  tracked: Map<
    number,
    {
      overhead?: { visible: boolean };
      yaw: number;
      mesh: { getObjectByName(name: string): { visible: boolean } | undefined };
    }
  >;
};
// Nothing of the interface in the picture: the bars and name plates over
// every head are hidden before each frame is drawn.
// The team rings at the feet and the floating numbers go too.
function hideOverheads(): void {
  for (const t of cam.tracked.values()) {
    if (t.overhead) t.overhead.visible = false;
    const ring = t.mesh.getObjectByName('teamRing');
    if (ring) ring.visible = false;
  }
}
(renderer as unknown as { fct: { spawn(): void } }).fct.spawn = () => {};
// The ring a match flashes under every caster is a cue, not the spell: the
// stage shows the spell alone.
renderer.flashMarker = () => {};
const view = (params.get('view') ?? '0,4.2,9').split(',').map(Number);
// The portrait distance: the champion alone fills more than half the frame.
const near = (params.get('near') ?? '0,2.4,6.4').split(',').map(Number);
// A fourth number raises what the lens looks at, for a close frame on the face
// and the hands.
let lift = 0;
function lens(close: boolean): void {
  const v = close ? near : view;
  lift = v[3] ?? 0;
  cam.cameraOffset.set(v[0] ?? 0, v[1] ?? 10, v[2] ?? 14);
}
lens(false);
cam.zoom = 1;

// The body turns only while it is drawn walking, and the stage draws once a
// step: a body shown alone is set facing where it goes.
function face(dx: number, dz: number): void {
  const drawn = cam.tracked.get(hero.id);
  if (drawn) drawn.yaw = Math.atan2(dx, dz);
}

function aimCamera(at: Vec2, height = 1.6): void {
  renderer.lookAtPoint(at.x, at.z);
  if (cam.freeCam) cam.freeCam.y = cam.groundHeight(at.x, at.z) + height + lift;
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
    // Every tick is a frame, so the bodies' clips move with the sim's clock:
    // the renderer takes at most 100 ms a frame, and one frame for many ticks
    // caught a body still fading into its idle, half in its bind pose (arms
    // held out). Only the last frame is drawn.
    if (held) face(faceX, faceZ);
    if (i < ticks - 1) renderer.render(1, undefined, false);
  }
  if (following) aimCamera(hero.pos);
  hideOverheads();
  renderer.render(1);
}

// Whether a key arms the next strike rather than striking itself.
function arms(key: AbilityKey): boolean {
  const spec = hero.champion?.abilities[key].spec as { effects?: { kind: string }[] } | undefined;
  return spec?.effects?.some((e) => e.kind === 'empower') === true;
}

// Such a key is shown on the open paving, one foe already within reach at the
// picture's right: what is seen is the arming and then the blow, never a walk.
const ARMED_FOE = { x: 2.5, z: 0.6 };
function castArmed(key: AbilityKey): boolean {
  place(true);
  const foe = foes[1];
  if (!foe) return false;
  hero.pos = { ...STAND_AT };
  foe.pos = { x: STAND_AT.x + ARMED_FOE.x, z: STAND_AT.z + ARMED_FOE.z };
  lens(false);
  aimCamera({ x: STAND_AT.x + ARMED_FOE.x / 2, z: STAND_AT.z });
  face(ARMED_FOE.x, ARMED_FOE.z - 2.5);
  return sim.castAbility(hero.id, key, { ...hero.pos });
}

// What the driver asks for. Each returns false when the sim refused it.
const present = {
  step,
  knock(): void {
    cam.championVisuals.get(hero.id)?.playKnock();
  },
  // Back home, still, for the standing picture, after a short step toward
  // the foes so the champion faces them, and the camera.
  stand(): boolean {
    place(true);
    if (params.has('at')) {
      // A chosen spot may be too narrow for a step: set down there, turned.
      hero.pos = { ...STAND_AT };
      held = true;
    } else {
      hero.pos = { x: STAND_AT.x - faceX, z: STAND_AT.z - faceZ };
      sim.orderMove(hero.id, STAND_AT.x, STAND_AT.z);
    }
    lens(true);
    aimCamera({ x: STAND_AT.x + focusX, z: STAND_AT.z + focusZ }, focusHeight);
    // Three quarters toward the lens (the sim's -z is toward it).
    face(faceX, faceZ);
    return true;
  },
  // Across the frame at the champion's plain speed.
  stride(): boolean {
    place(true);
    hero.pos = { ...STRIDE_FROM };
    sim.orderMove(hero.id, STRIDE_TO.x, STRIDE_TO.z);
    lens(true);
    // Where the walk is after the driver's 36 ticks: about the middle.
    const speed = hero.moveSpeed;
    const len = Math.max(
      1e-6,
      Math.sqrt((STRIDE_TO.x - STRIDE_FROM.x) ** 2 + (STRIDE_TO.z - STRIDE_FROM.z) ** 2),
    );
    const t = Math.min(1, (speed * 1.8) / len);
    aimCamera({
      x: STRIDE_FROM.x + (STRIDE_TO.x - STRIDE_FROM.x) * t,
      z: STRIDE_FROM.z + (STRIDE_TO.z - STRIDE_FROM.z) * t,
    });
    face(STRIDE_TO.x - STRIDE_FROM.x, STRIDE_TO.z - STRIDE_FROM.z);
    return true;
  },
  // A key cast with the champion alone, for the picture that announces it:
  // aimed (dx, dz) from where it stands (the sim's -z is toward the lens),
  // from `back` units behind that spot so a dash ends on it, through the
  // close lens (`near`) or the match's (`view`). A spell that travels takes
  // the lens with it.
  castAlone(key: AbilityKey, dx: number, dz: number, back = 0, camera = 'near'): boolean {
    place(true);
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    hero.pos = { x: STAND_AT.x - (dx / len) * back, z: STAND_AT.z - (dz / len) * back };
    lens(camera === 'near');
    following = back > 0;
    aimCamera(back > 0 ? hero.pos : { x: hero.pos.x + dx * 0.5, z: hero.pos.z + dz * 0.5 });
    face(dx, dz);
    return sim.castAbility(hero.id, key, { x: hero.pos.x + dx, z: hero.pos.z + dz });
  },
  // A spell that needs somebody at its aim (a trade of places), cast at
  // `ally`, `foe` or a foe by its champion's id, standing (dx, dz) from the champion, nobody else in the
  // frame. The lens looks at `look` of the way from where it was
  // cast, and that point is the open paving where a champion stands alone.
  castWith(
    key: AbilityKey,
    who: string,
    dx: number,
    dz: number,
    camera = 'near',
    look = 0.5,
  ): boolean {
    place(true);
    const other = who === 'ally' ? ally : (foes.find((f) => f.championId === who) ?? foes[0]);
    if (!other) return false;
    hero.pos = { x: STAND_AT.x - dx * look, z: STAND_AT.z - dz * look };
    other.pos = { x: hero.pos.x + dx, z: hero.pos.z + dz };
    lens(camera === 'near');
    aimCamera(STAND_AT);
    face(dx, dz);
    return sim.castAbility(hero.id, key, { ...other.pos });
  },
  attack(): boolean {
    place();
    lens(false);
    aimCamera(FOCUS);
    const target = foes[0];
    if (!target) return false;
    sim.orderAttack(hero.id, target.id);
    face(target.pos.x - hero.pos.x, target.pos.z - hero.pos.z);
    return true;
  },
  cast(key: AbilityKey): boolean {
    if (arms(key)) return castArmed(key);
    place();
    lens(false);
    aimCamera(FOCUS);
    const target = foes[0];
    if (!target) return false;
    // Turned toward what it strikes, as a match's renderer would turn it.
    face(target.pos.x - hero.pos.x, target.pos.z - hero.pos.z);
    // A spell on the caster or an ally is refused at a foe: aimed at the
    // caster's own feet then.
    return (
      sim.castAbility(hero.id, key, { ...target.pos }) ||
      sim.castAbility(hero.id, key, { ...hero.pos })
    );
  },
  // The strike a key has armed (Ember Flurry), thrown at the foe beside it from
  // where the champion stands: false for a key that arms none.
  strikeAfter(key: AbilityKey): boolean {
    const target = foes[1];
    if (!target || !arms(key)) return false;
    sim.orderAttack(hero.id, target.id);
    return true;
  },
  // Whether a flight of `key` from `from` toward `aim` is refused for its
  // line (the sim's rule), for finding a ledge to aim across.
  refused(key: AbilityKey, from: Vec2, aim: Vec2): boolean {
    hero.pos = { ...from };
    return sim.flightRefused(hero.id, key, aim);
  },
  // The champion alone at `from` holding `key`'s aim at `aim`, as a match
  // draws it (red over a refused line), the lens on `look`.
  holdAim(key: AbilityKey, from: Vec2, aim: Vec2, look: Vec2, turn?: Vec2): boolean {
    place(true);
    hero.pos = { ...from };
    // The preview is drawn from the followed unit, as in a match.
    renderer.followUnit(hero.id);
    lens(true);
    aimCamera(look);
    const facing = turn ?? { x: aim.x - from.x, z: aim.z - from.z };
    face(facing.x, facing.z);
    const ab = hero.champion?.abilities[key];
    if (!ab) return false;
    const spec = ab.spec as { radius?: number; range?: number; halfAngle?: number };
    renderer.showAimPreview({
      castRange: ab.castRange,
      kind: ab.spec.kind,
      radius: spec.radius,
      range: spec.range,
      halfAngle: spec.halfAngle,
      refused: (at) => sim.flightRefused(hero.id, key, at),
    });
    renderer.setAimWorld(aim);
    return sim.flightRefused(hero.id, key, aim);
  },
  heroAt(): Vec2 {
    return { ...hero.pos };
  },
};
(window as unknown as { __present: typeof present }).__present = present;
// For a probe that has to switch one part of the renderer off.
(window as unknown as { __renderer: Renderer }).__renderer = renderer;
// The champion's model and the map's pictures load while the first frames draw.
step(1);
(window as unknown as { __presentReady: boolean }).__presentReady = true;
