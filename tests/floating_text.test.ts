import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingText } from '../src/render/floating_text';

describe('combat numbers', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => ({ strokeText() {}, fillText() {} }) }),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('separates three simultaneous hits, leaving distant fights centered', () => {
    const scene = new THREE.Scene();
    const text = new FloatingText(scene);
    for (const amount of [80, 120, 45]) text.spawn(`-${amount}`, '#fff', 15, 3, 10);
    text.spawn('-10', '#fff', 45, 3, 10);
    text.update(1050);
    const centers = scene.children.map((sprite) => (sprite as THREE.Sprite).center.x);
    expect(centers[0]).toBe(0.5);
    expect(centers[1]).toBeGreaterThan(0.5);
    expect(centers[2]).toBeLessThan(0.5);
    expect(centers[3]).toBe(0.5);
  });

  it('keeps the number anchored through a planet chart shift and frees it on expiry', () => {
    const scene = new THREE.Scene();
    const text = new FloatingText(scene, () => 2);
    text.spawn('+30g', '#ffe299', 10, 4, 10);
    text.rechart((x, z) => ({ x: x + 3, z: z - 7 }));
    text.update(1100);
    const sprite = scene.children[0] as THREE.Sprite;
    expect(sprite.position.x).toBe(13);
    expect(sprite.position.z).toBe(3);
    expect(sprite.position.y).toBeGreaterThan(6);
    expect(sprite.material.depthWrite).toBe(false);
    const dispose = vi.spyOn(sprite.material.map!, 'dispose');
    text.update(1900);
    expect(scene.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
  });
});
