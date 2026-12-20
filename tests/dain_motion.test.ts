import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { BodyRung, soleSkinnedMesh } from '../src/render/champions/body_rung';
import { Renderer } from '../src/render/renderer';
import { SPELL_VFX } from '../src/render/vfx/catalog';
import { DAIN } from '../src/sim/content/champions/dain';
import { idle, pose } from './champion_pose';

describe('Dain on the match clock', () => {
  async function brawler() {
    const { rig, root, visual, template } = await pose('dain');
    const joint = (name: string) =>
      rig.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const advance = (s: number) => {
      for (let i = 0; i < 10; i++) visual.update(s * 100, { ...idle, moving: true });
      root.updateMatrixWorld(true);
    };
    return { visual, template, joint, advance, rig };
  }

  it.each([false, true])(
    'clears the floor between run keys on the skinned soles (lite %s)',
    async (lite) => {
      const { rig, root, template } = await pose('dain');
      const mesh = soleSkinnedMesh(rig)!;
      if (lite) {
        const rung = new BodyRung();
        const light = await new GLTFLoader().loadAsync(template.def.lite!);
        rung.pair(mesh.geometry, soleSkinnedMesh(light.scene)!.geometry);
        rung.lite = true;
        expect(rung.apply(root)).toBe(1);
      }
      const indices = mesh.geometry.getAttribute('skinIndex');
      const sole: number[] = [];
      for (let i = 0; i < indices.count; i++) {
        if (/_(Foot|Toe)/.test(mesh.skeleton.bones[indices.getX(i)]!.name)) sole.push(i);
      }
      expect(sole.length).toBeGreaterThan(0);
      const mixer = new THREE.AnimationMixer(rig);
      const clip = template.clips.get(template.def.clips.run)!;
      mixer.clipAction(clip).play();
      const point = new THREE.Vector3();
      let low = Infinity;
      for (let frame = 0; frame < 20; frame += 1 / 16) {
        mixer.setTime(frame / 24);
        root.updateMatrixWorld(true);
        let bottom = Infinity;
        for (const i of sole) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
          bottom = Math.min(bottom, point.y);
        }
        // Flat support ends at 8 and 18. Keep the runner grounded as well.
        if (frame % 10 <= 8) expect(bottom).toBeLessThan(0.005);
        low = Math.min(low, bottom);
      }
      expect(low).toBeGreaterThanOrEqual(0);
    },
  );

  it('plants both toe pivots at match pace and closes the stride in guard', async () => {
    const { rig, template, joint } = await brawler();
    const mixer = new THREE.AnimationMixer(rig);
    const clip = template.clips.get(template.def.clips.run)!;
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const start = new Map<string, THREE.Vector3>();
    for (let frame = 0; frame <= 20; frame++) {
      const t = frame / 24;
      mixer.setTime(t);
      for (const side of ['R', 'L']) {
        const toe = joint(`${side}_ToeBase`);
        const plant = side === 'R' ? 0 : 10;
        if (frame === plant) start.set(side, toe.clone());
        if (frame >= plant && frame <= plant + 8) {
          toe.z += ((frame - plant) * DAIN.base.moveSpeed) / 24;
          expect(toe.distanceTo(start.get(side)!)).toBeLessThan(0.005);
        }
        expect(joint(`${side}_Hand`).y).toBeGreaterThan(joint(`${side}_Forearm`).y);
      }
      for (const bone of ['Hip', 'Head', 'L_Hand', 'R_Hand', 'L_Foot', 'R_Foot']) {
        if (frame === 0) start.set(bone, joint(bone));
        if (frame === 20) expect(joint(bone).distanceTo(start.get(bone)!)).toBeLessThan(0.001);
      }
    }
  });

  it('flinches, recovers and settles on the ground even when death interrupts the lift', async () => {
    const { visual, joint, advance, rig } = await brawler();
    const head = joint('Head');
    visual.playHit();
    visual.update(105, idle);
    expect(joint('Head').z).toBeLessThan(head.z - 0.18);
    visual.update(245, idle);
    expect(joint('Head').distanceTo(head)).toBeLessThan(0.12);
    visual.playCast('R');
    advance(0.65);
    const dead = { ...idle, dead: true };
    visual.update(490, dead);
    const fallen = joint('Head');
    visual.update(110, dead);
    expect(joint('Head').distanceTo(fallen)).toBeLessThan(0.01);
    rig.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig, true);
    expect(Math.abs(box.min.y)).toBeLessThan(0.025);
    expect(box.max.y).toBeLessThan(1.7);
  });

  it('lands one straight punch at the attack windup, with the other hand guarding', async () => {
    const { visual, joint, advance } = await brawler();
    visual.playAttack(0.21);
    advance(0.21);
    expect(joint('L_Hand').z).toBeGreaterThan(1.45);
    expect(Math.abs(joint('L_Hand').x)).toBeLessThan(0.38);
    expect(joint('R_Hand').y).toBeGreaterThan(joint('R_Forearm').y);
  });

  it('drives the right fist through the dash, even under a movement order', async () => {
    const { visual, joint, advance } = await brawler();
    const dash = DAIN.abilities.Q.spec;
    if (dash.kind !== 'dash') throw new Error('expected Blazing Jab');
    visual.playCast('Q');
    advance(0.1);
    expect(joint('R_Hand').z).toBeGreaterThan(1.4);
    advance(dash.range / dash.speed! - 0.1);
    expect(joint('R_Hand').z).toBeGreaterThan(1.55);
    expect(Math.abs(joint('R_Hand').x)).toBeLessThan(0.4);
  });

  it('braces on landing and ignites both fists immediately on E', async () => {
    const { visual, joint, advance, template } = await brawler();
    const start = joint('Hip');
    const dash = DAIN.abilities.W.spec;
    if (dash.kind !== 'dash') throw new Error('expected Cinder Guard');
    visual.playCast('W');
    advance(dash.range / dash.speed!);
    expect(joint('Hip').y).toBeLessThan(start.y - 0.28);
    expect(joint('R_Hand').z).toBeGreaterThan(0.9);
    expect(joint('L_Hand').z).toBeGreaterThan(0.9);
    visual.playCast('E');
    advance(0.085);
    expect(joint('R_Hand_Finger1').distanceTo(joint('L_Hand_Finger1'))).toBeLessThan(0.32);
    expect(template.def.authoredTiming?.spellRelease?.E).toBeLessThan(0.1);
  });

  it('lands a short Cinder Guard when the shield appears', async () => {
    const { visual, joint, advance } = await brawler();
    const start = joint('Hip');
    visual.playCast('W');
    advance(0.16);
    expect(joint('Hip').y).toBeGreaterThan(start.y);
    visual.landCast('W');
    visual.update(16, idle);
    expect(joint('Hip').y).toBeLessThan(start.y - 0.3);
  });

  it('holds both hands overhead, then drops into the slam on detonation', async () => {
    const { visual, joint, advance, template } = await brawler();
    const zone = DAIN.abilities.R.spec;
    if (zone.kind !== 'zone') throw new Error('expected Emberfall');
    const start = joint('Hip');
    visual.playCast('R');
    advance(0.45);
    const step = joint('R_Foot');
    advance(0.4);
    expect(joint('R_Foot').distanceTo(step)).toBeGreaterThan(0.5);
    for (const side of ['L', 'R'])
      expect(joint(`${side}_Hand`).y).toBeGreaterThan(joint('Head').y + 0.5);
    advance(zone.detonateDelay! - 0.85);
    expect(template.def.authoredTiming?.spellRelease?.R).toBe(zone.detonateDelay);
    expect(joint('R_Hand').y).toBeLessThan(joint('Hip').y);
    expect(joint('Hip').y).toBeLessThan(start.y - 0.4);
  });
});

it.each(['Q', 'W'] as const)('faces the visible %s dash before the cast effect is drawn', (key) => {
  const pos = { x: 2, z: 5 };
  const caster = { id: 8, kind: 'champion', championId: 'dain', pos };
  const t = { prev: { x: 2.8, z: 5 }, curr: pos, yaw: 0 };
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    followId: 8,
    viewerTeam: 0,
    tracked: new Map([[8, t]]),
    championVisuals: new Map(),
    flashMarker: vi.fn(),
    world: { units: new Map([[8, caster]]), championDef: () => DAIN, isVisible: () => true },
  });
  const effect = vi.spyOn(SPELL_VFX[`dain_${key}`]!, 'castFx').mockImplementation(() => {});
  try {
    Renderer.prototype.onCombatNotes.call(renderer, {
      golds: [],
      hits: [],
      attacks: [],
      casts: [{ unitId: 8, key }],
    });
    expect(t.yaw).toBeCloseTo(-Math.PI / 2);
    expect(effect.mock.calls[0]?.[3]).toBeCloseTo(-1);
  } finally {
    effect.mockRestore();
  }
});
