// The hit flash brightens a struck body in its own colours and puts every
// material back exactly as it was when the blink is over.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyHitFlash,
  collectFlashMats,
  hitFlashAt,
  restoreHitFlash,
} from '../src/render/hit_flash';

function body(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshToonMaterial({ color: 0xffffff })));
  g.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshLambertMaterial({ color: 0x4a7dd6, emissive: 0x110000 }),
    ),
  );
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  return g;
}

describe('the hit flash', () => {
  it('lifts the colour and is over when k reaches 0', () => {
    expect(hitFlashAt(1)).toBeGreaterThan(1.3);
    expect(hitFlashAt(0)).toBe(1);
  });

  it('adds no flat light over a dark painted body, so its stone stays dark and detailed', () => {
    // A flat emissive over a dark texture reads as a flat light-grey body.
    const dark = new THREE.MeshLambertMaterial({ color: 0x3a3430, emissive: 0x000000 });
    dark.map = new THREE.Texture();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), dark));
    const mats = collectFlashMats(g);
    const before = dark.color.clone();
    for (const k of [1, 0.6, 0.2]) {
      applyHitFlash(mats, k);
      expect(dark.emissive.getHex()).toBe(0x000000);
      // Every channel lifted by the same gain: the paint's own ratios kept,
      // so the dark stays darker than the light under the texture.
      expect(dark.color.r / before.r).toBeCloseTo(dark.color.b / before.b, 6);
      expect(dark.color.r).toBeGreaterThan(before.r);
      expect(dark.color.r).toBeLessThan(0.5);
    }
    restoreHitFlash(mats);
    expect(dark.color.getHex()).toBe(0x3a3430);
  });

  it('keeps each material its own hue while it flares', () => {
    const mats = collectFlashMats(body());
    expect(mats).toHaveLength(2);
    applyHitFlash(mats, 1);
    const blue = mats[1]!.color;
    expect(blue.b).toBeGreaterThan(blue.r);
  });

  it('puts every colour and light back when it is over', () => {
    const mats = collectFlashMats(body());
    applyHitFlash(mats, 0.6);
    restoreHitFlash(mats);
    expect(mats[0]!.color.getHex()).toBe(0xffffff);
    expect(mats[1]!.color.getHex()).toBe(0x4a7dd6);
    expect(mats[1]!.emissive.getHex()).toBe(0x110000);
  });

  it('restores a colour that is no hex exactly', () => {
    const mat = new THREE.MeshToonMaterial();
    mat.color.setRGB(0.123456, 0.654321, 0.333333);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
    const mats = collectFlashMats(g);
    applyHitFlash(mats, 1);
    restoreHitFlash(mats);
    expect(mat.color.r).toBe(0.123456);
    expect(mat.color.g).toBe(0.654321);
  });

  it('puts a material two bodies share back when both blinks are over', () => {
    const shared = new THREE.MeshToonMaterial({ color: 0x808080 });
    const a = new THREE.Group();
    a.add(new THREE.Mesh(new THREE.BoxGeometry(), shared));
    const b = new THREE.Group();
    b.add(new THREE.Mesh(new THREE.BoxGeometry(), shared));
    const first = collectFlashMats(a);
    applyHitFlash(first, 1);
    // The second body is struck while the first still flares.
    const second = collectFlashMats(b);
    applyHitFlash(second, 1);
    restoreHitFlash(first);
    restoreHitFlash(second);
    expect(shared.color.getHex()).toBe(0x808080);
  });
});
