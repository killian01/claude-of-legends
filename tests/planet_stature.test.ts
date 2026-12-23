// The crown of golden thorns a champion's takedowns grow round its feet
// (src/render/planet_stature.ts, CONTEXT.md: Stature): a thorn for each half
// step, all of it larger and brighter with each, one snapping out as it is
// earned, and nothing where there is nothing.

import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  crownOf,
  MAX_CROWNS,
  PlanetStature,
  SNAP_MS,
  type StatureNote,
  snapOf,
  THORNS,
} from '../src/render/planet_stature';

const note = (unitId: number, steps: number, over: Partial<StatureNote> = {}): StatureNote => ({
  unitId,
  steps,
  at: { x: 0, y: 80, z: 0 },
  lift: 0,
  height: 4,
  girth: 1,
  ...over,
});

describe('the crown of a stature', () => {
  it('has a thorn for each half step, longer, wider round and brighter with each', () => {
    const all = Array.from({ length: THORNS + 1 }, (_, i) => crownOf(i / 2));
    expect(all.map((c) => c.thorns)).toEqual(all.map((_, i) => i));
    for (const [i, c] of all.entries()) {
      const less = all[i - 1];
      if (!less) continue;
      expect(c.length).toBeGreaterThan(less.length);
      expect(c.radius).toBeGreaterThan(less.radius);
      expect(c.glow).toBeGreaterThan(less.glow);
    }
    // The strongest is told from the rest at a glance.
    expect(crownOf(5).length).toBeGreaterThan(2.2 * crownOf(1).length);
    expect(crownOf(5).glow).toBeGreaterThan(4 * crownOf(1).glow);
  });

  it('stands clear of a broad body', () => {
    expect(crownOf(3, 1.6).radius).toBeGreaterThan(crownOf(3).radius * 1.3);
    expect(crownOf(3, 9).radius).toBeCloseTo(crownOf(3).radius * 1.5, 9);
  });

  it('snaps past its length and back', () => {
    expect([snapOf(0), snapOf(SNAP_MS), snapOf(1e9)]).toEqual([0, 1, 1]);
    const way = Array.from({ length: 40 }, (_, i) => snapOf((i / 40) * SNAP_MS));
    expect(Math.max(...way)).toBeGreaterThan(1.05);
  });
});

describe('the crowns on the planet', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const crowns = () =>
    new PlanetStature((p, lift, scale) =>
      new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(p.x, p.y + lift, p.z),
    );
  const [thorns, bramble, glow] = [0, 1, 2];
  const mesh = (c: PlanetStature, i: number) => c.group.children[i] as THREE.InstancedMesh;
  const lengthOf = (c: PlanetStature, i: number) => {
    const m = new THREE.Matrix4();
    mesh(c, thorns).getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixScale(m).y;
  };
  const lit = (c: PlanetStature) =>
    c.group.children.filter((o) => o instanceof THREE.Sprite && o.visible);

  it('draws one for each champion that has any, in three draws', () => {
    const c = crowns();
    c.update([note(1, 2), note(2, 0), note(3, 4.5)], 1000);
    expect(mesh(c, thorns).count).toBe(4 + 9);
    expect([mesh(c, bramble).count, mesh(c, glow).count]).toEqual([2, 2]);
    // The light behind the body is the powerful one's alone.
    expect(lit(c)).toHaveLength(1);
    c.update([], 1016);
    expect([thorns, bramble, glow].map((i) => mesh(c, i).count)).toEqual([0, 0, 0]);
    expect(lit(c)).toHaveLength(0);
    c.update(
      Array.from({ length: 12 }, (_, i) => note(i, 5)),
      1032,
    );
    expect(mesh(c, thorns).count).toBe(MAX_CROWNS * THORNS);
    c.dispose();
    expect(c.group.children).toHaveLength(0);
  });

  it('snaps out the new thorns alone, and not those of a champion first seen', () => {
    const c = crowns();
    c.update([note(1, 1)], 1000);
    expect(lengthOf(c, 0)).toBeGreaterThan(0.5);
    c.update([note(1, 2)], 2000);
    // Two stood already; two have yet to come out.
    expect(lengthOf(c, 1)).toBeGreaterThan(0.5);
    expect(lengthOf(c, 2)).toBeCloseTo(0, 6);
    c.update([note(1, 2)], 2000 + SNAP_MS);
    expect(lengthOf(c, 2)).toBeCloseTo(lengthOf(c, 0), 6);
    // A fall takes some back at once.
    c.update([note(1, 1)], 3000);
    expect(mesh(c, thorns).count).toBe(2);
    expect(lengthOf(c, 1)).toBeGreaterThan(0.5);
  });
});
