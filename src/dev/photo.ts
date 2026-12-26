// Dev-only photo stage (photo.html#<scene as JSON>): a scene played by the
// match's own sim and drawn by the match's own renderer at its highest
// quality, on a clock of its own, seen by a camera free of the match's:
// any height, any lens, down to the ground. Nothing of the interface is in
// the picture: it is read off the canvas alone, and the bars, names, rings,
// numbers and marks standing in the scene are put away before each draw.
// A picture is several draws summed as light (src/dev/photo_lens.ts), which
// smooths its edges and blurs what is off the focus.
// scripts/photo_shoot.mjs drives it through window.__photo. Never imported
// by the game.

import * as THREE from 'three';
import { aimsFrom, attacksFrom } from '../game/attack_notes';
import { swapsFrom } from '../game/swap_notes';
import { ALL_CHAMPION_VISUALS, CHAMPION_VISUALS } from '../render/champions/manifest';
import { whenChampionModelsReady } from '../render/champions/readiness';
import { preloadPyrefang } from '../render/creatures/pyrefang_visual';
import { preloadVoidmaul } from '../render/creatures/voidmaul_visual';
import type { PlanetChart } from '../render/planet_chart';
import { DUSK_UNIFORMS } from '../render/planet_dusk';
import type { PlanetStage } from '../render/planet_stage';
import { Renderer } from '../render/renderer';
import { dealDamage } from '../sim/combat/damage';
import { STILLWARD_SECONDS } from '../sim/content/stillward';
import type { CombatCtx } from '../sim/sim_context';
import type { AbilityKey } from '../sim/types';
import { DT } from '../sim/types';
import type { Unit } from '../sim/unit';
import { rise } from '../sim/wights/rise';
import {
  along,
  Film,
  lensPoints,
  type P3,
  pixelPoints,
  type View,
  windowShift,
} from './photo_lens';
import { buildSet, type Scene as SetScene, type Spot } from './photo_sets';

// What an actor does, and when, in seconds of the scene.
interface Beat {
  t: number;
  who?: number;
  do:
    | 'cast'
    | 'attack'
    | 'move'
    | 'face'
    | 'stop'
    | 'place'
    | 'rise'
    | 'raise'
    | 'hurt'
    | 'fall'
    | 'grow'
    | 'dome';
  key?: AbilityKey;
  at?: Spot;
  target?: number;
  creature?: 'pyrefang' | 'voidmaul';
  // 'grow': the stature it has from then on, in steps.
  steps?: number;
}

interface Scene extends SetScene {
  script?: Beat[];
  // Seconds played unseen before the scene's zero.
  settle?: number;
  // The sun's shadows drawn for this far around the look, meters: finer on
  // a close picture.
  shadow?: number;
  // A spell's telegraph on the ground is put away unless this asks for it.
  telegraphs?: boolean;
  // The team the colors are seen from: its own blue, any other red.
  viewer?: number;
  // The sun down to a moon: how much of its light is left, 0 to 1.
  night?: number;
  // The actor whose own warnings on the ground are drawn (a tower's aim).
  self?: number;
  // The photographer's warm light, held in the lamp an actor carries: the
  // match draws the lamp lit and lets it light nothing.
  lamp?: { who: number; bone: string; drop: number; strength: number };
}

interface Take {
  view: View;
  samples?: number;
  // Exposure, in stops.
  ev?: number;
  type?: 'image/png' | 'image/jpeg';
}

