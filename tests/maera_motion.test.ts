import * as T from 'three';
import { expect, it } from 'vitest';
import { weaponPoint } from '../src/render/champions/launch';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { MAERA } from '../src/sim/content/champions/maera';
import { idle, pose } from './champion_pose';

const wind = attackWindupSeconds(MAERA.base.attackSpeed);
const speed = MAERA.base.moveSpeed;
const wave = MAERA.abilities.R.windup!;

async function spirit() {
  const scene = new T.Scene();
  scene.scale.z = -1;
  const actor = await pose('maera', scene);
  const point = (name: string) =>
    actor.root.worldToLocal(actor.rig.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
  function read() {
    const core = point('Torso');
    const span = point('Wing1L').sub(point('Wing1R'));
    return { core, lead: point('Head').z - core.z, yaw: Math.atan2(-span.z, span.x) };
  }
  return { ...actor, scene, read, point };
}

it('rides a continuous swell in both loops and settles to the floor in death', async () => {
  const { visual, template, rig, root } = await spirit();
  expect(template.def.height).toBe(1.85);
  expect(template.def.runSpeed).toBe(speed);
  for (const [name, frames] of Object.entries({
    Idle: 36,
    Fly: 18,
    Attack: 18,
    Cast_Q: 16,
    Cast_W: 18,
    Cast_E: 16,
    Cast_R: 26,
    Hit: 9,
    Death: 13,
  })) {
    const clip = template.clips.get(name)!;
    expect(clip.duration, name).toBeCloseTo(frames / 24, 5);
    const mixer = new T.AnimationMixer(rig);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(T.LoopOnce, 1).play();
    const low = [];
    for (let i = 0; i <= frames * 2; i++) {
      mixer.setTime(i / 48);
      low.push(new T.Box3().setFromObject(root, true).min.y);
    }
    if (name === 'Death') expect(low.at(-1)).toBeCloseTo(0, 2);
    else {
      expect(Math.min(...low)).toBeGreaterThan(0.19);
      expect(Math.max(...low)).toBeLessThan(0.41);
      for (const track of clip.tracks) {
        const n = track.getValueSize();
        for (let i = 0; i < n; i++)
          expect(track.values[i], name).toBeCloseTo(track.values.at(i - n)!, 4);
      }
    }
    if (name === 'Fly' || name === 'Idle') {
      expect(Math.min(...low)).toBeGreaterThan(0.26);
      expect(Math.max(...low) - Math.min(...low)).toBeGreaterThan(0.025);
      expect(Math.max(...low)).toBeLessThan(0.35);
    }
    mixer.stopAllAction();
  }
  visual.dispose();
});

for (const [key, lean, turn] of [
  ['A', 1, 0],
  ['Q', 1, 1],
  ['W', -1, -1],
  ['E', -1, 1],
  ['R', 1, -1],
  ['Hit', -1, -1],
] as const) {
  it(`${key} moves the core, head and fins together at release`, async () => {
    for (const moving of [false, true]) {
      const { template, visual, root, scene, rig, read, point } = await spirit();
      const base = read();
      const input = { ...idle, moving, speed };
      visual.update(260, input);
      const beat = key === 'A' ? wind : key === 'R' ? wave : 2 / 24;
      if (key === 'A') {
        expect(template.def.authoredTiming?.attackRelease).toBeCloseTo(wind);
        visual.playAttack(wind);
      } else if (key === 'Hit') visual.playHit();
      else {
        expect(template.def.spellClips?.[key]).toBe(`Cast_${key}`);
        expect(template.def.authoredTiming?.spellRelease?.[key]).toBe(beat);
        visual.playCast(key);
      }
      for (let i = 1; i <= 12; i++) {
        root.rotation.y = i > 1 ? 2.36 : 0;
        visual.update((beat * 1000) / 12, { ...input, windingUp: key === 'R' && i < 12 });
        if (i === 2) visual.playHit();
      }
      const now = read();
      expect(now.core.distanceTo(base.core)).toBeGreaterThan(0.095);
      expect((now.lead - base.lead) * lean).toBeGreaterThan(0.061);
      if (turn) expect((now.yaw - base.yaw) * turn).toBeGreaterThan(0.12);
      if (key === 'A') {
        const exit = root.worldToLocal(scene.localToWorld(weaponPoint(scene, visual)!));
        expect(exit.distanceTo(point('Pearl'))).toBeLessThan(0.001);
        expect(exit.z).toBeCloseTo(0.4338, 2);
        // Check the front of the painted pearl independently of the named node.
        scene.updateMatrixWorld(true);
        const mesh = rig.getObjectByName('BodyPaint') as T.SkinnedMesh;
        const positions = mesh.geometry.getAttribute('position');
        const joints = mesh.geometry.getAttribute('skinIndex');
        const face = new T.Box3();
        let front = -Infinity;
        for (let i = 0; i < positions.count; i++) {
          if (mesh.skeleton.bones[joints.getX(i)]!.name !== 'Pearl') continue;
          const z = positions.getZ(i);
          if (z > front + 1e-5) face.makeEmpty();
          front = Math.max(front, z);
          if (z >= front - 1e-5)
            face.expandByPoint(
              root.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3()))),
            );
        }
        expect(exit.distanceTo(face.getCenter(new T.Vector3()))).toBeLessThan(0.01);
      }
      visual.update(1200, input);
      visual.update(250, idle);
      expect(read().core.distanceTo(base.core)).toBeLessThan(0.08);
    }
  });
}
