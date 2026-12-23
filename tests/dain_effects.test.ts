// Dain's spells built in Blender. Emberfall (scripts/build_dain_effects.py)
// and Blazing Jab (scripts/build_dain_jab.py): each file carries the parts
// dain_fx.ts looks up, at the sim's own numbers, and the beats run in order
// and end inside their life.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EFFECT_FILES } from '../src/render/champions/warm_files';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import {
  buildEmberfallComet,
  EMBERFALL_AUTHORED_RADIUS,
  EMBERFALL_POSES,
  ERUPTION_MS,
  eruptionAt,
  GROUND_MS,
  groundAt,
} from '../src/render/vfx/dain_emberfall';
import {
  BELL_AHEAD,
  BLAZING_JAB_FILE,
  burstAt,
  EMBERFALL_FILE,
  furrowGlow,
  JAB_BURST_POSES,
  JAB_REACH,
  JAB_SPEED,
  jabAfterStop,
  RAM_AHEAD,
  ramAhead,
  rideOver,
} from '../src/render/vfx/dain_fx';
import { DAIN } from '../src/sim/content/champions/dain';

interface Glb {
  nodes: { name: string; extras?: Record<string, unknown>; mesh?: number; children?: number[] }[];
  meshes: {
    primitives: {
      attributes: { POSITION: number };
      targets?: { POSITION: number }[];
      indices?: number;
    }[];
  }[];
  accessors: { min?: number[]; max?: number[]; count?: number; type?: string }[];
}

function readGlb(): Glb {
  const path = fileURLToPath(
    new URL(`../public/models/effects/${EMBERFALL_FILE}`, import.meta.url),
  );
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Glb;
}

describe('the Emberfall file', () => {
  const glb = readGlb();
  const node = (name: string) => glb.nodes.find((n) => n.name === name);
  const poses = (name: string) => {
    const mesh = node(name)?.mesh;
    return mesh === undefined ? -1 : (glb.meshes[mesh]?.primitives[0]?.targets?.length ?? 0);
  };

  it('ships the comet, its fire, the crater, the spikes, the column and the shards', () => {
    const kinds = glb.nodes.map((n) => `${n.name}:${String(n.extras?.effectKind)}`).sort();
    expect(kinds).toEqual([
      'Dain_Column:column',
      'Dain_Comet:comet',
      'Dain_CometFlame:flame',
      'Dain_Crater:crater',
      'Dain_Shards:shards',
      'Dain_Spikes:spikes',
    ]);
  });

  it('carries one pose per key the runtime plays', () => {
    expect(poses('Dain_CometFlame')).toBe(EMBERFALL_POSES.flame + 1);
    expect(poses('Dain_Spikes')).toBe(EMBERFALL_POSES.spikes + 1);
    expect(poses('Dain_Column')).toBe(EMBERFALL_POSES.column + 1);
    expect(poses('Dain_Shards')).toBe(EMBERFALL_POSES.shards + 1);
  });

  it('is made: every part painted, the rock textured, six draws inside its share', () => {
    const made = glb as Glb & { images?: unknown[] };
    const prims = made.meshes.flatMap((m) => m.primitives);
    expect(prims).toHaveLength(6);
    for (const p of prims) expect(p.attributes).toHaveProperty('COLOR_0');
    for (const rock of ['Dain_Comet', 'Dain_Spikes', 'Dain_Shards'])
      expect(made.meshes[node(rock)?.mesh ?? -1]?.primitives[0]?.attributes).toHaveProperty(
        'TEXCOORD_0',
      );
    expect(made.images).toHaveLength(1);
    const triangles = prims.reduce(
      (n, p) => n + (made.accessors[p.indices ?? -1]?.count ?? 0) / 3,
      0,
    );
    expect(triangles).toBeGreaterThan(10_000);
    expect(triangles).toBeLessThan(18_000);
    expect(
      statSync(
        fileURLToPath(new URL(`../public/models/effects/${EMBERFALL_FILE}`, import.meta.url)),
      ).size,
    ).toBeLessThan(1_300_000);
  });

  it('is authored at the radius the sim gives Emberfall', () => {
    const spec = DAIN.abilities.R.spec;
    expect(spec.kind).toBe('zone');
    if (spec.kind !== 'zone') return;
    expect(spec.radius).toBe(EMBERFALL_AUTHORED_RADIUS);
    // The outer crown of spikes stands inside the rim, near it, in the file.
    const mesh = glb.meshes[node('Dain_Spikes')?.mesh ?? -1];
    const reach = (mesh?.primitives ?? []).map((p) => {
      const a = glb.accessors[p.attributes.POSITION];
      return Math.max(...(a?.max ?? [0]).map(Math.abs), ...(a?.min ?? [0]).map(Math.abs));
    });
    expect(Math.max(...reach)).toBeGreaterThan(EMBERFALL_AUTHORED_RADIUS * 0.8);
    expect(Math.max(...reach)).toBeLessThanOrEqual(EMBERFALL_AUTHORED_RADIUS);
  });

  it('is the file dain_fx.ts loads', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../src/render/vfx/dain_fx.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toContain(`load('${EMBERFALL_FILE}')`);
  });

  it('is warmed with the other authored spells', () => {
    expect(EFFECT_FILES).toContain(EMBERFALL_FILE);
  });
});

