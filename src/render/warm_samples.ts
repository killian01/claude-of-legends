// One of everything a fight can put on the map, built off screen so its
// shader programs link before it first appears (program_warmup.ts links
// what the stage holds at its start; program_keeper.ts keeps every program
// once linked). Without it, the first cast of each spell, the first Rising
// and the first champion of each kind seen link their programs in the
// frame they appear: a stall of a second or more on a phone, mid-fight.
// The samples go into a scene of their own with a VFX system of its own,
// are compiled against the match's scene (its lights, its fog) and then
// released: nothing of them is ever drawn.

import * as THREE from 'three';
import type { CampKind } from '../sim/content/camps';
import type { CreatureId } from '../sim/content/rings';
import type { SchoolColors, SpellVisual } from './vfx/catalog';
import type { VfxSystem } from './vfx/system';

// A sample's colors: what the color is does not change the program.
const SAMPLE_COLORS: SchoolColors = { main: 0x9a6cf0, glow: 0xcdb2ff };
const RADIUS = 3;
// The ages a zone is ticked at: its opening, its middle and its fade, each
// of which can set its materials apart (a layer turned see-through), so
// each is compiled.
const ZONE_AGES_MS = [0, 600, 2400] as const;

// Runs one hook, a failure kept to itself: a sample that cannot be built
// only leaves its programs to link when the real thing first shows.
function tryHook(run: () => void): void {
  try {
    run();
  } catch {
    // The warm-up is a nicety; the match goes on without it.
  }
}

// Builds every piece of one spell's art: its projectile, its zone (a foe's
// and a friend's, ticked through its life), its shield and every burst it
// fires into `fx`. `add` puts a built object in the samples' scene;
// `settle` compiles what stands, after each age of a zone.
export function sampleSpellArt(
  vis: SpellVisual,
  fx: VfxSystem,
  add: (object: THREE.Object3D) => void,
  settle: () => void = () => undefined,
): void {
  const c = SAMPLE_COLORS;
  tryHook(() => {
    if (!vis.projectile) return;
    const holder = vis.projectile(0.5, c);
    add(holder);
    vis.projectileTick?.(fx, 0, 0, 16, c, 0, holder);
  });
  for (const hostile of [true, false]) {
    tryHook(() => {
      if (!vis.zone) return;
      const holder = vis.zone(RADIUS, c, hostile);
      add(holder);
      for (const age of ZONE_AGES_MS) {
        vis.zoneTick?.(fx, holder, 0, 0, RADIUS, age, c, 16);
        settle();
      }
    });
  }
  tryHook(() => {
    if (!vis.shield) return;
    const holder = vis.shield();
    add(holder);
    vis.shieldTick?.(holder, 300, 1500);
  });
  tryHook(() => vis.impact?.(fx, 0, 0, c));
  tryHook(() => vis.castFx?.(fx, 0, 0, 0, 1, c, 0, 0));
  tryHook(() => vis.trade?.(fx, 0, 0, 0, 5));
  tryHook(() => vis.detonate?.(fx, 0, 0, RADIUS, c));
  tryHook(() => vis.windupTick?.(fx, 0, 0, 0.5, c, 16));
  tryHook(() => vis.release?.(fx, 0, 0, 2, 2, c));
  tryHook(() => vis.shieldEnd?.(fx, 0, 0));
}

// The bodies a match can show besides its champions, as the renderer's
// unit builder reads them: each Rising and its Ascendant, the Warden, each
// camp, and on the Star Orchard each kind of minion.
export interface WarmBody {
  kind: 'creature' | 'warden' | 'camp' | 'minion';
  creatureId?: CreatureId;
  ascendant?: boolean;
  campKind?: CampKind;
  // What tells a minion's kind (minion_shapes.ts).
  radius?: number;
  stats?: { attackRange: number };
}

export const WARM_BODIES: readonly WarmBody[] = [
  { kind: 'creature', creatureId: 'pyrefang' },
  { kind: 'creature', creatureId: 'pyrefang', ascendant: true },
  { kind: 'creature', creatureId: 'voidmaul' },
  { kind: 'creature', creatureId: 'voidmaul', ascendant: true },
  { kind: 'warden' },
  { kind: 'camp', campKind: 'spinecrest' },
  { kind: 'camp', campKind: 'brackenlings' },
  { kind: 'camp', campKind: 'barkmaw' },
];

// The melee minion, the siege, the caster and the Vanguard.
export const WARM_MINIONS: readonly WarmBody[] = [
  { kind: 'minion', radius: 0.5, stats: { attackRange: 1.5 } },
  { kind: 'minion', radius: 0.5, stats: { attackRange: 4 } },
  { kind: 'minion', radius: 0.5, stats: { attackRange: 7 } },
  { kind: 'minion', radius: 0.8, stats: { attackRange: 1.5 } },
];

