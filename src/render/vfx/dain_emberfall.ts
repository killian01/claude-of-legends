// Emberfall built in Blender (scripts/build_dain_effects.py): a torn boulder
// of cinder falls over the fuse in its own fire, and where it lands the ground
// breaks: a gout of flame over the stunning heart, a wall of it thrown out to
// the rim, three crowns of molten splinters torn up inner first, the comet's
// rock flung out, and the ground burnt from the heart to the rim. Authored in
// world units at the sim's radius (6, the stunning heart 2.2), so what bursts
// is what hits. The simulation owns the zone, its fuse and damage; this is
// visual only.
import * as THREE from 'three';
import { emberfallTemplate, setOpacity } from './dain_fx';
import { cinderPart, heatRock } from './dain_guard';
import { ramp, setMorphPose } from './sylra_fx';
import type { VfxSystem } from './system';

// The file's own numbers, held to the sim's by tests/dain_effects.test.ts.
export const EMBERFALL_AUTHORED_RADIUS = 6;
export const EMBERFALL_POSES = { flame: 4, spikes: 4, column: 8, shards: 6 } as const;
// The whole eruption, in ms: the spikes stand over a second, then sink, so
// the fight they ring is seen again. The burnt ground cools on after it.
export const ERUPTION_MS = 2000;
export const GROUND_MS = 5200;
const FPS = 24;
const MAGMA = 0xff8a2a;
const COMET_LICK_MS = 380;
// The comet comes in from +X high up (the zone's fall); its tail leans back
// along that path.
const COMET_LEAN = -Math.atan2(9, 42);

const part = (name: string, kind: 'flame' | 'rock' | 'ground') =>
  cinderPart(emberfallTemplate(), name, kind);

// The comet riding the zone's falling rock, leaned along the fall: the
// boulder turns about its own tail while its fire licks past it. Undefined
// until the file is in (the zone keeps its plain rock then).
export interface EmberfallComet {
  root: THREE.Group;
  tick(ageMs: number): void;
}
export function buildEmberfallComet(): EmberfallComet | undefined {
  const rock = part('Dain_Comet', 'rock');
  const flame = part('Dain_CometFlame', 'flame');
  if (!rock || !flame) return undefined;
  const root = new THREE.Group();
  root.name = 'Dain_EmberfallComet';
  root.rotation.z = COMET_LEAN;
  root.add(rock, flame);
  return {
    root,
    tick(ageMs) {
      rock.rotation.y = ageMs * 0.0055;
      flame.rotation.y = -ageMs * 0.0016;
      setMorphPose(flame, ((ageMs % COMET_LICK_MS) / COMET_LICK_MS) * EMBERFALL_POSES.flame);
      // Hotter the nearer it comes.
      heatRock(rock, 0.15 + 0.5 * Math.min(1, ageMs / 1300));
    },
  };
}

// Where the eruption stands at a moment of its life, as poses and scales:
// pure, so a test can hold its beats.
export function eruptionAt(ageMs: number): {
  spikes: number;
  heat: number;
  sink: number;
  column: number;
  columnOpacity: number;
  shards: number;
  shardsOpacity: number;
} {
  const frame = (ageMs * FPS) / 1000;
  const thrown = Math.min(1, frame / 24);
  return {
    // The splinters tear up within a quarter second, the heart's crown first.
    spikes: Math.min(EMBERFALL_POSES.spikes, (frame / 6) * EMBERFALL_POSES.spikes),
    heat: 0.6 * (1 - ramp(frame, 3, 12)),
    sink: Math.max(0, 1 - ramp(frame, 30, 14)),
    column: EMBERFALL_POSES.column * (1 - (1 - Math.min(1, frame / 22)) ** 1.7),
    columnOpacity: 1 - ramp(frame, 9, 9),
    shards: EMBERFALL_POSES.shards * thrown,
    shardsOpacity: 1 - ramp(frame, 20, 4),
  };
}

// The burnt ground: hot at once, cooling long after the splinters are gone.
export function groundAt(ageMs: number): number {
  const fall = 1 - Math.max(0, (ageMs - 1800) / (GROUND_MS - 1800));
  return Math.max(0, Math.min(1, ageMs / 70) * fall);
}

// The impact, at the radius the sim gives the zone, over the flash, waves,
// embers and shake the catalog fires beside it.
export function emberfallEruption(fx: VfxSystem, x: number, z: number, radius: number): void {
  const spikes = part('Dain_Spikes', 'rock');
  const column = part('Dain_Column', 'flame');
  const shards = part('Dain_Shards', 'rock');
  const ground = part('Dain_Crater', 'ground');
  if (!spikes || !column || !shards || !ground) return;
  const at = (name: string, lift: number, ...parts: THREE.Object3D[]) => {
    const model = new THREE.Group();
    model.name = name;
    model.position.set(x, fx.groundAt(x, z) + lift, z);
    model.scale.setScalar(radius / EMBERFALL_AUTHORED_RADIUS);
    model.add(...parts);
    return model;
  };
  fx.timed.attach(
    at('Dain_EmberfallEruption', 0, spikes, column, shards),
    ERUPTION_MS,
    (age: number) => {
      const now = eruptionAt(age);
      setMorphPose(spikes, now.spikes);
      heatRock(spikes, now.heat);
      // Sunk back into the ground whole, never flattened onto it.
      spikes.position.y = -4.4 * (1 - now.sink);
      spikes.visible = now.sink > 0.02;
      setMorphPose(column, now.column);
      setOpacity(column, now.columnOpacity);
      column.visible = now.columnOpacity > 0.01;
      setMorphPose(shards, now.shards);
      setOpacity(shards, now.shardsOpacity);
      heatRock(shards, 1 - now.shards / EMBERFALL_POSES.shards);
      shards.visible = now.shardsOpacity > 0.01;
    },
  );
  fx.timed.attach(at('Dain_EmberfallGround', 0.05, ground), GROUND_MS, (age) =>
    setOpacity(ground, groundAt(age)),
  );
  // What stays after it: embers rising off the burnt ground.
  for (let i = 0; i < 9; i++) {
    fx.schedule(250 + i * 320, () =>
      fx.sparkBurst(x, fx.groundAt(x, z) + 0.4, z, MAGMA, 6, 3.4, {
        life: 0.9,
        size: 0.35,
        gravity: -2,
      }),
    );
  }
}
