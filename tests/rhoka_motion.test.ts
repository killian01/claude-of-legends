import * as T from 'three';
import { expect, it, vi } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { strikePoint, traveling } from '../src/render/champions/heavy_melee';
import { Renderer } from '../src/render/renderer';
import { DuelMotion } from '../src/render/vfx/duel';
import type { VfxSystem } from '../src/render/vfx/system';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { RHOKA } from '../src/sim/content/champions/rhoka';
import { Sim } from '../src/sim/sim';
import { idle, pose } from './champion_pose';

const { base, abilities } = RHOKA;
const dash = abilities.Q.spec;
if (dash.kind !== 'dash' || !dash.speed) throw Error('Pounce');
const speed = dash.speed;
const radius = dash.landRadius;
const flight = dash.range / speed;
const wind = attackWindupSeconds(base.attackSpeed);
const run = { ...idle, moving: true, speed: base.moveSpeed };

async function raptor() {
  const scene = new T.Scene();
  scene.scale.z = -1;
  const actor = await pose('rhoka', scene);
  const { root, rig } = actor;
  const pt = (n: string) =>
    root.worldToLocal(rig.getObjectByName(n)!.getWorldPosition(new T.Vector3()));
  function read() {
    const hip = pt('Hips');
    const spine = pt('Shoulders').sub(pt('Torso'));
    return { hip, lead: pt('Head').z - hip.z, yaw: Math.atan2(spine.x, spine.z) };
  }
  return { ...actor, scene, read, pt };
}

it('puts the right claw and flash together at the target edge, including in frenzy', async () => {
  for (const pace of [1, 1.6]) {
    const { visual, root, rig, scene, pt } = await raptor();
    const mesh = rig.getObjectByName('BodyPaint') as T.SkinnedMesh;
    const points = Array.from(
      { length: mesh.geometry.getAttribute('position').count },
      (_, i) => i,
    ).filter((i) =>
      mesh.skeleton.bones[mesh.geometry.getAttribute('skinIndex').getX(i)]!.name.startsWith(
        'FrontFoot',
      ),
    );
    const edge = base.attackRange + base.radius;
    const time = attackWindupSeconds(base.attackSpeed * pace);
    visual.playAttack(time);
    for (let f = 1; f <= 90; f++) {
      visual.update((time * 1000) / 40, idle);
      root.updateMatrixWorld(true);
      const tips = points.map((i) =>
        root.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3()))),
      );
      expect(Math.max(...tips.map((p) => Math.hypot(p.x, p.z)))).toBeLessThan(edge + 0.025);
      if (f === 40) {
        const tip = pt('Talon');
        expect(Math.min(...tips.map((p) => p.distanceTo(tip)))).toBeLessThan(0.001);
        expect(Math.hypot(tip.x, tip.z - edge)).toBeLessThan(0.01);
        expect(strikePoint('rhoka', root, visual)!.distanceTo(tip)).toBeLessThan(0.001);
        expect(scene.scale.z).toBe(-1);
      }
    }
  }
});

it('keeps the standing claws and the returning toes out of the floor', async () => {
  const { rig, template, root, pt } = await raptor();
  expect(template.def.height).toBe(2.45);
  const mixer = new T.AnimationMixer(rig);
  for (const [name, frames] of Object.entries({
    Idle: 40,
    Run: 14,
    Attack: 18,
    Cast_Q: 18,
    Cast_W: 19,
    Cast_E: 16,
    Cast_R: 18,
    Hit: 9,
    Death: 13,
  })) {
    const clip = template.clips.get(name)!;
    expect(clip.duration, name).toBeCloseTo(frames / 24, 5);
    const act = mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play();
    act.clampWhenFinished = true;
    for (let f = 0; f <= frames * 2; f++) {
      mixer.setTime(f / 48);
      const box = new T.Box3().setFromObject(root, true);
      expect(box.min.y, name).toBeGreaterThan(-0.001);
      if (name !== 'Cast_Q' || f >= 16) expect(box.min.y, name).toBeLessThan(0.004);
      if (name === 'Attack') expect(-box.min.z).toBeLessThan(base.attackRange + base.radius + 0.21);
    }
    if (name === 'Run') {
      for (const [n, start] of [
        ['BackFootL', 0],
        ['BackFootR', 7],
      ] as const) {
        act.reset().play();
        mixer.setTime(start / 24);
        const p = pt(n);
        for (let i = 1; i <= 14; i++) {
          mixer.setTime((start + i / 2) / 24);
          expect(
            pt(n).distanceTo(p.clone().add(new T.Vector3(0, 0, (-base.moveSpeed * i) / 48))),
          ).toBeLessThan(0.001);
        }
      }
    }
    if (name === 'Run' || name === 'Idle')
      for (const track of clip.tracks) {
        const n = track.getValueSize();
        for (let i = 0; i < n; i++) expect(track.values[i]).toBeCloseTo(track.values.at(i - n)!, 4);
      }
    act.stop();
  }
});

