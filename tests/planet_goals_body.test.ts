// The carrier mark with a body of its own (render/planet_goals.ts over
// render/sunpith.ts): Seedwrest's Sunpith stands in place of the column,
// over its holder where the holder is drawn, and goes with its kind.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { WireGoal } from '../src/net/goal_wire';

vi.mock('../src/render/sunpith', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/render/sunpith')>();
  const body = new THREE.Group();
  body.name = 'sunpith';
  // A cairn: a stone and a crown, the crown's material named as the loader
  // makes it (unlit).
  const cairn = new THREE.Group();
  cairn.name = 'cairn';
  const crown = new THREE.MeshBasicMaterial({ name: real.STANDING_CROWN });
  cairn.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()));
  cairn.add(new THREE.Mesh(new THREE.BoxGeometry(), crown));
  return {
    ...real,
    loadCarried: (url: string) => Promise.resolve(url === real.CAIRN_MODEL_URL ? cairn : body),
  };
});

const { GOAL_NONE, GOAL_OTHER, GOAL_SAP, GOAL_SELF, PlanetGoals } = await import(
  '../src/render/planet_goals'
);
const { CARRIED_HELD_LIFT_M, STANDING_COLUMN_LIFT_M } = await import('../src/render/sunpith');

// A flat ground: the mark stands at p lifted along +y.
const standing = (p: { x: number; y: number; z: number }, lift: number, scale: number) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(p.x, p.y + lift, p.z),
    new THREE.Quaternion(),
    new THREE.Vector3(scale, scale, scale),
  );

const goal = (holder: number | null): WireGoal => ({
  shape: 'carrier',
  at: { x: 1, y: 0, z: 2 },
  radius: 2.5,
  holder,
});
const bodies = (g: InstanceType<typeof PlanetGoals>) =>
  g.group.children.filter((c) => c.name === 'sunpith');
const columns = (g: InstanceType<typeof PlanetGoals>) =>
  g.group.children.filter((c) => (c as THREE.Mesh).geometry?.type === 'CylinderGeometry');

describe('the carried body', () => {
  it('replaces the column for a Seedwrest carrier and stands over the drawn holder', async () => {
    const goals = new PlanetGoals(standing);
    goals.setKind('seedwrest');
    await Promise.resolve();
    await Promise.resolve();
    goals.update([goal(9)], 3, 0, (id) => (id === 9 ? { x: 5, y: 0, z: 6 } : null));
    const [body] = bodies(goals);
    expect(body?.visible).toBe(true);
    expect(columns(goals)[0]?.visible).toBe(false);
    const at = new THREE.Vector3().setFromMatrixPosition(body!.matrix);
    expect(at.x).toBeCloseTo(5);
    expect(at.z).toBeCloseTo(6);
    expect(at.y).toBeCloseTo(CARRIED_HELD_LIFT_M, 0);
  });

  it("replaces the column for Wreathfall's Gildwreath over its wearer's head", async () => {
    const goals = new PlanetGoals(standing);
    goals.setKind('wreathfall');
    await Promise.resolve();
    await Promise.resolve();
    goals.update([goal(4)], 3, 0, (id) => (id === 4 ? { x: -3, y: 0, z: 1 } : null));
    const [body] = bodies(goals);
    expect(body?.visible).toBe(true);
    expect(columns(goals)[0]?.visible).toBe(false);
    const at = new THREE.Vector3().setFromMatrixPosition(body!.matrix);
    expect(at.x).toBeCloseTo(-3);
    expect(at.y).toBeCloseTo(CARRIED_HELD_LIFT_M, 0);
  });

  it('keeps the column for a kind without a body, and drops the body when the kind changes', async () => {
    const goals = new PlanetGoals(standing);
    goals.setKind('seedwrest');
    await Promise.resolve();
    await Promise.resolve();
    goals.update([goal(null)], 3, 0);
    expect(bodies(goals)).toHaveLength(1);
    goals.setKind('starglean');
    goals.update([goal(null)], 3, 0);
    expect(bodies(goals)).toHaveLength(0);
    expect(columns(goals)[0]?.visible).toBe(true);
  });

  it('stands a held circle where it is, never on its holder (a Cairnhold cairn kept from afar)', () => {
    const goals = new PlanetGoals(standing);
    goals.setKind('cairnhold');
    const cairn: WireGoal = { shape: 'circle', at: { x: 1, y: 0, z: 2 }, radius: 4.5, holder: 9 };
    goals.update([cairn], 3, 0, (id) => (id === 9 ? { x: 30, y: 0, z: 40 } : null));
    const column = columns(goals)[0]!;
    const at = new THREE.Vector3().setFromMatrixPosition(column.matrix);
    expect(at.x).toBeCloseTo(1);
    expect(at.z).toBeCloseTo(2);
  });

  it('stands a cairn at each Cairnhold circle, its crown in its own holder color', async () => {
    const goals = new PlanetGoals(standing);
    goals.setKind('cairnhold');
    await Promise.resolve();
    await Promise.resolve();
    const circle = (x: number, holder: number | null): WireGoal => ({
      shape: 'circle',
      at: { x, y: 0, z: 2 },
      radius: 4.5,
      holder,
    });
    goals.update([circle(1, 3), circle(20, 9), circle(40, null)], 3, 0, () => ({
      x: 0,
      y: 0,
      z: 0,
    }));
    const cairns = goals.group.children.filter((c) => c.name === 'cairn');
    expect(cairns).toHaveLength(3);
    const crownOf = (o: THREE.Object3D) =>
      ((o.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex();
    expect(cairns.map((c) => new THREE.Vector3().setFromMatrixPosition(c.matrix).x)).toEqual([
      1, 20, 40,
    ]);
    expect(crownOf(cairns[0]!)).toBe(GOAL_SELF);
    expect(crownOf(cairns[1]!)).toBe(GOAL_OTHER);
    // The column still stands over each, for the distance, from its crown.
    const shown = columns(goals).filter((c) => c.visible);
    expect(shown).toHaveLength(3);
    expect(new THREE.Vector3().setFromMatrixPosition(shown[0]!.matrix).y).toBeCloseTo(
      STANDING_COLUMN_LIFT_M,
    );
    goals.setKind('emberstray');
    expect(goals.group.children.filter((c) => c.name === 'cairn')).toHaveLength(0);
  });
});

describe("a free circle in its kind's matter", () => {
  it("draws Sapchase's Sapwell, ring and column, in sap amber, and the next kind's in its own", () => {
    const goals = new PlanetGoals(standing);
    const well: WireGoal = { shape: 'circle', at: { x: 1, y: 0, z: 2 }, radius: 4, holder: null };
    const colorOf = (m: THREE.Object3D | undefined) =>
      ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex();
    goals.setKind('sapchase');
    expect(goals.kind()).toBe('sapchase');
    goals.update([well], 3, 0);
    const rings = goals.group.children.filter(
      (c) => (c as THREE.Mesh).geometry?.type === 'RingGeometry',
    );
    expect(colorOf(rings[0])).toBe(GOAL_SAP);
    expect(colorOf(columns(goals)[0])).toBe(GOAL_SAP);
    goals.setKind('emberstray');
    goals.update([well], 3, 16);
    expect(colorOf(columns(goals)[0])).toBe(GOAL_NONE);
  });
});