describe('the Emberfall eruption', () => {
  it('tears the spikes up within a quarter second and keeps them a while', () => {
    expect(eruptionAt(0).spikes).toBe(0);
    expect(eruptionAt(250).spikes).toBe(EMBERFALL_POSES.spikes);
    expect(eruptionAt(1200).sink).toBe(1);
    expect(eruptionAt(ERUPTION_MS).sink).toBeLessThan(0.05);
  });

  it('throws the shards and burns the column out before it ends', () => {
    expect(eruptionAt(0).shardsOpacity).toBe(1);
    expect(eruptionAt(1000).shards).toBe(EMBERFALL_POSES.shards);
    expect(eruptionAt(1000).shardsOpacity).toBeLessThan(0.01);
    expect(eruptionAt(0).columnOpacity).toBe(1);
    expect(eruptionAt(1000).columnOpacity).toBeLessThan(0.01);
    // The rock is cool again while it still stands.
    expect(eruptionAt(700).heat).toBeLessThan(0.01);
  });

  it('keeps the ground burning on after the spikes are gone, then lets it go', () => {
    expect(GROUND_MS).toBeGreaterThan(ERUPTION_MS);
    expect(groundAt(0)).toBe(0);
    expect(groundAt(ERUPTION_MS)).toBeGreaterThan(0.8);
    expect(groundAt(GROUND_MS)).toBe(0);
  });

  it('falls as the plain rock until its file is in', () => {
    expect(buildEmberfallComet()).toBeUndefined();
    const zone = SPELL_VFX.dain_R?.zone?.(6, {} as never, false);
    const rock = zone?.userData.rock as { children: unknown[]; userData: object } | undefined;
    expect(rock?.children).toHaveLength(1);
    expect(rock?.userData).not.toHaveProperty('comet');
  });

  it('is fired by the catalog where the zone detonates', () => {
    expect(SPELL_VFX.dain_R?.detonate).toBeTypeOf('function');
    expect(SPELL_VFX.dain_R?.zone).toBeTypeOf('function');
  });
});

function readJab(): Glb {
  const path = fileURLToPath(
    new URL(`../public/models/effects/${BLAZING_JAB_FILE}`, import.meta.url),
  );
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Glb & {
    meshes: { primitives: { attributes: Record<string, number> }[] }[];
  };
}

