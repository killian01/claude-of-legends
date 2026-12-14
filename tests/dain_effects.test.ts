// Dain's Emberfall built in Blender (scripts/build_dain_effects.py): the
// file carries the parts dain_fx.ts looks up, at the sim's own radius, and
// the eruption's beats run in order and end inside its life.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EFFECT_FILES } from '../src/render/champions/warm_files';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import {
  EMBERFALL_AUTHORED_RADIUS,
  EMBERFALL_FILE,
  EMBERFALL_POSES,
  ERUPTION_MS,
  eruptionAt,
} from '../src/render/vfx/dain_fx';
import { DAIN } from '../src/sim/content/champions/dain';

interface Glb {
  nodes: { name: string; extras?: Record<string, unknown>; mesh?: number; children?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; targets?: unknown[] }[] }[];
  accessors: { min?: number[]; max?: number[] }[];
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

  it('ships the comet, the crater, the spikes, the column and the shards, tagged', () => {
    const kinds = glb.nodes.map((n) => `${n.name}:${String(n.extras?.effectKind)}`).sort();
    expect(kinds).toEqual([
      'Dain_Column:column',
      'Dain_ColumnCore:column',
      'Dain_Comet:comet',
      'Dain_CometCore:flame',
      'Dain_CometFlame:flame',
      'Dain_Crater:crater',
      'Dain_Shards:shards',
      'Dain_Spikes:spikes',
    ]);
    // The comet's fire rides the rock, so turning the rock turns it.
    const comet = node('Dain_Comet');
    const children = (comet?.children ?? []).map((i) => glb.nodes[i]?.name).sort();
    expect(children).toEqual(['Dain_CometCore', 'Dain_CometFlame']);
  });

  it('carries one pose per key the runtime plays', () => {
    expect(poses('Dain_Spikes')).toBe(EMBERFALL_POSES.spikes + 1);
    expect(poses('Dain_Column')).toBe(EMBERFALL_POSES.column + 1);
    expect(poses('Dain_ColumnCore')).toBe(EMBERFALL_POSES.column + 1);
    expect(poses('Dain_Shards')).toBe(EMBERFALL_POSES.shards + 1);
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
    expect(eruptionAt(0).shardsShown).toBe(true);
    expect(eruptionAt(900).shards).toBe(EMBERFALL_POSES.shards);
    expect(eruptionAt(1300).shardsShown).toBe(false);
    expect(eruptionAt(0).columnOpacity).toBeGreaterThan(0.5);
    expect(eruptionAt(1500).columnOpacity).toBeLessThan(0.01);
    expect(eruptionAt(ERUPTION_MS).crater).toBeLessThan(0.05);
  });

  it('is fired by the catalog where the zone detonates', () => {
    expect(SPELL_VFX.dain_R?.detonate).toBeTypeOf('function');
    expect(SPELL_VFX.dain_R?.zone).toBeTypeOf('function');
  });
});
