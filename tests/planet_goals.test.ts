// What a Thornfray's game fights over, drawn on the planet
// (src/render/planet_goals.ts): a point's ring, its stones and column in the
// color of the side that holds it, the arc of a side taking it, the giant's
// rings; and the marks on the minimap.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CHAMPIONS } from '../src/sim/content/champions';
import { createChampion } from '../src/sim/unit';
import { FRAY_HEX, FRAY_INK, frayGoals } from '../src/ui/fray_goals';
import { SELF, snapOf } from './fray_fixture';

vi.mock('../src/render/point_stones', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/render/point_stones')>();
  const stones = new THREE.Group();
  const crown = new THREE.MeshBasicMaterial({ name: real.STONES_CROWN });
  stones.add(new THREE.Mesh(new THREE.BoxGeometry(), crown));
  return { ...real, loadStones: async () => stones };
});

const { drawnNear } = await import('../src/render/planet_minimap');
const { arcCount, goalDots, MAX_GOALS, PlanetGoals } = await import('../src/render/planet_goals');

const points = frayGoals('points', snapOf('points'), SELF, 0);
const giant = frayGoals('hunt', snapOf('hunt'), SELF, 0);
const make = () =>
  new PlanetGoals((p, lift, scale) =>
    new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(p.x, p.y + lift, p.z),
  );
const shown = (g: InstanceType<typeof PlanetGoals>) => g.group.children.filter((c) => c.visible);
const colorOf = (o: THREE.Object3D) =>
  ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex();

describe('the points on the planet', () => {
  it('rings each in the color of its side, with an arc for the side taking it', () => {
    const g = make();
    g.update(points, 0);
    // A: ground, ring, column. B and C are being taken: an arc besides.
    expect(shown(g)).toHaveLength(3 + 4 + 4);
    expect(shown(g).slice(0, 3).map(colorOf)).toEqual(Array(3).fill(FRAY_HEX.theirs));
    const arcs = shown(g).filter((m) => (m as THREE.Mesh).geometry.drawRange.count < 1000);
    expect(arcs.map(colorOf)).toEqual([FRAY_HEX.mine, FRAY_HEX.theirs]);
    expect(arcs.map((a) => (a as THREE.Mesh).geometry.drawRange.count)).toEqual([
      arcCount(0.6),
      arcCount(0.3),
    ]);
    g.update([], 0);
    expect(shown(g)).toHaveLength(0);
    g.dispose();
    expect(g.group.children).toHaveLength(0);
  });

  it('stands the stones at the heart, their crown in the same color', async () => {
    const g = make();
    g.wantStones();
    await Promise.resolve();
    await Promise.resolve();
    g.update(points.slice(0, 1), 0);
    const body = g.group.children.find((c) => c instanceof THREE.Group)!;
    expect(body.visible).toBe(true);
    expect(colorOf(body.children[0]!)).toBe(FRAY_HEX.theirs);
    g.dispose();
  });

  it('fills the arc as far as the claim', () => {
    expect(arcCount(0)).toBe(0);
    expect(arcCount(0.5)).toBe(arcCount(1) / 2);
    expect(arcCount(2)).toBe(arcCount(1));
  });
});

describe('the giant', () => {
  it('has two rings at its feet, where it is drawn, and no column', () => {
    const g = make();
    g.update(giant, 0, (id) => (id === SELF + 3 ? { x: 7, y: 78, z: 0 } : null));
    expect(shown(g)).toHaveLength(3);
    for (const m of shown(g)) {
      expect(m.matrix.elements[12]).toBe(7);
      expect(colorOf(m)).toBe(FRAY_HEX.theirs);
    }
    g.dispose();
  });
});

describe('the minimap', () => {
  it('marks a point by a ring and the giant by a dot', () => {
    expect(goalDots(points).map((d) => [d.color, d.ring])).toEqual([
      [FRAY_INK.theirs, true],
      [FRAY_INK.none, true],
      [FRAY_INK.mine, true],
    ]);
    expect(goalDots(giant)[0]).toMatchObject({ ring: false, look: 'enemy', giant: true });
    const prey = frayGoals('hunt', snapOf('hunt', { pr: [1, 79, 5] }), SELF + 3, 1);
    expect(goalDots(prey)[1]).toMatchObject({
      ring: false,
      letter: null,
      look: 'enemy',
      giant: false,
    });
    expect(goalDots(Array(9).fill(points[0]!))).toHaveLength(MAX_GOALS);
  });
});

describe('a dot told beside the champions the map draws', () => {
  const at = { x: 0, y: 80, z: 0 };
  const foe = createChampion(2, 0, { x: 3, y: 80, z: 0 }, CHAMPIONS.dain!);
  const hunter = createChampion(1, 1, { x: 1, y: 80, z: 0 }, CHAMPIONS.dain!);

  it('is left out where one stands, the hunter by its prey aside', () => {
    expect(drawnNear(at, [foe, hunter])).toBe(true);
    // Prey out of sight, the hunter close: the dot is all that says it.
    expect(drawnNear(at, [hunter], 1)).toBe(false);
    expect(drawnNear(at, [foe, hunter], 1)).toBe(true);
    expect(drawnNear({ x: 30, y: 74, z: 0 }, [foe, hunter], 1)).toBe(false);
  });
});