describe('the Blazing Jab file', () => {
  const glb = readJab();
  const node = (name: string) => glb.nodes.find((n) => n.name === name);

  it('ships the ram, the trail, the furrow and the hit, tagged', () => {
    const kinds = glb.nodes.map((n) => `${n.name}:${String(n.extras?.effectKind)}`).sort();
    expect(kinds).toEqual([
      'Dain_JabBurst:burst',
      'Dain_JabFurrow:furrow',
      'Dain_JabRam:ram',
      'Dain_JabTrail:trail',
    ]);
  });

  it('opens the bell on what he struck, never metres out past it', () => {
    const full = glb as Glb & {
      meshes: {
        primitives: { attributes: { POSITION: number }; targets?: { POSITION: number }[] }[];
      }[];
    };
    const prim = full.meshes[node('Dain_JabBurst')?.mesh ?? -1]?.primitives[0];
    const base = glb.accessors[prim?.attributes.POSITION ?? -1]?.max?.[2] ?? 0;
    const grown = Math.max(
      ...(prim?.targets ?? []).map((t) => glb.accessors[t.POSITION]?.max?.[2] ?? 0),
    );
    // From where the sim stops him to the mouth of the bell at its fullest.
    expect(BELL_AHEAD + base + grown).toBeGreaterThan(2);
    expect(BELL_AHEAD + base + grown).toBeLessThan(3.6);
  });

  it('stays light: four draw calls, under 10,000 triangles and 350 KB', () => {
    const path = fileURLToPath(
      new URL(`../public/models/effects/${BLAZING_JAB_FILE}`, import.meta.url),
    );
    expect(statSync(path).size).toBeLessThan(350_000);
    const full = glb as Glb & {
      meshes: { primitives: { indices?: number }[] }[];
      accessors: { count: number }[];
    };
    const prims = full.meshes.flatMap((m) => m.primitives);
    expect(prims).toHaveLength(4);
    const triangles = prims.reduce(
      (n, p) => n + (full.accessors[p.indices ?? -1]?.count ?? 0) / 3,
      0,
    );
    expect(triangles).toBeGreaterThan(2000);
    expect(triangles).toBeLessThan(10_000);
  });

  it('chars the ground it crossed: the furrow paints alpha, the fire does not', () => {
    const full = glb as Glb & {
      meshes: { primitives: { attributes: Record<string, number> }[] }[];
      accessors: { type?: string }[];
    };
    const colourType = (name: string) => {
      const mesh = full.meshes[node(name)?.mesh ?? -1];
      return full.accessors[mesh?.primitives[0]?.attributes.COLOR_0 ?? -1]?.type;
    };
    expect(colourType('Dain_JabFurrow')).toBe('VEC4');
    expect(colourType('Dain_JabRam')).toBe('VEC3');
  });

  it('is painted: every part carries its fire as a colour attribute', () => {
    for (const n of glb.nodes) {
      const mesh = glb.meshes[n.mesh ?? -1] as
        | { primitives: { attributes: Record<string, number> }[] }
        | undefined;
      expect(mesh?.primitives[0]?.attributes.COLOR_0, n.name).toBeTypeOf('number');
    }
  });

  it('opens the hit through the poses the runtime plays', () => {
    for (const name of ['Dain_JabBurst']) {
      const mesh = node(name)?.mesh;
      const targets = glb.meshes[mesh ?? -1]?.primitives[0]?.targets?.length;
      expect(targets, name).toBe(JAB_BURST_POSES + 1);
    }
  });

  it('rides the dash the sim throws', () => {
    const spec = DAIN.abilities.Q.spec;
    expect(spec.kind).toBe('dash');
    if (spec.kind !== 'dash') return;
    expect(spec.range).toBe(JAB_REACH);
    expect(spec.speed).toBe(JAB_SPEED);
  });

  it('is loaded by dain_fx.ts and warmed with the other spells', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../src/render/vfx/dain_fx.ts', import.meta.url)),
      'utf8',
    );
    expect(src).toContain(`load('${BLAZING_JAB_FILE}')`);
    expect(EFFECT_FILES).toContain(BLAZING_JAB_FILE);
  });
});

