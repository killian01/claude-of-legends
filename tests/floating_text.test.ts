import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingText, MERGE_MS } from '../src/render/floating_text';

describe('combat numbers', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ clearRect() {}, strokeText() {}, fillText() {} }),
      }),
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

  it('keeps the number anchored through a chart shift and reuses its texture until teardown', () => {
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
    expect(dispose).not.toHaveBeenCalled();
    const version = sprite.material.map!.version;
    text.spawn('-8', '#f00', 5, 0, 3);
    expect(scene.children[0]).toBe(sprite);
    expect(sprite.material.map!.version).toBeGreaterThan(version);
    expect(sprite.material.opacity).toBe(1);
    text.dispose();
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });

  it('counts quick hits on one unit up in one number instead of piling them', () => {
    const now = vi.spyOn(performance, 'now');
    const scene = new THREE.Scene();
    const drawn: string[] = [];
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          clearRect() {},
          strokeText() {},
          fillText(text: string) {
            drawn.push(text);
          },
        }),
      }),
    });
    const text = new FloatingText(scene);
    now.mockReturnValue(1000);
    text.spawnDamage('s7', 40, '#f00', 0, 3, 0);
    now.mockReturnValue(1100);
    text.spawnDamage('s7', 25.4, '#f00', 0, 3, 0);
    text.spawnAmbient(12, 0, 3, 0, 9);
    text.spawnAmbient(8, 0, 3, 0, 9);
    expect(scene.children).toHaveLength(2);
    expect(drawn).toContain('-65');
    expect(drawn).toContain('-20');
    // Another unit, or the same one once the number has risen, starts anew.
    text.spawnDamage('s8', 10, '#f00', 0, 3, 0);
    now.mockReturnValue(1000 + MERGE_MS);
    text.spawnDamage('s7', 5, '#f00', 0, 3, 0);
    expect(scene.children).toHaveLength(4);
  });

  it('keeps fewer bystander numbers on a phone', () => {
    const scene = new THREE.Scene();
    const text = new FloatingText(scene, undefined, true);
    for (let i = 0; i < 30; i++) text.spawnAmbient(15, i * 3, 1, 1, i);
    expect(scene.children).toHaveLength(8);
    text.spawn('-300', '#fff', 1, 1, 1);
    expect(scene.children).toHaveLength(9);
  });

  it('reserves the rest of the pool for personal hits in a crowded fight', () => {
    const scene = new THREE.Scene();
    const text = new FloatingText(scene);
    for (let i = 0; i < 60; i++) text.spawnAmbient(15, 1, 1, 1);
    expect(scene.children).toHaveLength(16);
    text.spawn('-300', '#fff', 1, 1, 1);
    expect(scene.children).toHaveLength(17);
    text.update(2000);
    const dispose = vi.spyOn(THREE.SpriteMaterial.prototype, 'dispose');
    text.dispose();
    expect(dispose).toHaveBeenCalledTimes(17);
  });
});
