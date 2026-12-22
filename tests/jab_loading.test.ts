// Blazing Jab before its file is in (vfx/dain_fx.ts): the shapes wait, the
// blow does not. Where he stops the sparks, the scorch and the sound land.

import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { blazingJab } from '../src/render/vfx/dain_fx';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';

it('lands its hit once, where he stops, while the shapes are still loading', () => {
  const fx = {
    timed: new TimedEffects(new THREE.Scene()),
    groundAt: () => 0,
    schedule: vi.fn(),
    glowFlash: vi.fn(),
    sparkBurst: vi.fn(),
    lightPulse: vi.fn(),
    rings: { spawn: vi.fn() },
    decals: { spawn: vi.fn() },
    onShake: vi.fn(),
    onSound: vi.fn(),
  };
  vi.stubGlobal('fetch', () => Promise.reject(new Error('still loading')));
  const him = { x: 0, z: 0 };
  const start = performance.now();
  blazingJab(fx as unknown as VfxSystem, 0, 0, 1, 0, {
    holder: new THREE.Group(),
    at: () => ({ ...him }),
  });
  for (let ms = 50; ms <= 250; ms += 50) {
    him.x += 0.7;
    fx.timed.update(start + ms);
  }
  expect(fx.onSound).not.toHaveBeenCalled();
  for (let ms = 300; ms <= 5000; ms += 50) fx.timed.update(start + ms);
  expect(fx.onSound).toHaveBeenCalledTimes(1);
  const [name, x, z] = fx.onSound.mock.calls[0]!;
  expect(name).toBe('firefist_hit');
  expect(x).toBeGreaterThan(3.5);
  expect(z).toBeCloseTo(0);
  expect(fx.timed.count).toBe(0);
  vi.unstubAllGlobals();
});
