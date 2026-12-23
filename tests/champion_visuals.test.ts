// The champion visual contract: every roster champion has a rigged-GLB def,
// and every name the manifest speaks (clips, meshes, materials, bones) exists
// inside the shipped GLB file. A renamed node in a re-exported asset fails
// SILENTLY at runtime (the fail-soft path just keeps the procedural figure or
// drops a prop), so this test is where such a drift becomes loud.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RUN_SPEED, desiredBaseState, runTimeScale } from '../src/render/champions/anim';
import { ALL_CHAMPION_VISUALS, CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { pinTrackToFirstKey } from '../src/render/champions/tracks';
import { CHAMPIONS, championDef, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';
import { bodies } from './body_defs';

interface GlbMeta {
  animations: string[];
  nodes: string[];
  meshes: string[];
  meshNodes: string[];
  materials: string[];
}

// A GLB is a 12-byte header then chunks; the first chunk is the glTF JSON.
function readGlbMeta(publicUrl: string): GlbMeta {
  const path = fileURLToPath(new URL(`../public${publicUrl}`, import.meta.url));
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    animations?: { name?: string }[];
    nodes?: { name?: string; mesh?: number }[];
    meshes?: { name?: string }[];
    materials?: { name?: string }[];
  };
  const names = (list?: { name?: string }[]): string[] =>
    (list ?? []).map((x) => x.name).filter((n): n is string => typeof n === 'string');
  return {
    animations: names(json.animations),
    nodes: names(json.nodes),
    meshes: names(json.meshes),
    // GLTFLoader names the instance after its node. Three nocked arrows
    // can share one mesh and still receive individual skin accents.
    meshNodes: names(
      json.nodes
        ?.filter((n) => n.mesh !== undefined)
        .map((n) => ({
          name: n.name ?? json.meshes?.[n.mesh!]?.name,
        })),
    ),
    materials: names(json.materials),
  };
}

// GLTFLoader sanitizes node names at load ("handslot.r" becomes
// "handslotr"); the runtime tries both spellings, so the contract accepts
// either.
function hasNode(meta: GlbMeta, name: string): boolean {
  const wanted = name.replace(/[^\w-]/g, '');
  return meta.nodes.some((n) => n === name || n.replace(/[^\w-]/g, '') === wanted);
}

describe('champion visual manifest', () => {
  it('covers exactly the roster', () => {
    expect(Object.keys(CHAMPION_VISUALS).sort()).toEqual(Object.keys(CHAMPIONS).sort());
  });

  it('holds a def for every champion behind the release switch, kept out of the preload', () => {
    // Sabran's body is still being made: drawn as the bare shapes till then.
    const bodiless = ['sabran'];
    const all = { ...CHAMPIONS, ...UNRELEASED_CHAMPIONS };
    const drawn = Object.keys(all).filter(
      (id) => !bodiless.includes(id) || ALL_CHAMPION_VISUALS[id],
    );
    expect(Object.keys(ALL_CHAMPION_VISUALS).sort()).toEqual(drawn.sort());
    for (const id of Object.keys(UNRELEASED_CHAMPIONS))
      expect(CHAMPION_VISUALS[id]).toBeUndefined();
  });

  for (const [championId, def] of Object.entries(bodies)) {
    describe(championId, () => {
      const meta = readGlbMeta(def.url);

      it('names only clips the GLB ships', () => {
        for (const clip of [
          ...Object.values(def.clips),
          ...Object.values(def.spellClips ?? {}),
          ...(def.knockClips ?? []),
          ...(def.inPlaceClips ?? []),
        ]) {
          expect(meta.animations, `clip ${clip}`).toContain(clip);
        }
      });

      it('names only meshes and materials the GLB ships', () => {
        for (const name of def.hide ?? []) {
          expect(meta.nodes, `hidden node ${name}`).toContain(name);
        }
        for (const name of [...(def.teamMeshes ?? []), ...(def.accentGlowMeshes ?? [])]) {
          expect(meta.meshNodes, `mesh node ${name}`).toContain(name);
        }
        for (const name of Object.keys(def.recolor ?? {})) {
          expect(meta.materials, `material ${name}`).toContain(name);
        }
      });

      it('hangs props on bones the rig has', () => {
        for (const prop of def.props ?? []) {
          expect(hasNode(meta, prop.bone), `bone ${prop.bone}`).toBe(true);
          if (prop.stowed) {
            expect(hasNode(meta, prop.stowed.bone), `stowed bone ${prop.stowed.bone}`).toBe(true);
          }
          // A GLB prop must ship; readGlbMeta throws when the file is absent.
          if (prop.url) expect(readGlbMeta(prop.url).meshes.length).toBeGreaterThan(0);
        }
      });

      it('keeps the silhouette numbers sane', () => {
        expect(def.height).toBeGreaterThan(0);
        expect(def.barY).toBeGreaterThan(def.height);
        if (def.runSpeed !== undefined) expect(def.runSpeed).toBeGreaterThan(0);
        if (def.portrait?.time !== undefined) {
          expect(def.portrait.time).toBeGreaterThanOrEqual(0);
          expect(def.portrait.time).toBeLessThanOrEqual(1);
        }
        if (def.portrait?.zoom !== undefined) expect(def.portrait.zoom).toBeGreaterThan(0);
      });
    });
  }
});

// The bodies made for the game, each a file named for its champion
// (CREDITS.md; docs/sylra-model.md, docs/elowen-model.md, docs/ysmer-model.md,
// docs/dain-model.md, docs/design/own-bodies.md). A champion joins this list when it gets one and
// gives it up only for a better body of its own; the free packs it replaced
// never come back.
const PAINTED_BODIES = ['fenn', 'ostrand', 'nisk', 'torv', 'maera', 'rhoka'];
const OWN_BODIES = [
  'sabran',
  'korrath',
  'vesk',
  'sylra',
  'elowen',
  'ysmer',
  'dain',
  'ashvyn',
  ...PAINTED_BODIES,
] as const;
const PACK_BODIES = ['knight', 'barbarian', 'mage', 'rogue_hooded', 'skeleton_rogue'];

describe('the bodies made for the game', () => {
  it('stay on their own file, at a body weight, with the clips the manifest plays', () => {
    for (const id of OWN_BODIES) {
      const def = bodies[id];
      expect(def?.url, id).toBe(`/models/champions/${id}.glb`);
      if (!def) continue;
      const path = fileURLToPath(new URL(`../public${def.url}`, import.meta.url));
      const bytes = statSync(path).size;
      // Colour is stored per vertex on these bodies, with no atlas.
      if (PAINTED_BODIES.includes(id)) {
        expect(bytes, id).toBeGreaterThan(100_000);
        expect(bytes, id).toBeLessThan(1_000_000);
        expect(readGlbMeta(def.url).meshes.sort()).toEqual(['BodyPaint', 'Mantle']);
      } else expect(bytes, id).toBeGreaterThan(1_000_000);
      expect(bytes, id).toBeLessThan(6_000_000);
      const meta = readGlbMeta(def.url);
      for (const clip of Object.values(def.clips)) expect(meta.animations, id).toContain(clip);
    }
  });

  it('play their travel clip inside the renderer pace range at their move speed', () => {
    // runSpeed is the ground speed at which the clip's planted foot stays on
    // its mark (measured by the build, docs/dain-model.md). At the
    // champion's plain move speed the renderer must play the clip at that
    // ratio, inside its stretch, or the feet slide (a sprint under a walk).
    for (const id of OWN_BODIES) {
      const moveSpeed = championDef(id)?.base.moveSpeed ?? (id === 'sabran' ? 3.65 : undefined);
      // A def without one plays at the renderer's default (Elowen floats).
      const runSpeed = bodies[id]?.runSpeed ?? DEFAULT_RUN_SPEED;
      expect(moveSpeed, id).toBeDefined();
      if (moveSpeed === undefined) continue;
      const pace = moveSpeed / runSpeed;
      expect(runTimeScale(moveSpeed, runSpeed), id).toBeCloseTo(pace, 6);
    }
  });

  it('stand as grown champions unless their design keeps them small', () => {
    // A body made for the game takes its height from its design, never from
    // the body it replaces: a pack body stood near 2, a grown made body near 4.
    // A champion whose design keeps it small is named here with its reason.
    // Painted and textured bodies share the same scale.
    const SMALL_BY_DESIGN: Readonly<Record<string, string>> = {
      nisk: 'a small, quick prankster of the brush',
      maera: 'a small winged water spirit riding a swell',
      rhoka: 'a low raptor, 5.77 from snout to tail at a crest height of 2.45',
      vesk: 'a goblin artillerist lugging a rifle taller than he is',
    };
    const GROWN = 3.3;
    for (const id of Object.keys(CHAMPIONS)) {
      if (id === 'fenn') continue; // Waiting for its own body.
      if (id === 'ostrand') {
        expect(ALL_CHAMPION_VISUALS.ostrand!.height).toBeGreaterThan(
          ALL_CHAMPION_VISUALS.ysmer!.height,
        );
        expect(ALL_CHAMPION_VISUALS.ostrand!.height).toBeLessThan(
          ALL_CHAMPION_VISUALS.dain!.height,
        );
      }
      const height = ALL_CHAMPION_VISUALS[id]?.height ?? 0;
      if (id in SMALL_BY_DESIGN) expect(height, id).toBeLessThan(GROWN);
      else expect(height, id).toBeGreaterThanOrEqual(GROWN);
    }
  });

  it('keeps the Bulwark tallest and Stonehorn above the grown fighters', () => {
    const { korrath, torv, elowen, sylra } = ALL_CHAMPION_VISUALS;
    for (const [id, body] of Object.entries(ALL_CHAMPION_VISUALS)) {
      if (id !== 'korrath') expect.soft(korrath!.height, id).toBeGreaterThan(body.height);
    }
    expect.soft(torv!.height).toBeGreaterThan(elowen!.height);
    expect(torv!.height).toBeLessThan(sylra!.height);
  });

  it('never fall back to a pack body', () => {
    for (const id of OWN_BODIES) {
      const url = bodies[id]?.url ?? '';
      for (const pack of PACK_BODIES) expect(url, id).not.toContain(`/${pack}.glb`);
    }
  });
});

describe('the rifle report', () => {
  it('belongs to the model with a gun, not to every champion with a muzzle', () => {
    // The renderer reads `firearm` for the auto's sound: a muzzle is only
    // where a projectile leaves (Sylra's staff tip has one, and she whips
    // air like the rest of the casters).
    expect(CHAMPION_VISUALS.vesk?.firearm).toBe(true);
    for (const [id, def] of Object.entries(CHAMPION_VISUALS)) {
      if (id !== 'vesk') expect(def.firearm, `${id} carries no gun`).toBeUndefined();
    }
    expect(CHAMPION_VISUALS.sylra?.muzzle).toBeDefined();
  });
});

describe('pinTrackToFirstKey', () => {
  it('pins every later key to the first, removing baked root travel', () => {
    const values = [1, 2, 3, 10, 20, 30, 100, 200, 300];
    pinTrackToFirstKey(values);
    expect(values).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3]);
  });
});

describe('champion base state selection', () => {
  it('prioritizes death over everything', () => {
    expect(desiredBaseState({ moving: true, windingUp: true, dead: true })).toBe('dead');
  });
  it('holds the windup loop even while drifting', () => {
    expect(desiredBaseState({ moving: true, windingUp: true, dead: false })).toBe('windup');
  });
  it('runs when moving, idles at rest', () => {
    expect(desiredBaseState({ moving: true, windingUp: false, dead: false })).toBe('run');
    expect(desiredBaseState({ moving: false, windingUp: false, dead: false })).toBe('idle');
  });
});