const TICK_MS = DT * 1000;
// The page's own clock: everything drawn reads performance.now.
let clockMs = 1000;
performance.now = () => clockMs;
// And its own dice, so a picture taken again is the same picture.
let dice = 20261222;
Math.random = () => {
  dice = (dice + 0x6d2b79f5) | 0;
  let t = Math.imul(dice ^ (dice >>> 15), dice | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// The renderer's own parts, reached past their privacy (compile-time only).
interface Tracked {
  kind: string;
  mesh: THREE.Object3D;
  overhead: THREE.Object3D;
  yaw: number;
  prev: Spot2;
  curr: Spot2;
  deadUntil: number;
  markAura: THREE.Object3D | null;
  rootMark: THREE.Object3D | null;
}
interface Spot2 {
  x: number;
  z: number;
}
interface Insides {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cameraOffset: THREE.Vector3;
  zoom: number;
  freeCam: THREE.Vector3 | null;
  camFocus: Spot2;
  sun: THREE.DirectionalLight | null;
  tracked: Map<number, Tracked>;
  windups: Map<number, { group: THREE.Object3D }>;
  selfRing: THREE.Object3D;
  targetReticle: THREE.Object3D;
  hoverRing: THREE.Object3D;
  fct: { spawn(): void; spawnAmbient(): void };
  planet: PlanetStage | null;
  fogCanvas: HTMLCanvasElement;
  fogTexture: THREE.Texture;
  groundHeight(x: number, z: number): number;
  paintFog(): void;
  addShake(): void;
  warmFights(): void;
}
interface PlanetInsides {
  history: Map<number, PlanetChart>;
  placeRoot(): void;
  placeView(): void;
}
interface CullerInsides {
  shown: Uint8Array;
  batches: PlanetStage['culler']['batches'];
}

const scene = JSON.parse(decodeURIComponent(window.location.hash.slice(1) || '{}')) as Scene;
const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('missing #app root element');
if (!new URLSearchParams(window.location.search).has('quality')) {
  // The match's best, whatever the machine draws it on.
  window.history.replaceState(null, '', `?quality=full&map=full${window.location.hash}`);
}

// A champion still behind the release switch has no body in a match. A scene
// that casts one is there to look at it: its body is let in on this page.
for (const { who } of scene.cast ?? []) {
  const body = ALL_CHAMPION_VISUALS[who];
  if (body && !CHAMPION_VISUALS[who]) Object.assign(CHAMPION_VISUALS, { [who]: body });
}

const [set] = await Promise.all([
  buildSet(scene),
  whenChampionModelsReady(),
  preloadPyrefang(),
  preloadVoidmaul(),
]);
const { sim, actors, clock } = set;

// The champions kept whole, in full strength, every spell learnt and ready.
function topUp(): void {
  for (const u of actors) {
    if (u.dead) continue;
    u.level = 11;
    u.abilityRanks = { Q: 3, W: 3, E: 3, R: 2 };
    u.hp = u.maxHp;
    u.mana = u.maxMana;
    u.cooldowns = {};
  }
}

const half = set.chart ? 100 : 0;
// A spot in the renderer's own space.
const toDrawn = ([x, z]: Spot): Spot2 => ({ x: x + half, z: z + half });
const facing = new Map<number, Spot>();

function put(u: Unit, at: Spot): void {
  u.pos = set.toSim(at);
  u.path = [];
  u.attackTargetId = null;
  sim.orderStop(u.id);
}
topUp();
actors.forEach((u, i) => {
  const a = scene.cast[i];
  if (a) put(u, a.at);
});

// The fights' art is compiled ahead of a match: a picture waits for its own.
(Renderer.prototype as unknown as Insides).warmFights = () => {};
const renderer = new Renderer(app, set.world, set.terrain);
const r = renderer as unknown as Insides;
renderer.setViewerTeam(scene.viewer ?? 0);
if (scene.night !== undefined) moonlight(scene.night);
const own = scene.self === undefined ? undefined : actors[scene.self];
if (own) renderer.followUnit(own.id);
renderer.setEdgePanGate(() => false);
renderer.flashMarker = () => {};
r.fct.spawn = () => {};
r.fct.spawnAmbient = () => {};
r.addShake = () => {};
r.paintFog = () => {
  r.fogCanvas.getContext('2d')?.clearRect(0, 0, r.fogCanvas.width, r.fogCanvas.height);
  r.fogTexture.needsUpdate = true;
};
r.zoom = 1;

// Night on a map that has none of its own: the sky and the sun dimmed and
// turned blue, so what gives its own light stands out.
function moonlight(left: number): void {
  r.scene.traverse((o) => {
    const light = o as THREE.HemisphereLight & THREE.DirectionalLight;
    if (light.isHemisphereLight) {
      light.intensity *= left;
      light.color.setHex(0x6f8fd8);
      light.groundColor.setHex(0x16223a);
    } else if (light.isDirectionalLight) {
      light.intensity *= left;
      light.color.setHex(0x9db8ff);
    }
  });
}

const planet = r.planet;
if (planet && set.chart) {
  // The chart stands where the scene does, turned as it asks.
  const p = planet as unknown as PlanetInsides;
  planet.view.chart = set.chart;
  planet.view.epoch++;
  p.history.set(planet.view.epoch, set.chart);
  p.placeRoot();
  if (scene.game) {
    planet.picker = actors[0]?.id ?? null;
    renderer.setFrayGame(scene.game);
  }
  p.placeView = () => placeOnPlanet(planet);
  drawWhole(planet);
}

// Every piece of the planet, whatever the eye: the play camera's culling
// leaves out what only a low one sees over the horizon.
function drawWhole(stage: PlanetStage): void {
  const c = stage.culler as unknown as CullerInsides;
  c.shown.fill(1);
  for (const b of c.batches) {
    (b.index.array as Uint32Array).set(b.sorted);
    b.mesh.geometry.setDrawRange(0, b.sorted.length);
    b.mesh.visible = true;
    b.index.needsUpdate = true;
  }
  stage.culler.update = () => {};
  // The air around it, the same shell in finer facets: from this low its rim
  // crosses the picture.
  const air = stage.root.getObjectByName('atmosphere') as THREE.Mesh<THREE.SphereGeometry>;
  const { radius } = air.geometry.parameters;
  air.geometry.dispose();
  air.geometry = new THREE.SphereGeometry(radius, 512, 256);
}

let view: View = { eye: [0, 3, -9], look: [0, 1.6, 0], fov: 40 };

// Heights are over the ground at the look.
function groundAt(p: P3): number {
  const q = toDrawn([p[0], p[2]]);
  const h = r.groundHeight(q.x, q.z);
  return Number.isFinite(h) ? h : 0;
}
// A point of a view in three's world.
function shown(p: P3, base: number): THREE.Vector3 {
  const q = toDrawn([p[0], p[2]]);
  return planet
    ? planet.bentWorld(q.x, base + p[1], q.z)
    : new THREE.Vector3(q.x, base + p[1], sim.map.size - q.z);
}

function aimLens(): { eye: THREE.Vector3; look: THREE.Vector3; focusM: number } {
  const base = groundAt(view.look);
  const eye = shown(view.eye, base);
  const look = shown(view.look, base);
  const ahead = look.clone().sub(eye).normalize();
  const focusM = shown(view.focus ?? view.look, base)
    .sub(eye)
    .dot(ahead);
  if (r.camera.fov !== view.fov) {
    r.camera.fov = view.fov;
    r.camera.updateProjectionMatrix();
  }
  return { eye, look, focusM };
}

function placeOnPlanet(stage: PlanetStage): void {
  const { eye, look } = aimLens();
  r.camera.position.copy(eye);
  r.camera.up.copy(eye).sub(stage.center).normalize();
  r.camera.lookAt(look);
  r.camera.updateMatrixWorld(true);
}

// Where the renderer's own camera has to stand to see the view.
function placeCamera(): void {
  if (planet) {
    r.freeCam = new THREE.Vector3(half, 0, half);
    r.camFocus = { x: half, z: half };
    return;
  }
  const { eye, look } = aimLens();
  r.freeCam = new THREE.Vector3(look.x, look.y, sim.map.size - look.z);
  // The falling snow gathers where the camera looks, from the first picture.
  r.camFocus = toDrawn([view.look[0], view.look[2]]);
  r.cameraOffset.copy(eye).sub(look);
}

// What the match lays over its picture, put away for the photograph.
function hideInterface(): void {
  for (const t of r.tracked.values()) {
    t.overhead.visible = false;
    const ring = t.mesh.getObjectByName('teamRing');
    if (ring) ring.visible = false;
    if (t.markAura) t.markAura.visible = false;
    // The beacon over a ring's creature, which tells its aspect.
    if (t.kind === 'creature') {
      for (const o of t.mesh.children) if (o.userData.spin === true) o.visible = false;
    }
    const ghost = t.mesh.userData.ghostMat as THREE.Material | undefined;
    if (ghost) ghost.visible = false;
  }
  for (const w of r.windups.values()) w.group.visible = scene.telegraphs === true;
  for (const o of [r.selfRing, r.targetReticle, r.hoverRing]) o.visible = false;
  // A point stays lit, its light is the game; the giant's rings only name it.
  const goals = r.scene.getObjectByName('planet-goals');
  if (goals) goals.visible = scene.game === 'points';
  // The launch pads' arcs, lines in the sky that say where they throw.
  const marks = planet as unknown as { marks: { pads: THREE.Object3D } } | null;
  if (marks) marks.marks.pads.visible = false;
  DUSK_UNIFORMS.colFadeR.value = 1e-4;
}

// The sun's shadows gathered around what is looked at.
function gatherShadows(): void {
  const { sun } = r;
  if (!sun || !scene.shadow) return;
  const c = sun.shadow.camera;
  c.left = c.bottom = -scene.shadow;
  c.right = c.top = scene.shadow;
  c.updateProjectionMatrix();
  if (planet) return;
  const away = sun.position.clone().sub(sun.target.position);
  const q = toDrawn([view.look[0], view.look[2]]);
  sun.target.position.set(q.x, 0, q.z);
  sun.position.copy(sun.target.position).add(away);
  sun.target.updateMatrixWorld();
}

const paper = document.createElement('canvas');
const ink = paper.getContext('2d', { willReadFrequently: true });
if (!ink) throw new Error('no 2d context');
let samples = 0;
let film: Film | null = null;

const draw = r.gl.render.bind(r.gl);
r.gl.render = (root: THREE.Object3D, camera: THREE.Camera): void => {
  if (samples === 0 || !(camera instanceof THREE.PerspectiveCamera)) {
    draw(root, camera);
    return;
  }
  hideInterface();
  if (view.roll) camera.rotateZ((view.roll * Math.PI) / 180);
  camera.updateMatrixWorld(true);
  const canvas = r.gl.domElement;
  const { width, height } = canvas;
  paper.width = width;
  paper.height = height;
  film = new Film(width * height);
  const { focusM } = aimLens();
  const eye = camera.position.clone();
  const m = camera.matrixWorld.elements;
  const right = new THREE.Vector3(m[0], m[1], m[2]);
  const up = new THREE.Vector3(m[4], m[5], m[6]);
  const lens = lensPoints(samples);
  const pixel = pixelPoints(samples);
  for (let i = 0; i < samples; i++) {
    const a = view.aperture ?? 0;
    const u = lens[i]![0] * a;
    const v = lens[i]![1] * a;
    const shift = windowShift(u, v, focusM, height, camera.fov);
    camera.position.copy(eye).addScaledVector(right, u).addScaledVector(up, v);
    camera.setViewOffset(
      width,
      height,
      shift.x + pixel[i]![0],
      shift.y + pixel[i]![1],
      width,
      height,
    );
    camera.updateMatrixWorld(true);
    draw(root, camera);
    // One shadow map serves every sample: nothing in the scene moves.
    r.gl.shadowMap.autoUpdate = false;
    ink.drawImage(canvas, 0, 0);
    film.add(ink.getImageData(0, 0, width, height).data);
  }
  r.gl.shadowMap.autoUpdate = true;
  camera.position.copy(eye);
  camera.clearViewOffset();
};

function look(): void {
  for (const [id, at] of facing) {
    const u = sim.units.get(id);
    const t = r.tracked.get(id);
    if (!u || !t) continue;
    const to = toDrawn(at);
    t.yaw = Math.atan2(to.x - t.curr.x, to.z - t.curr.z);
  }
}

function play(b: Beat): void {
  const u = b.who !== undefined ? actors[b.who] : undefined;
  if (b.do === 'rise') {
    const ring = sim.ringStates.find((s) => s.creature === b.creature);
    if (ring) ring.nextRiseAt = sim.time;
    return;
  }
  if (!u) return;
  // One of the actor's dead climbs out at the spot, whatever its knock says.
  if (b.do === 'raise') {
    if (b.at) rise((sim as unknown as { ctx(): CombatCtx }).ctx(), u, set.toSim(b.at));
    return;
  }
  const target = b.target !== undefined ? actors[b.target] : undefined;
  if (b.do === 'attack') {
    const foe =
      target ??
      [...sim.units.values()].find((x) => x.kind === 'creature' && x.creatureId === b.creature);
    facing.delete(u.id);
    if (foe) sim.orderAttack(u.id, foe.id);
  } else if (b.do === 'stop') {
    sim.orderStop(u.id);
  } else if (b.do === 'hurt') {
    u.lastDamagedAt = sim.time;
  } else if (b.do === 'grow') {
    u.stature = b.steps ?? 0;
  } else if (b.do === 'dome') {
    // A Stillward over it (CONTEXT.md), as its sigil raises one.
    u.statuses.push({ kind: 'stillward', until: sim.time + STILLWARD_SECONDS });
  } else if (b.do === 'fall') {
    // Struck down by the target it names, as a match would have it; with
    // none, down for the rest of the scene. Either way it is left where it
    // lies.
    if (target) {
      dealDamage((sim as unknown as { ctx(): CombatCtx }).ctx(), target.id, u, 1e6, 'true');
    } else {
      Object.assign(u, { dead: true, hp: 0, path: [], respawnAt: Number.POSITIVE_INFINITY });
      facing.delete(u.id);
    }
  } else if (b.at) {
    const p = set.toSim(b.at);
    if (b.do === 'face') facing.set(u.id, b.at);
    else if (b.do === 'place') put(u, b.at);
    else {
      // The body turns where it goes or aims at once: nobody saw it turn.
      facing.set(u.id, b.at);
      look();
      facing.delete(u.id);
      if (b.do === 'move') sim.orderMove(u.id, p.x, p.z, p.y);
      else if (b.key && !sim.castAbility(u.id, b.key, p)) {
        console.warn(`refused: ${u.championId} ${b.key} at ${clock.s.toFixed(2)}`);
      }
    }
  }
}

const script = [...(scene.script ?? [])].sort((a, b) => a.t - b.t);
let next = 0;
let simMs = 0;

function tick(live: boolean): void {
  topUp();
  if (live) {
    clock.s = simMs / 1000;
    while (next < script.length && script[next]!.t <= clock.s + 1e-6) play(script[next++]!);
  }
  const casts: { unitId: number; key?: AbilityKey }[] = [];
  const events = sim.tick();
  for (const ev of events) if (ev.type === 'cast') casts.push({ unitId: ev.unitId, key: ev.key });
  for (const u of actors) {
    const t = u.dead ? r.tracked.get(u.id) : undefined;
    if (t && t.deadUntil > 0) t.deadUntil = Number.POSITIVE_INFINITY;
  }
  renderer.onSimTick();
  try {
    renderer.onCombatNotes({
      golds: [],
      casts,
      hits: [],
      attacks: attacksFrom(events),
      aims: aimsFrom(events),
      swaps: swapsFrom(events),
    });
  } catch {
    // Audio may be unavailable headless; the picture goes on.
  }
}

function place(alpha: number): void {
  look();
  placeCamera();
  renderer.render(alpha, undefined, false);
}

// Seconds of the scene: every tick on the way is placed, so the bodies'
// clips run at their own pace, and only a picture is drawn. A tick shows
// where it starts from, as a match's frames do, so a film never steps back.
function seek(t: number): void {
  const to = Math.max(0, t) * 1000;
  while (simMs + TICK_MS <= to + 1e-6) {
    simMs += TICK_MS;
    clockMs = zeroMs + simMs;
    tick(true);
    place(0);
  }
  clockMs = zeroMs + to;
  clock.s = t;
}

for (const [i, u] of actors.entries()) {
  const a = scene.cast[i];
  if (a?.face) facing.set(u.id, a.face);
}
// Twice where they stand, so nothing slides in from where it waited.
renderer.onSimTick();
renderer.onSimTick();
for (let i = 0; i < Math.round((scene.settle ?? 1.5) / DT); i++) {
  clockMs += TICK_MS;
  tick(false);
  place(0);
}
const zeroMs = clockMs;

// `drop` meters under the bone the lamp hangs from.
function lightLamp(): void {
  if (!scene.lamp) return;
  const { who, bone, drop, strength } = scene.lamp;
  const holder = r.tracked.get(actors[who]?.id ?? -1)?.mesh.getObjectByName(bone);
  if (!holder) return;
  holder.updateWorldMatrix(true, false);
  const spot = holder.getWorldPosition(new THREE.Vector3());
  spot.y -= drop;
  const light = new THREE.PointLight(0xffa040, strength, 7);
  light.position.copy(holder.worldToLocal(spot));
  holder.add(light);
}
lightLamp();

const photo = {
  scene,
  sim,
  renderer,
  set,
  seek,
  // A beat played by hand, for finding a scene.
  play,
  along,
  // The picture as it stands, as base64.
  async take(shot: Take): Promise<string> {
    view = shot.view;
    samples = Math.max(1, shot.samples ?? 1);
    r.gl.toneMappingExposure = 1.18 * 2 ** (shot.ev ?? 0);
    placeCamera();
    gatherShadows();
    renderer.render((clockMs - zeroMs - simMs) / TICK_MS);
    samples = 0;
    if (!film) throw new Error('nothing was drawn');
    const { width, height } = paper;
    const image = ink.createImageData(width, height);
    film.develop(image.data);
    ink.putImageData(image, 0, 0);
    // The match's own grade: its canvas's filter and its vignette.
    const print = document.createElement('canvas');
    print.width = width;
    print.height = height;
    const g = print.getContext('2d');
    if (!g) throw new Error('no 2d context');
    g.filter = r.gl.domElement.style.filter || 'none';
    g.drawImage(paper, 0, 0);
    g.filter = 'none';
    g.setTransform(width / Math.SQRT2, 0, 0, height / Math.SQRT2, width / 2, height / 2);
    const edge = g.createRadialGradient(0, 0, 0.55, 0, 0, 1);
    edge.addColorStop(0, 'rgba(8,12,5,0)');
    edge.addColorStop(1, 'rgba(8,12,5,0.3)');
    g.fillStyle = edge;
    g.fillRect(-1, -1, 2, 2);
    const type = shot.type ?? 'image/png';
    const blob = await new Promise<Blob | null>((done) => print.toBlob(done, type, 0.96));
    if (!blob) throw new Error('no picture');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(text);
  },
  // The canvas's size, for a quick proof or the final picture.
  size(width: number, height: number): void {
    app.style.width = `${width}px`;
    app.style.height = `${height}px`;
    window.dispatchEvent(new Event('resize'));
  },
};
(window as unknown as { __photo: typeof photo }).__photo = photo;
(window as unknown as { __photoReady: boolean }).__photoReady = true;