for (const [key, lean, turn] of [
  ['A', 1, 1],
  ['W', -1, -1],
  ['E', -1, -1],
  ['R', 1, 1],
  ['Hit', -1, -1],
] as const) {
  it(`${key} transfers weight through a turn, stride and hit`, async () => {
    for (const moving of [false, true]) {
      const { read, visual, root, pt, template } = await raptor();
      const ref = await raptor();
      const before = read();
      const input = moving ? run : idle;
      visual.update(260, input);
      ref.visual.update(260, input);
      const beat = key === 'A' ? wind : key === 'W' ? abilities.W.windup! : 2 / 24;
      if (key === 'A') {
        expect(template.def.authoredTiming?.attackRelease).toBeCloseTo(wind);
        visual.playAttack(wind);
      } else if (key === 'Hit') visual.playHit();
      else {
        expect(template.def.spellClips?.[key]).toBe(`Cast_${key}`);
        expect(template.def.authoredTiming?.spellRelease?.[key]).toBe(beat);
        visual.playCast(key);
      }
      for (let i = 1; i <= 16; i++) {
        root.rotation.y = i > 1 ? 2.36 : 0;
        const dt = (1000 * beat) / 16;
        visual.update(dt, { ...input, windingUp: key === 'W' && i < 16 });
        ref.visual.update(dt, input);
        if (i === 2) visual.playHit();
        if (moving)
          for (const paw of ['BackFootL', 'BackFootR'])
            expect(pt(paw).distanceTo(ref.pt(paw))).toBeLessThan(0.002);
      }
      const now = read();
      expect(now.hip.distanceTo(before.hip)).toBeGreaterThan(0.115);
      expect((now.lead - before.lead) * lean).toBeGreaterThan(0.048);
      expect((now.yaw - before.yaw) * turn).toBeGreaterThan(0.21);
      visual.update(1000, input);
      visual.update(240, idle);
      expect(read().hip.distanceTo(before.hip)).toBeLessThan(0.065);
    }
  });
}

it.each([1, 0.75, 0.5, 0.25])(
  'leads the jump and plants on landing at %s travel',
  async (fraction) => {
    const { template, visual, read, pt, root } = await raptor();
    expect(template.def.spellClips?.Q).toBe('Cast_Q');
    expect(template.def.authoredTiming?.spellRelease?.Q).toBeCloseTo(flight);
    const before = read();
    visual.update(230, run);
    visual.playCast('Q', flight * fraction);
    for (let i = 1; i <= 12; i++) {
      root.rotation.y = i < 5 ? 2.8 : 0.2;
      visual.update((flight * fraction * 1000) / 12, run);
      if (i === 3) visual.playHit();
      if (i === 1 || i === 6 || i === 12) expect(read().lead - before.lead).toBeGreaterThan(0.1);
      if (i === 6) {
        expect(read().hip.y - before.hip.y).toBeGreaterThan(0.45);
        expect(pt('BackFootL').y).toBeGreaterThan(0.75);
      }
    }
    expect(read().hip.y - before.hip.y).toBeLessThan(-0.25);
    expect(pt('BackFootR').y).toBeLessThan(0.08);
  },
);

it.each([3, 0.6])('lands once at %s through the snapshot and cast note', async (distance) => {
  const sim = new Sim(43);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'rhoka');
  u.abilityRanks.Q = 1;
  const client = new ClientWorld(() => undefined, sim.map);
  const known = new Set<number>();
  const { visual, read } = await raptor();
  const initial = read().hip.y;
  const snap = () => {
    const frame = buildSnapshot(sim, 0, u.id, known, []);
    if (frame.t !== 'snap') throw Error('snapshot');
    client.applyServer(frame);
    return client.units.get(u.id)!;
  };
  const start = { ...snap().pos };
  const duel = new DuelMotion(new T.Group());
  const track = { duel, prev: start, curr: start };
  const spawn = vi.fn();
  const vfx = { rings: { spawn } } as unknown as VfxSystem;
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    world: client,
    vfx,
    followId: u.id,
    viewerTeam: 0,
    tracked: new Map([[u.id, track]]),
    championVisuals: new Map([[u.id, visual]]),
    flashMarker: vi.fn(),
  });
  const ticks = Math.ceil(distance / speed / 0.05);
  expect(sim.castAbility(u.id, 'Q', { x: start.x + distance, z: start.z })).toBe(true);
  for (let i = 1; i <= ticks; i++) {
    sim.tick();
    const mirror = snap();
    track.prev = track.curr;
    track.curr = { ...mirror.pos };
    expect(mirror.activeDash).toBeNull();
    expect(mirror.trail).toBe(i < ticks ? 'rhoka_Q' : undefined);
    duel.sync(mirror, track.prev, sim.time, vfx, true);
    if (i === 1)
      renderer.onCombatNotes({
        golds: [],
        hits: [],
        attacks: [],
        casts: [{ unitId: u.id, key: 'Q' }],
      });
    visual.update(50, { ...run, travelEnded: !traveling(mirror) });
    expect(spawn).toHaveBeenCalledTimes(i === ticks ? 1 : 0);
  }
  expect(spawn.mock.calls[0]!.slice(0, 3)).toEqual([track.curr.x, track.curr.z, radius]);
  expect(read().hip.y - initial).toBeLessThan(-0.2);
});
