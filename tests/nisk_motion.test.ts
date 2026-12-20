import * as T from 'three';
import { expect, it, vi } from 'vitest';
import { launchExit } from '../src/render/champions/launch';
import { spellVisualOf } from '../src/render/vfx/catalog';
import type { VfxSystem } from '../src/render/vfx/system';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { CHAMPIONS } from '../src/sim/content/champions';
import { idle, pose } from './champion_pose';

const NISK = CHAMPIONS.nisk!;
const wind = attackWindupSeconds(NISK.base.attackSpeed);

async function scout(mirrored: boolean) {
  const scene = new T.Scene();
  if (mirrored) scene.scale.z = -1;
  const actor = await pose('nisk', scene);
  const { root, rig, anchors } = actor;
  const at = (name: string) =>
    root.worldToLocal(rig.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
  function trunk() {
    const hip = at('Body'),
      span = at('ArmL').sub(at('ArmR'));
    return { hip, lead: at('Head').z - hip.z, yaw: Math.atan2(-span.z, span.x) };
  }
  const mesh = rig.getObjectByName('BodyPaint') as T.SkinnedMesh;
  const pos = mesh.geometry.getAttribute('position');
  // Follow the underside of the painted mouth seam on the posed head.
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox!;
  const scale = 1.55 / (box.max.y - box.min.y);
  let mark = 0,
    dist = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const d = new T.Vector3()
      .fromBufferAttribute(pos, i)
      .multiplyScalar(scale)
      .distanceTo(new T.Vector3(0, 0.993, 0.35));
    if (d < dist) {
      dist = d;
      mark = i;
    }
  }
  const reed = anchors[0]!.prop;
  const tube = (y: number) => root.worldToLocal(reed.localToWorld(new T.Vector3(0, y, 0)));
  function seal() {
    root.updateMatrixWorld(true);
    const lip = root.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(mark, new T.Vector3())));
    expect(tube(-0.22).distanceTo(lip)).toBeLessThan(0.025);
    expect(
      tube(1.13)
        .sub(tube(-0.22))
        .distanceTo(new T.Vector3(0, 0, 1.35)),
    ).toBeLessThan(0.005);
    for (const hand of ['ArmR_end', 'ArmL_end'])
      expect(tube(0).distanceTo(at(hand))).toBeLessThan(0.16);
  }
  return { ...actor, scene, at, trunk, seal, tube };
}

