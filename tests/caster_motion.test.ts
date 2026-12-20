import * as T from 'three';
import { expect, it } from 'vitest';
import { weaponPoint } from '../src/render/champions/launch';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { CHAMPIONS } from '../src/sim/content/champions';
import { idle, pose } from './champion_pose';

for (const id of ['sylra', 'elowen'] as const) {
  const sylra = id === 'sylra';
  const def = CHAMPIONS[id]!;
  const r = def.abilities.R.spec;
  const detonation = r.kind === 'zone' ? r.detonateDelay : undefined;
  for (const key of ['A', 'Q', 'W', 'E', 'R', 'Hit'] as const) {
    it(`${id} ${key} carries the gesture through movement, a turn and a hit`, async () => {
      for (const mirrored of [true, false]) {
        const scene = new T.Scene();
        scene.scale.z = mirrored ? -1 : 1;
        scene.position.set(1, 2, -7);
        const { root, rig, template, visual } = await pose(id, scene);
        const point = (name: string) =>
          root.worldToLocal(rig.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
        function read() {
          const hip = point(sylra ? 'DEF-spine' : 'Hip');
          const axis = point(sylra ? 'DEF-shoulderL' : 'L_Clavicle').sub(
            point(sylra ? 'DEF-shoulderR' : 'R_Clavicle'),
          );
          return {
            hip,
            lead: point(sylra ? 'DEF-spine006' : 'Head').z - hip.z,
            turn: Math.atan2(-axis.z, axis.x),
          };
        }
        const input = { ...idle, moving: mirrored, speed: def.base.moveSpeed };
        const base = read();
        visual.update(260, input);
        const beat =
          key === 'A'
            ? attackWindupSeconds(def.base.attackSpeed)
            : key === 'R' && detonation
              ? detonation
              : 2 / 24;
        if (key === 'A') visual.playAttack(beat);
        else if (key === 'Hit') {
          expect(template.def.clips.hit).toBe('Hit');
          visual.playHit();
        } else {
          expect(template.def.authoredTiming?.spellRelease?.[key]).toBe(beat);
          visual.playCast(key);
        }
        for (let i = 1; i <= 20; i++) {
          root.rotation.y = i > 2 ? 1.9 : 0;
          visual.update(beat * 50, input);
          if (i === 3) visual.playHit();
        }
        scene.updateMatrixWorld(true);
        const now = read();
        expect(now.hip.distanceTo(base.hip)).toBeGreaterThan(sylra ? 0.023 : 0.09);
        expect(Math.abs(now.turn - base.turn) + Math.abs(now.lead - base.lead)).toBeGreaterThan(
          0.03,
        );
        if (!sylra && key === 'E') {
          expect(template.def.faceStep).toBe(true);
          expect(now.lead - base.lead).toBeGreaterThan(0.06);
        }
        if (key === 'Q' || key === 'A') {
          const exit = root.worldToLocal(scene.localToWorld(weaponPoint(scene, visual)!));
          expect(exit.z).toBeGreaterThan(key === 'A' ? 1 : sylra ? 1.95 : 1.3);
          if (sylra) {
            const staff = rig.getObjectByName('Sylra_Staff')!;
            const wrist = point('DEF-handR');
            const axis = new T.Line3(
              ...([0.3, 0.7].map((y) =>
                root.worldToLocal(staff.localToWorld(new T.Vector3(0, y, 0))),
              ) as [T.Vector3, T.Vector3]),
            );
            expect(
              axis.closestPointToPoint(wrist, true, new T.Vector3()).distanceTo(wrist),
            ).toBeLessThan(0.31);
          } else {
            const hand = rig.getObjectByName('Elowen_Body') as T.SkinnedMesh;
            let gap = Infinity;
            for (let i = 0; i < hand.geometry.getAttribute('position').count; i++) {
              const p = root.worldToLocal(
                hand.localToWorld(hand.getVertexPosition(i, new T.Vector3())),
              );
              gap = Math.min(gap, p.distanceTo(exit));
            }
            expect(gap).toBeLessThan(0.109);
          }
        }
        for (let i = 0; i < 40; i++) visual.update(100, idle);
        expect(read().hip.distanceTo(base.hip)).toBeLessThan(sylra ? 0.13 : 0.45);
        visual.dispose();
      }
    });
  }
}

it('sylra plants each loaded toe at the speed of the walk', async () => {
  const { rig, template, visual, root } = await pose('sylra');
  const mixer = new T.AnimationMixer(rig);
  mixer.clipAction(template.clips.get('Walk')!).play();
  for (const side of ['Left', 'Right']) {
    const mesh = rig.getObjectByName(`Sylra_Leg${side}`) as T.SkinnedMesh;
    const toe = new T.Vector3();
    let start = 0,
      foot = 0;
    for (let f = 5; f <= 9; f++) {
      mixer.setTime((f + (side === 'Left' ? 0 : 10)) / 24);
      root.updateMatrixWorld(true);
      const position = (i: number) => mesh.localToWorld(mesh.getVertexPosition(i, toe));
      if (f === 5) {
        let low = Infinity;
        for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) {
          if (position(i).y < low) {
            low = toe.y;
            foot = i;
          }
        }
        start = position(foot).z;
      }
      const at = position(foot);
      expect(at.y).toBeLessThan(0.065);
      expect(Math.abs(at.z - start + ((f - 5) * template.def.runSpeed!) / 24)).toBeLessThan(0.022);
    }
  }
  visual.dispose();
});
it('sylra keeps the staff against the right hand until she lets go', async () => {
  const { rig, template, visual, root } = await pose('sylra');
  const mixer = new T.AnimationMixer(rig);
  const staff = rig.getObjectByName('Sylra_Staff')!;
  const arm = rig.getObjectByName('Sylra_ArmRight') as T.SkinnedMesh;
  const fingers = arm.geometry.getAttribute('skinIndex');
  const grip = Array.from({ length: fingers.count }, (_, i) => i).filter((i) =>
    /hand|thumb|f_/.test(arm.skeleton.bones[fingers.getX(i)]!.name),
  );
  expect(grip.length).toBeGreaterThan(50);
  for (const clip of template.clips.values()) {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    let worst = 0;
    for (let f = 0; f < Math.round(24 * clip.duration); f++) {
      if (clip.name === 'Death' && f > 10) break;
      mixer.setTime(f / 24);
      root.updateMatrixWorld(true);
      let gap = Infinity;
      for (const i of grip) {
        const p = staff.worldToLocal(arm.localToWorld(arm.getVertexPosition(i, new T.Vector3())));
        if (Math.abs(p.y - 0.51) < 0.12) gap = Math.min(gap, Math.hypot(p.x, p.z));
      }
      worst = Math.max(worst, gap);
    }
    expect.soft(worst, clip.name).toBeLessThan(0.019);
  }
  visual.dispose();
}, 20000);
