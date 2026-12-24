import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { pose } from './champion_pose';

// One measure for each fault her clips once had, in shares of her height, +Z ahead.
type At = Record<string, THREE.Vector3> & { turn: number };
const JOINTS = ['Hip', 'Head', 'Spine02', 'Pelvis'].concat(
  ['L_', 'R_'].flatMap((s) =>
    ['Upperarm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].map((j) => s + j),
  ),
);
const clips = new Map<string, At[]>();
let mesh: THREE.SkinnedMesh;
const span = (v: number[]) => Math.max(...v) - Math.min(...v);
const clip = (name: string) => clips.get(name)!;

beforeAll(async () => {
  const { rig, template } = await pose('ysmer');
  mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  for (const c of template.clips.values()) {
    const action = mixer.clipAction(c).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    const frames: At[] = [];
    for (let f = 0; f <= Math.round(c.duration * 24); f++) {
      mixer.setTime(f / 24);
      rig.updateMatrixWorld(true);
      const at = { turn: 0 } as At;
      for (const n of JOINTS)
        at[n] = rig
          .getObjectByName(n)!
          .getWorldPosition(new THREE.Vector3())
          .divideScalar(template.def.height);
      const across = (a: string, b: string) =>
        Math.atan2(at[b]!.z - at[a]!.z, at[a]!.x - at[b]!.x) * THREE.MathUtils.RAD2DEG;
      at.turn = across('L_Upperarm', 'R_Upperarm') - across('L_Thigh', 'R_Thigh');
      frames.push(at);
    }
    clips.set(c.name, frames);
    action.stop();
  }
});

describe('Ysmer in motion', () => {
  it('walks on two close tracks, her weight and shoulders moving, both arms swinging', () => {
    const walk = clip('Walk');
    for (const p of walk) expect(p.L_Foot!.x - p.R_Foot!.x).toBeLessThan(0.1);
    expect(span(walk.map((p) => p.Hip!.x))).toBeGreaterThan(0.04);
    expect(span(walk.map((p) => p.turn))).toBeGreaterThan(10);
    const free = walk.map((p) => p.L_Hand!.z - p.L_Thigh!.z);
    expect(Math.max(...free)).toBeGreaterThan(0.08);
    expect(Math.min(...free)).toBeLessThan(-0.08);
    expect(span(walk.map((p) => p.R_Hand!.z - p.Hip!.z))).toBeGreaterThan(0.1);
  });

  it('keeps her elbows by her ribs at rest and on the walk', () => {
    for (const name of ['Idle', 'Walk'])
      for (const p of clip(name))
        for (const s of ['L_', 'R_']) {
          const arm = p[`${s}Forearm`]!.clone().sub(p[`${s}Upperarm`]!);
          const out = Math.atan2(Math.abs(arm.x), -arm.y) * THREE.MathUtils.RAD2DEG;
          expect(out, `${name} ${s}`).toBeLessThan(24);
        }
  });

  it('breathes and shifts her weight when she stands', () => {
    const idle = clip('Idle');
    expect(span(idle.map((p) => p.Hip!.x))).toBeGreaterThan(0.015);
    for (const s of ['L_', 'R_'])
      expect(span(idle.map((p) => p[`${s}Hand`]!.z))).toBeGreaterThan(0.005);
    expect(idle[0]!.L_Foot!.z - idle[0]!.R_Foot!.z).toBeGreaterThan(0.03);
  });

  it('winds up behind the shoulder and strikes with a straight arm', () => {
    const attack = clip('Attack');
    expect(attack[4]!.R_Hand!.z).toBeLessThan(attack[4]!.Spine02!.z - 0.05);
    const blow = attack[8]!;
    expect(blow.R_Hand!.distanceTo(blow.R_Upperarm!)).toBeGreaterThan(0.225);
  });

  it('steps into every gesture with the foot opposite the staff', () => {
    for (const [name, beat] of [
      ['Attack', 8],
      ['Cast_Q', 2],
      ['Cast_W', 2],
      ['Cast_E', 2],
      ['Cast_R', 8],
    ] as const) {
      const [stand, blow] = [clip(name)[0]!, clip(name)[beat]!];
      expect(blow.L_Foot!.z - stand.L_Foot!.z, name).toBeGreaterThan(0.1);
      expect(blow.Hip!.z - stand.Hip!.z, name).toBeGreaterThan(0.03);
    }
  });

  it('lowers the staff hand in one arc after Wick Shot and Changeling Spark', () => {
    for (const name of ['Cast_Q', 'Cast_E']) {
      const after = clip(name).slice(4);
      const low = after[0]!.R_Hand!.y;
      for (const p of after) expect(p.R_Hand!.y, name).toBeLessThan(low + 0.03);
    }
  });

  it('opens In My Stead with both arms high and level', () => {
    const p = clip('Cast_R')[8]!;
    for (const s of ['L_', 'R_']) {
      expect(p[`${s}Hand`]!.y - p[`${s}Upperarm`]!.y).toBeGreaterThan(0.08);
      expect(p[`${s}Hand`]!.distanceTo(p[`${s}Upperarm`]!)).toBeGreaterThan(0.225);
    }
    expect(Math.abs(p.L_Hand!.y - p.R_Hand!.y)).toBeLessThan(0.05);
  });

  it('takes a blow with her arms in, and dies all the way down', () => {
    const hit = clip('Hit');
    expect(hit[2]!.Head!.z).toBeLessThan(hit[0]!.Head!.z - 0.08);
    for (const p of [...hit, ...clip('Death')])
      for (const s of ['L_', 'R_'])
        expect(p[`${s}Hand`]!.y).toBeLessThan(p[`${s}Upperarm`]!.y - 0.02);
    const end = clip('Death').at(-1)!;
    expect(end.Head!.y).toBeLessThan(0.3);
    expect(end.Hip!.y).toBeLessThan(0.3);
    expect(end.L_Hand!.y).toBeLessThan(0.12);
    expect(clip('Death')[5]!.L_Calf!.y).toBeLessThan(0.24);
  });

  it('hangs the coat on its own bones, one closed cloth', () => {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const seen = new Map<string, string>();
    let cloth = 0;
    for (let i = 0; i < position!.count; i++) {
      const skin = [0, 1, 2, 3]
        .map((j) => ({
          n: mesh.skeleton.bones[skinIndex!.getComponent(i, j)]!.name,
          w: skinWeight!.getComponent(i, j),
        }))
        .filter((s) => s.w > 0.02)
        .sort((a, b) => (a.n < b.n ? -1 : 1));
      if (!skin.some((s) => s.n.startsWith('Coat'))) continue;
      cloth++;
      for (const s of skin) expect(s.n).toMatch(/^(Coat|Hip)/);
      // Where two pieces of cloth touch they carry the same weights, so no seam opens.
      const key = [position!.getX(i), position!.getY(i), position!.getZ(i)]
        .map((c) => c.toFixed(5))
        .join();
      const weights = skin.map((s) => `${s.n} ${s.w.toFixed(1)}`).join();
      const other = seen.get(key);
      if (other) expect(weights).toBe(other);
      seen.set(key, weights);
    }
    expect(cloth).toBeGreaterThan(3000);
  });
});
