import * as T from 'three';
import { expect, it } from 'vitest';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { CHAMPIONS } from '../src/sim/content/champions';
import { idle, pose } from './champion_pose';

const camera = new T.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(0, 40, 24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

function weight(p: T.Vector3[], q: T.Vector3[]) {
  const angles = ([hip, , right, left]: T.Vector3[]) => {
    const chest = left!.clone().lerp(right!, 0.5).sub(hip!);
    return {
      lean: Math.atan2(chest.z, chest.y),
      turn: Math.atan2(right!.z - left!.z, left!.x - right!.x),
    };
  };
  const start = angles(p),
    end = angles(q);
  const distances = Array.from({ length: 8 }, (_, i) => {
    const project = (point: T.Vector3) =>
      point
        .clone()
        .applyAxisAngle(camera.up, (i * Math.PI) / 4)
        .multiply(new T.Vector3(1, 1, -1))
        .project(camera)
        .setZ(0)
        .multiplyScalar(450);
    return Math.sqrt(
      q.reduce((sum, v, k) => sum + project(v).distanceToSquared(project(p[k]!)), 0) / q.length,
    );
  }).sort((a, b) => a - b);
  return {
    hip: q[0]!.clone().sub(p[0]!),
    head: q[1]!.clone().sub(p[1]!),
    lean: end.lean - start.lean,
    turn: end.turn - start.turn,
    pixels: (distances[3]! + distances[4]!) / 2,
  };
}

// Signs along the aim line and around the spine. Compare the body alone
// with the ready pose so the sweep of the staff cannot supply the motion.
it.each([
  ['A', 1, 1],
  ['Q', 1, 1],
  ['W', 1, -1],
  ['E', -1, -1],
  ['R', 1, -1],
] as const)('Sylra carries %s with her weight on the beat', async (key, forward, twist) => {
  for (const moving of [false, true]) {
    const { visual, root, rig, template } = await pose('sylra');
    const read = () =>
      ['DEF-spine', 'DEF-spine006', 'DEF-upper_armR', 'DEF-upper_armL'].map((n) =>
        root.worldToLocal(rig.getObjectByName(n)!.getWorldPosition(new T.Vector3())),
      );
    const ready = read();
    const input = { ...idle, moving, speed: CHAMPIONS.sylra!.base.moveSpeed };
    if (moving) visual.update(260, input);
    const beat =
      key === 'A'
        ? attackWindupSeconds(CHAMPIONS.sylra!.base.attackSpeed)
        : template.def.authoredTiming!.spellRelease![key]!;
    if (key === 'A') visual.playAttack(beat);
    else visual.playCast(key);
    for (let i = 0; i < 20; i++) {
      if (moving && i === 3) {
        root.rotation.y = 1.9;
        visual.playHit();
      }
      visual.update(beat * 50, input);
    }
    const w = weight(ready, read());
    if (!moving && (key === 'Q' || key === 'A')) {
      const estimate = template.def.launches?.[key]?.estimate ?? template.def.muzzle!;
      const tip = new T.Vector3();
      expect(visual.muzzleWorld(tip)).toBe(true);
      expect(
        tip.distanceTo(new T.Vector3(estimate.side, estimate.y, estimate.forward)),
      ).toBeLessThan(0.01);
    }
    expect(w.hip.x * (key === 'E' ? 1 : -1)).toBeGreaterThan(0.05);
    expect(w.hip.length()).toBeGreaterThan(0.12);
    expect(w.lean * forward).toBeGreaterThan(0.06);
    expect(w.turn * twist).toBeGreaterThan(0.075);
    expect(w.head.z * forward).toBeGreaterThan(0.15);
    expect(w.pixels).toBeGreaterThan(4);
    visual.dispose();
  }
});

it('keeps both soles planted through the calls and their recoveries', async () => {
  const { rig, template, visual, root } = await pose('sylra');
  const mixer = new T.AnimationMixer(rig);
  const feet = ['Left', 'Right'].map(
    (side) => rig.getObjectByName(`Sylra_Leg${side}`) as T.SkinnedMesh,
  );
  const point = new T.Vector3();
  for (const clip of template.clips.values()) {
    if (clip.name !== 'Attack' && !clip.name.startsWith('Cast_')) continue;
    const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    mixer.setTime(0);
    root.updateMatrixWorld(true);
    for (const foot of feet) {
      const at = (k: number) => foot.getVertexPosition(k, point).applyMatrix4(foot.matrixWorld);
      let y = Infinity,
        index = 0;
      for (let k = 0; k < foot.geometry.getAttribute('position').count; k++) {
        if (at(k).y < y) {
          index = k;
          y = point.y;
        }
      }
      const start = at(index).clone();
      for (let f = 0; f <= Math.round(clip.duration * 48); f++) {
        mixer.setTime(f / 48);
        root.updateMatrixWorld(true);
        expect(at(index).distanceTo(start), clip.name).toBeLessThan(0.015);
      }
      mixer.setTime(0);
      root.updateMatrixWorld(true);
    }
    action.stop();
  }
  visual.dispose();
});
