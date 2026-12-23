// The cinder worn on Dain's hands (src/render/vfx/dain_flurry.ts), with its
// file in: it closes over both hands after the clash, follows them, and keeps
// nothing on the body when it is spent, when he dies or when fog takes him.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CLASH_AT_MS, KINDLE_MS } from '../src/render/vfx/dain_flurry';
import { Embers } from '../src/render/vfx/embers';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';
import { DAIN } from '../src/sim/content/champions/dain';
import { createChampion } from '../src/sim/unit';

vi.mock('../src/render/vfx/dain_fx', async (original) => {
  const { Group, Mesh, BoxGeometry } = await import('three');
  const file = new Group();
  for (const part of ['Gauntlet', 'Flame', 'Clash', 'Blow', 'Shards', 'Scorch']) {
    const mesh = new Mesh(new BoxGeometry());
    mesh.name = `Dain_Flurry${part}`;
    file.add(mesh);
  }
  return { ...(await original<object>()), emberFlurryTemplate: () => file };
});

function rig() {
  const scene = new THREE.Scene();
  const holder = new THREE.Group();
  for (const [name, x, z] of [
    ['L_Forearm', 0.9, 0],
    ['L_Hand', 0.9, 1],
    ['R_Forearm', -0.9, 0],
    ['R_Hand', -0.4, 0],
  ] as const) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, 2, z);
    holder.add(bone);
  }
  scene.add(holder);
  const fx = {
    rings: { spawn: vi.fn() },
    timed: new TimedEffects(scene),
    glowFlash: vi.fn(),
    sparkBurst: vi.fn(),
    lightPulse: vi.fn(),
    schedule: vi.fn(),
    onShake: vi.fn(),
    onSound: vi.fn(),
    groundAt: () => 0,
    reducedEffects: false,
  } as unknown as VfxSystem;
  const dain = createChampion(6, 0, { x: 70, z: 70 }, DAIN);
  const embers = new Embers(holder);
  embers.sync({ ...dain, fire: [0, 4] }, 1, fx);
  return { scene, holder, fx, dain, embers };
}
const worn = (holder: THREE.Object3D) =>
  holder.children.filter((c) => c.name.startsWith('Dain_Flurry'));

describe('the cinder on his hands', () => {
  it('closes after the clash, on both hands, laid along each forearm', () => {
    const { holder, embers } = rig();
    embers.tick(1000, 1);
    expect(worn(holder).map((c) => c.visible)).toEqual([false, false]);
    embers.tick(1000 + CLASH_AT_MS + KINDLE_MS, 1.3);
    const [left, right] = worn(holder);
    expect(left!.position.toArray()).toEqual([0.9, 2, 1]);
    expect(right!.position.toArray()).toEqual([-0.4, 2, 0]);
    const ahead = (hand: THREE.Object3D) =>
      new THREE.Vector3(0, 0, 1).applyQuaternion(hand.quaternion);
    expect(ahead(left!).z).toBeCloseTo(1);
    expect(ahead(right!).x).toBeCloseTo(1);
    expect(left!.scale.x).toBeCloseTo(1);
  });

  it('breaks on the struck body: the crown, the star and the shards, then nothing', () => {
    const { scene, holder, fx, dain, embers } = rig();
    embers.swing(() => ({ x: 72, z: 70 }));
    embers.sync(dain, 1.3, fx);
    expect(worn(holder)).toHaveLength(0);
    const thrown = scene.children.filter((c) => c.name.startsWith('Dain_Flurry'));
    expect(thrown.map((c) => c.name).sort()).toEqual([
      'Dain_FlurryBlowAt',
      'Dain_FlurryShardsAt',
      'Dain_FlurryStarAt',
    ]);
    for (const part of thrown) expect(part.position.x).toBeCloseTo(72);
    fx.timed.update(performance.now() + 5000);
    expect(scene.children).toEqual([holder]);
  });

  it('is off the body when he dies or the fog takes him', () => {
    const fallen = rig();
    fallen.embers.sync({ ...fallen.dain, dead: true }, 1.3, fallen.fx);
    expect(worn(fallen.holder)).toHaveLength(0);
    const hidden = rig();
    hidden.holder.visible = false;
    hidden.embers.sync({ ...hidden.dain, fire: [0, 4] }, 1.3, hidden.fx);
    expect(worn(hidden.holder)).toHaveLength(0);
  });
});