// The part of the catalog a match of known champions can draw: the spells
// of those `playing`, and what is no champion's (a snowball).
export function spellsOf(
  catalog: Readonly<Record<string, SpellVisual>>,
  champions: readonly string[],
  playing: readonly string[],
): Record<string, SpellVisual> {
  const owner = (key: string): string => key.slice(0, Math.max(0, key.indexOf('_')));
  return Object.fromEntries(
    Object.entries(catalog).filter(
      ([key]) => !champions.includes(owner(key)) || playing.includes(owner(key)),
    ),
  );
}

// A creature's art drawn outside the spell catalog, built for a sample:
// the Voidmaul's slam and crush with their stones, its rift and the rift's
// burst (voidmaul_warm.ts). `age` moves it to a later beat of its life.
export interface WarmArt {
  root: THREE.Object3D;
  age(seconds: number): void;
  dispose(): void;
}

// The beats an art sample is compiled at, after its start: the contact's
// flash and the stones in the air, then the scar and the stones landed.
export const WARM_ART_AGES_S = [0.15, 2.4] as const;

// One sample of the warm-up, as the files it waits for are looked up: a
// champion, a body, a creature's art by its name (voidmaul_slam), or a
// spell's art by its catalog key (the champion's id, then the spell's key:
// sylra_Q).
export type WarmSample =
  | { kind: 'champion'; id: string }
  | { kind: 'body'; body: WarmBody }
  | { kind: 'art'; id: string }
  | { kind: 'spell'; id: string };

// The files a sample can wait for: the Pyrefang's and the Voidmaul's
// rigged models, which a live one swaps in, and the authored effect files
// of the champions whose spells are drawn from them, by champion.
export interface WarmFiles {
  pyrefang(): Promise<unknown>;
  voidmaul(): Promise<unknown>;
  effects: Readonly<Record<string, () => Promise<unknown>>>;
}

// What a sample waits for before it is built, null when it needs no file:
// a Pyrefang's or a Voidmaul's body waits for its model and a spell for its
// champion's effect files, while the champions, every other body and the
// creatures' art (drawn from no file) need none.
export function filesFor(sample: WarmSample, files: WarmFiles): Promise<unknown> | null {
  if (sample.kind === 'body') {
    const creature = sample.body.creatureId;
    if (creature === 'pyrefang') return files.pyrefang();
    if (creature === 'voidmaul') return files.voidmaul();
    return null;
  }
  if (sample.kind === 'spell') {
    const owner = sample.id.slice(0, sample.id.indexOf('_'));
    return Object.hasOwn(files.effects, owner) ? (files.effects[owner]?.() ?? null) : null;
  }
  return null;
}

// One step of the warm-up: what it builds, and the files it waits for
// first (none when absent).
export interface WarmStep {
  run(): void;
  waits?: Promise<unknown> | null;
}

// Runs the steps one at a time, waiting on `next` between them, so no
// single frame pays for the whole warm-up; stops early once `stop` says so
// (the match went). A step whose files are still on their way is passed
// over for the next ones and runs once they land, loaded or failed (its
// sample is then built the way the match would draw it without them).
// While every step left is waiting, `idle` paces the wait, so a match gone
// in the meantime is still seen.
export async function runSteps(
  steps: readonly WarmStep[],
  next: () => Promise<void>,
  stop: () => boolean,
  idle: () => Promise<void>,
): Promise<number> {
  const queue = steps.map((step) => {
    const entry = { step, ready: !step.waits, landed: Promise.resolve() };
    if (step.waits) {
      const land = (): void => {
        entry.ready = true;
      };
      entry.landed = step.waits.then(land, land);
    }
    return entry;
  });
  let ran = 0;
  while (queue.length > 0) {
    if (stop()) break;
    const at = queue.findIndex((entry) => entry.ready);
    if (at < 0) {
      await Promise.race([...queue.map((entry) => entry.landed), idle()]);
      continue;
    }
    const [entry] = queue.splice(at, 1);
    if (entry) tryHook(() => entry.step.run());
    ran++;
    await next();
  }
  return ran;
}

