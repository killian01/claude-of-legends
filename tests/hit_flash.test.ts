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
  it('lifts the colour far more than it adds flat light, so the shading stays', () => {
    const at = hitFlashAt(1);
    expect(at.gain).toBeGreaterThan(1.3);
    // A flat emissive near 0.5 drowned a painted body in white.
    expect(at.added).toBeLessThanOrEqual(0.15);
    expect(hitFlashAt(0)).toEqual({ gain: 1, added: 0 });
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
