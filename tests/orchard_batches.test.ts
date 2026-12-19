import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeScenery } from '../src/render/terrain_loader';

describe('terrain batches', () => {
  it('preserves all triangle corners, UV seams and normal splits at a lower vertex count', () => {
    const parts = [new THREE.BoxGeometry(), new THREE.BoxGeometry().translate(4, 0, 0)];
    const merged = mergeScenery(parts);
    expect(merged.index?.count).toBe(72);
    expect(merged.getAttribute('position').count).toBe(48);
    const flat = merged.toNonIndexed();
    const original = parts.map((g) => g.toNonIndexed());
    for (const key of ['position', 'normal', 'uv']) {
      expect(Array.from(flat.getAttribute(key).array)).toEqual(
        original.flatMap((g) => Array.from(g.getAttribute(key).array)),
      );
    }
  });

  it('omits discarded vertices when only a fitting remains', () => {
    const cut = new THREE.BoxGeometry();
    cut.setIndex([0, 1, 2]);
    const merged = mergeScenery([cut]);
    expect(merged.index).toBeNull();
    expect(merged.getAttribute('position').count).toBe(3);
  });
});