// What the warm-up needs of the renderer: its compile (bent on the planet,
// then linked against the match's scene, then kept), its unit and champion
// builders, the champions and the bodies the match can show, the creatures' art and the spells' art to sample, a VFX system
// for the samples' scene, the files the samples wait for, the pause between
// steps and the pause while every step left waits for its files, and
// whether the match is gone. `hold` (shader_hold.ts) hands back the
// stand-ins that keep a sample's hand-written shaders linked after it is
// released: compiled with the sample, then left out of the scene and
// never disposed.
export interface FightWarmHost {
  compile(scene: THREE.Scene): void;
  body(body: WarmBody): THREE.Object3D | null;
  champion(id: string): { root: THREE.Object3D; dispose(): void } | null;
  championIds: readonly string[];
  bodies: readonly WarmBody[];
  art: Readonly<Record<string, () => WarmArt | null>>;
  catalog: Readonly<Record<string, SpellVisual>>;
  hold?(root: THREE.Object3D): THREE.Object3D[];
  makeFx(scene: THREE.Scene): VfxSystem;
  files: WarmFiles;
  next(): Promise<void>;
  idle(): Promise<void>;
  gone(): boolean;
}

// The ages a sample's bursts are compiled at again, once their delayed
// beats have fired and their timed pieces have moved on.
const LATER_MS = 450;

// Builds, compiles and releases every sample, one champion, one body or
// one spell a step, each as soon as the files it needs are in: nothing
// waits for a file it does not draw from. Returns how many steps ran.
export async function warmFights(host: FightWarmHost): Promise<number> {
  if (host.gone()) return 0;
  const scene = new THREE.Scene();
  const fx = host.makeFx(scene);
  // The samples' own lights would count as more lights than the match
  // has: hidden, the programs see the match's.
  for (const light of fx.pooledLights()) light.visible = false;
  const steps: WarmStep[] = [];
  // A step builds its samples through `add`, and hands `after` whatever
  // must be let go once they are released.
  type Build = (add: (o: THREE.Object3D) => void, after: (release: () => void) => void) => void;
  const step = (sample: WarmSample, build: Build): void => {
    steps.push({
      waits: filesFor(sample, host.files),
      run: () => {
        const built: THREE.Object3D[] = [];
        const held: THREE.Object3D[] = [];
        const releases: (() => void)[] = [];
        try {
          build(
            (o) => {
              built.push(o);
              scene.add(o);
              for (const standIn of host.hold?.(o) ?? []) {
                held.push(standIn);
                scene.add(standIn);
              }
            },
            (release) => releases.push(release),
          );
          host.compile(scene);
          fx.update(performance.now() + LATER_MS, 16, new THREE.Vector3(0, -1, 0));
          host.compile(scene);
        } finally {
          fx.timed.dispose();
          for (const o of built) {
            scene.remove(o);
            releaseMaterials(o);
          }
          // Out of the scene, never disposed: they keep their programs.
          for (const standIn of held) scene.remove(standIn);
          for (const release of releases) release();
        }
      },
    });
  };
  // The champions first, the first thing a landing meets, then the bodies,
  // then the creatures' art, then the spells.
  for (const id of host.championIds) {
    step({ kind: 'champion', id }, (add, after) => {
      const cv = host.champion(id);
      if (!cv) return;
      add(cv.root);
      after(() => cv.dispose());
    });
  }
  for (const body of host.bodies) {
    step({ kind: 'body', body }, (add) => {
      const built = host.body(body);
      if (built) add(built);
    });
  }
  for (const [id, make] of Object.entries(host.art)) {
    step({ kind: 'art', id }, (add, after) => {
      const art = make();
      if (!art) return;
      add(art.root);
      // Each of its later beats compiled as it stands; the step compiles
      // it once more after.
      for (const age of WARM_ART_AGES_S) {
        art.age(age);
        host.compile(scene);
      }
      after(() => art.dispose());
    });
  }
  for (const [id, vis] of Object.entries(host.catalog)) {
    step({ kind: 'spell', id }, (add) => sampleSpellArt(vis, fx, add, () => host.compile(scene)));
  }
  return runSteps(steps, host.next, host.gone, host.idle);
}

// Disposes the materials under a sample; its geometry and textures may be
// shared with what the match draws (templates, atlases) and were never
// sent to the GPU by a compile, so they are left to the collector.
function releaseMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const material of Array.isArray(m) ? m : [m]) material.dispose();
  });
}

// The pictures the materials under `root` read, each once: the warm-up
// sends them to the GPU with their programs, so the first champion or
// Rising of a kind seen does not upload its pictures in that frame.
export function texturesOf(root: THREE.Object3D): THREE.Texture[] {
  const out = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const material of Array.isArray(m) ? m : [m]) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) out.add(value);
      }
    }
  });
  return [...out];
}

// The pause between steps: a frame is let go only once `budgetMs` of it
// has gone into the warm-up, so several light steps share a frame and a
// heavy one has its frame to itself.
export function sliced(
  budgetMs: number,
  now: () => number,
  nextFrame: () => Promise<void>,
): () => Promise<void> {
  let from = now();
  return async () => {
    if (now() - from < budgetMs) return;
    await nextFrame();
    from = now();
  };
}