it('keeps the goblin small and times the distinct gestures', async () => {
  const { template } = await scout(false);
  expect(template.def.height).toBe(1.55);
  expect(template.def.authoredTiming?.attackRelease).toBeCloseTo(wind);
  for (const [name, frames] of Object.entries({
    Idle: 36,
    Run: 8,
    Attack: 17.4,
    Cast_Q: 13,
    Cast_W: 12,
    Cast_E: 15,
    Cast_R: 15,
    Hit: 9,
    Death: 13,
  })) {
    const clip = template.clips.get(name)!;
    expect(clip?.duration, name).toBeCloseTo(frames / 24, 4);
    if (name === 'Death') continue;
    for (const t of clip.tracks) {
      const n = t.getValueSize();
      const base = template.clips
        .get(name === 'Run' ? 'Run' : 'Idle')!
        .tracks.find((v) => v.name === t.name)!;
      const a = base.values.slice(0, n);
      for (const b of [t.values.slice(0, n), t.values.slice(-n)]) {
        if (n === 4)
          expect(
            Math.abs(new T.Quaternion().fromArray(a).dot(new T.Quaternion().fromArray(b))),
            name,
          ).toBeCloseTo(1, 4);
        else for (let j = 0; j < n; j++) expect(a[j], name).toBeCloseTo(b[j]!, 4);
      }
    }
  }
});
for (const [key, lean, turn] of [
  ['A', 1, 1],
  ['Q', 1, -1],
  ['W', 1, 1],
  ['E', -1, 1],
  ['R', 1, -1],
  ['Hit', -1, -1],
] as const) {
  it(`${key} transfers weight through a hit, a turn and a change of pace`, async () => {
    for (const mirrored of [true, false]) {
      const { template, visual, scene, trunk, root, seal, tube } = await scout(mirrored);
      const base = trunk();
      const input = { ...idle, moving: mirrored, speed: 3.7 };
      visual.update(240, input);
      const beat =
        key === 'A' ? attackWindupSeconds(mirrored ? 1.34 : NISK.base.attackSpeed) : 2 / 24;
      if (key === 'A') visual.playAttack(beat);
      else if (key === 'Hit') visual.playHit();
      else {
        expect(template.def.spellClips?.[key]).toBe(`Cast_${key}`);
        expect(template.def.authoredTiming?.spellRelease?.[key]).toBe(2 / 24);
        visual.playCast(key);
      }
      const release = key === 'Q' ? 1 : 6;
      for (let i = 1; i <= 12; i++) {
        root.rotation.y = i > 1 ? -0.7 : 2.8;
        visual.update((beat * 1000) / 6, input);
        if (i === 2) visual.playHit();
        if (i === release) {
          if (key === 'Q' || key === 'A') {
            const exit = launchExit(scene, visual, `nisk_${key}`)!;
            seal();
            expect(exit.distanceTo(tube(1.13).applyMatrix4(root.matrix))).toBeLessThan(0.001);
          }
          const now = trunk();
          expect(now.hip.distanceTo(base.hip)).toBeGreaterThan(0.07);
          expect((now.lead - base.lead) * lean).toBeGreaterThan(0.035);
          expect((now.yaw - base.yaw) * turn).toBeGreaterThan(0.07);
        }
        expect(tube(1.13).y).toBeGreaterThan(0);
      }
      visual.update(700, idle);
      visual.update(250, idle);
      expect(trunk().hip.distanceTo(base.hip)).toBeLessThan(0.04);
    }
  });
}
it('plants each toe at the movement speed without restarting on casts', async () => {
  const { scene, visual, root, rig, template } = await scout(true);
  const speed = template.def.runSpeed!;
  expect(speed).toBe(NISK.base.moveSpeed);
  const body = rig.getObjectByName('BodyPaint') as T.SkinnedMesh;
  const positions = body.geometry.getAttribute('position');
  const toes = Array.from({ length: positions.count }, (_, i) => i).filter(
    (i) => positions.getY(i) < 0.022,
  );
  expect(toes.length).toBeGreaterThan(2);
  function sole() {
    root.updateMatrixWorld(true);
    const verts = toes.map((i) =>
      root.worldToLocal(body.localToWorld(body.getVertexPosition(i, new T.Vector3()))),
    );
    return [1, -1].map((side) =>
      verts.filter((p) => p.x * side > 0).reduce((a, b) => (a.y < b.y ? a : b)),
    );
  }
  for (const pace of [1, 1.45]) {
    const run = { ...idle, moving: true, speed: speed * pace };
    visual.update(1000 / 3 / pace, run);
    for (const key of ['W', 'Q', 'E', 'R'] as const) {
      let prev = sole();
      for (let f = 1; f <= 16; f++) {
        if (f === 2) visual.playCast(key);
        visual.update(1000 / 48 / pace, run);
        if (f === 2 && key === 'Q') launchExit(scene, visual, 'nisk_Q');
        const now = sole();
        for (const side of [0, 1]) {
          expect(now[side]!.y).toBeGreaterThanOrEqual(0);
          if ((side === 0 && f <= 6) || (side === 1 && f > 8 && f <= 14)) {
            expect(now[side]!.y).toBeLessThan(0.015);
            expect(prev[side]!.z - now[side]!.z).toBeCloseTo(speed / 48, 3);
          }
        }
        prev = now;
      }
    }
  }
});
it('starts the poison spray on the event and lights the posed rim on the dip', async () => {
  const { visual, tube, root } = await scout(false);
  const spray = vi.fn(),
    glow = vi.fn(),
    schedule = vi.fn();
  const fx = {
    particles: { spawn: spray },
    glowFlash: glow,
    schedule,
    groundAt: () => 0,
  } as unknown as VfxSystem;
  const caster = { holder: root, at: () => ({ x: 0, z: 0 }), muzzle: () => tube(1.13) };
  spellVisualOf('nisk_E')!.castFx!(fx, 0, 0, 0, 1, { main: 0, glow: 0 }, 0, 0, caster);
  expect(spray).toHaveBeenCalled();
  expect(glow).not.toHaveBeenCalled();
  const [time, flash] = schedule.mock.calls[0]!;
  expect(time).toBeCloseTo(2000 / 24);
  visual.playCast('E');
  visual.update(time, idle);
  flash();
  expect(glow.mock.calls[0]!.slice(0, 3)).toEqual(tube(1.13).toArray());
});
