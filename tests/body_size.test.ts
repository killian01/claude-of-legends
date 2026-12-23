// How big the hunter of The Hunt is drawn (src/render/body_size.ts), and the
// colors that say whose side a body is on (src/render/team_tint.ts).

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BodySize,
  GIANT_HEIGHT_M,
  GIANT_SHARE,
  GROW_MS,
  giantSize,
  grownSize,
  SHRINK_MS,
} from '../src/render/body_size';
import { CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { retintTeam, teamTinted } from '../src/render/team_tint';

describe('the size of a body', () => {
  it('is one for everyone who never hunts', () => {
    const b = new BodySize();
    for (const t of [0, 16, 5000]) expect(b.step(t, false, false)).toBe(1);
    expect(b.step(6000, false, true)).toBe(1);
    expect(b.step(7000, false, false)).toBe(1);
  });

  it('swells past its size as it takes the role, then stands at it', () => {
    const b = new BodySize();
    b.step(0, false, false);
    expect(b.step(1000, true, false)).toBe(1);
    expect(b.took).toBe(true);
    const seen: number[] = [];
    for (let t = 16; t < GROW_MS; t += 16) seen.push(b.step(1000 + t, true, false));
    expect(b.took).toBe(false);
    expect(Math.max(...seen)).toBeGreaterThan(GIANT_SHARE + 0.05);
    expect(b.step(1000 + GROW_MS, true, false)).toBe(GIANT_SHARE);
    expect(b.step(9000, true, false)).toBe(GIANT_SHARE);
  });

  it('never swells past it with motion reduced', () => {
    const b = new BodySize();
    b.step(0, false, false);
    for (let t = 0; t <= GROW_MS; t += 16) {
      expect(b.step(1000 + t, true, false, true)).toBeLessThanOrEqual(GIANT_SHARE);
    }
  });

  it('grows with each step its takedowns are worth, and its bar does not', () => {
    const b = new BodySize(4);
    b.step(0, false, false);
    // Seen growing: past the new size for a moment, then at it.
    const seen: number[] = [];
    for (let t = 0; t <= GROW_MS; t += 16) seen.push(b.step(1000 + t, false, false, false, 2));
    expect(Math.max(...seen)).toBeGreaterThan(grownSize(2) + 0.01);
    expect(b.step(1000 + GROW_MS, false, false, false, 2)).toBeCloseTo(grownSize(2), 9);
    expect(b.bar).toBe(1);
    expect(b.overhead(5)).toBeCloseTo(4 * grownSize(2) + 1, 9);
    // A fall keeps the size it fell at; back from it, what it kept.
    expect(b.step(3000, false, true, false, 1)).toBeCloseTo(grownSize(2), 9);
    expect(b.step(8000, false, false, false, 1)).toBeCloseTo(grownSize(1), 9);
    // On top of the giant's own, and seen at once that way when first seen.
    const giant = new BodySize(4);
    expect(giant.step(0, true, false, false, 5)).toBeCloseTo(giant.full * grownSize(5), 9);
    expect(giant.bar).toBeCloseTo(GIANT_SHARE, 9);
  });

  it('makes a giant of every champion, the small ones too', () => {
    for (const [id, def] of Object.entries(CHAMPION_VISUALS)) {
      const size = giantSize(def.height);
      expect(size, id).toBeGreaterThanOrEqual(GIANT_SHARE);
      expect(size * def.height, id).toBeGreaterThanOrEqual(GIANT_HEIGHT_M - 1e-9);
      // Its bar grows by the share alone, as far over its head for its size.
      const b = new BodySize(def.height);
      expect(b.overhead(def.barY), id).toBeCloseTo(def.barY, 9);
      b.step(0, true, false);
      expect(b.bar, id).toBeCloseTo(GIANT_SHARE, 9);
      const over = (def.barY - def.height) * GIANT_SHARE;
      expect(b.overhead(def.barY), id).toBeCloseTo(def.height * size + over, 9);
    }
  });

  it('falls as big as it stood, and comes back as one of the hunted', () => {
    const b = new BodySize();
    // First seen hunting: big at once.
    expect(b.step(0, true, false)).toBe(GIANT_SHARE);
    expect(b.took).toBe(false);
    expect(b.step(100, false, true)).toBe(GIANT_SHARE);
    expect(b.step(600, false, true)).toBe(GIANT_SHARE);
    expect(b.step(5100, false, false)).toBe(1);
  });

  it('shrinks back when the role is lost standing', () => {
    const b = new BodySize();
    b.step(0, true, false);
    b.step(1000, false, false);
    const half = b.step(1000 + SHRINK_MS / 2, false, false);
    expect(half).toBeGreaterThan(1);
    expect(half).toBeLessThan(GIANT_SHARE);
    expect(b.step(1000 + SHRINK_MS, false, false)).toBe(1);
  });
});

describe("the side's colors", () => {
  it('change in place, the darker cloth with them, and nothing else', () => {
    const mesh = (m: THREE.Material) => new THREE.Mesh(new THREE.BufferGeometry(), m);
    const ring = teamTinted(new THREE.MeshLambertMaterial({ color: 0x0000ff }));
    const dark = teamTinted(new THREE.MeshLambertMaterial({ color: 0x000099 }), 0.5);
    const skin = new THREE.MeshLambertMaterial({ color: 0x123456 });
    const root = new THREE.Group().add(mesh(ring), new THREE.Group().add(mesh(dark), mesh(skin)));
    retintTeam(root, 0xff0000);
    expect(ring.color.getHex()).toBe(0xff0000);
    expect(dark.color.r).toBeCloseTo(0.5, 6);
    expect(dark.color.b).toBe(0);
    expect(skin.color.getHex()).toBe(0x123456);
  });
});