describe('the Blazing Jab beats', () => {
  it('rides on between two ticks and stops once he stands still past a tick', () => {
    // The sim moves him every 50 ms; a frame drawn between ticks sees no move.
    expect(rideOver(120, 30)).toBe(false);
    expect(rideOver(300, 60)).toBe(false);
    expect(rideOver(300, 150)).toBe(true);
    // Never before the dash could have left, never past its whole reach.
    expect(rideOver(60, 60)).toBe(false);
    expect(rideOver((JAB_REACH / JAB_SPEED) * 1000 + 100, 0)).toBe(true);
  });

  it('keeps the ram and the trail whole while he runs, then lets them go', () => {
    expect(jabAfterStop(null)).toEqual({ ram: 1, trail: 1 });
    expect(jabAfterStop(200).ram).toBe(0);
    expect(jabAfterStop(200).trail).toBeGreaterThan(0);
    expect(jabAfterStop(600).trail).toBe(0);
  });

  it('opens the bell at once and spends it inside its life', () => {
    expect(burstAt(0).pose).toBe(0);
    expect(burstAt(350).pose).toBe(JAB_BURST_POSES);
    expect(burstAt(0).opacity).toBeGreaterThan(0.5);
    expect(burstAt(500).opacity).toBeLessThan(0.01);
  });

  it('keeps the furrow glowing a while, then gone', () => {
    expect(furrowGlow(0)).toBe(0);
    expect(furrowGlow(800)).toBe(1);
    expect(furrowGlow(1900)).toBe(1);
    expect(furrowGlow(3600)).toBe(0);
  });

  it('is fired by the catalog on the cast', () => {
    expect(SPELL_VFX.dain_Q?.castFx).toBeTypeOf('function');
  });
});

// Dain's own body (public/models/champions/dain.glb): the jab's gesture.
describe("Dain's Cast_Q gesture", () => {
  const path = fileURLToPath(new URL('../public/models/champions/dain.glb', import.meta.url));
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: { name?: string }[];
    animations: {
      name: string;
      samplers: { input: number; output: number }[];
      channels: { sampler: number; target: { node: number; path: string } }[];
    }[];
    accessors: { bufferView: number; byteOffset?: number; count: number; max?: number[] }[];
    bufferViews: { byteOffset?: number }[];
  };
  const bin = 20 + jsonLen + 8;
  const floats = (accessor: number, size: number): number[][] => {
    const a = json.accessors[accessor]!;
    const at = bin + (json.bufferViews[a.bufferView]?.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count }, (_, i) =>
      Array.from({ length: size }, (_, c) => buf.readFloatLE(at + (i * size + c) * 4)),
    );
  };
  const clip = json.animations.find((a) => a.name === 'Cast_Q');
  // The right upper arm's rotation at a frame of the clip (24 a second).
  const armAt = (frame: number): number[] => {
    const node = json.nodes.findIndex((n) => n.name === 'R_Upperarm');
    const channel = clip?.channels.find(
      (c) => c.target.node === node && c.target.path === 'rotation',
    );
    const sampler = clip?.samplers[channel?.sampler ?? -1];
    if (!sampler) throw new Error('no R_Upperarm rotation in Cast_Q');
    const times = floats(sampler.input, 1).map((t) => t[0]!);
    const i = times.findIndex((t) => Math.abs(t - frame / 24) < 1e-3);
    if (i < 0) throw new Error(`no key at frame ${frame}`);
    return floats(sampler.output, 4)[i]!;
  };
  const angle = (a: number[], b: number[]) =>
    2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, v, i) => sum + v * (b[i] ?? 0), 0))));

  it('holds the fist at full reach from the throw until after the dash has stopped', () => {
    // Thrown by frame 5 and still there at frame 13, past the whole dash
    // (JAB_REACH / JAB_SPEED) and the tick the page takes to see him stop.
    expect(13 / 24).toBeGreaterThan(JAB_REACH / JAB_SPEED + 0.11);
    expect(angle(armAt(5), armAt(13))).toBeLessThan(0.05);
    // And it is a throw: the arm out is far from where the clip starts.
    expect(angle(armAt(0), armAt(5))).toBeGreaterThan(0.5);
  });

  it('keeps the fire on the cocked fist until the throw, then ahead of the knuckles', () => {
    expect(ramAhead(0)).toBe(0);
    expect(ramAhead(40)).toBeLessThan(RAM_AHEAD);
    expect(ramAhead((2 / 24) * 1000)).toBe(RAM_AHEAD);
    expect(ramAhead(600)).toBe(RAM_AHEAD);
  });
});
