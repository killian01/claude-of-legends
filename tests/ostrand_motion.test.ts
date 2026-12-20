import * as T from 'three';
import { expect, it } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { strikePoint, traveling, vaultDuration } from '../src/render/champions/heavy_melee';
import { launchExit, weaponPoint } from '../src/render/champions/launch';
import { Renderer } from '../src/render/renderer';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { OSTRAND } from '../src/sim/content/champions/ostrand';
import { Sim } from '../src/sim/sim';
import { boots } from './boot_contact';
import { idle, pose } from './champion_pose';

const wind = attackWindupSeconds(OSTRAND.base.attackSpeed);

async function knight(mirror = false) {
  const scene = new T.Scene();
  if (mirror) scene.scale.z = -1;
  const actor = await pose('ostrand', scene);
  const point = (name: string) =>
    actor.root.worldToLocal(actor.rig.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
  function trunk() {
    const hip = point('hips'),
      span = point('upperarml').sub(point('upperarmr'));
    return { hip, lead: point('head').z - hip.z, yaw: Math.atan2(-span.z, span.x) };
  }
  return { ...actor, scene, point, trunk };
}
it('sets the flash and point on the edge at impact without sweeping past it', async () => {
  const { visual, root, scene } = await knight(true);
  const edge = OSTRAND.base.attackRange + OSTRAND.base.radius;
  visual.playAttack(wind);
  for (let i = 1; i <= 88; i++) {
    visual.update((wind * 1000) / 40, idle);
    const tip = weaponPoint(scene, visual)!;
    expect(Math.hypot(tip.x, tip.z)).toBeLessThan(edge + 0.21);
    if (i === 40) {
      expect(Math.hypot(tip.x, tip.z - edge)).toBeLessThan(0.05);
      expect(strikePoint('ostrand', root, visual)?.distanceTo(tip)).toBeLessThan(0.001);
    }
  }
});
it('keeps the keyed clocks and both boot soles, including the returning toes', async () => {
  const { template, rig, point } = await knight();
  const def = template.def;
  expect(def.height).toBe(4);
  expect(def.authoredTiming?.attackRelease).toBeCloseTo(wind);
  expect(def.flight?.recast).toEqual({ clip: 'Pursuit', landing: 8 / 24 });
  for (const [clip, end] of Object.entries({
    Idle: 48,
    Walk: 16,
    Attack: 18,
    Cast_Q: 16,
    Cast_W: 18,
    Cast_E: 16,
    Pursuit: 16,
    Cast_R: 22,
    Hit: 9,
    Death: 13,
  })) {
    expect(template.clips.get(clip)?.duration, clip).toBeCloseTo(end / 24, 4);
  }
  const mixer = new T.AnimationMixer(rig);
  mixer.clipAction(template.clips.get(def.clips.run)!).play();
  for (const [foot, start] of [
    ['footl', 0],
    ['footr', 8],
  ] as const) {
    mixer.setTime(start / 24);
    const base = point(foot);
    for (let i = 1; i <= 16; i++) {
      mixer.setTime((start + i / 2) / 24);
      expect(
        point(foot).distanceTo(base.clone().add(new T.Vector3(0, 0, (-def.runSpeed! * i) / 48))),
      ).toBeLessThan(0.01);
    }
  }
  await boots('ostrand', 'Pursuit');
});
for (const [key, lean, turn] of [
  ['A', 1, 1],
  ['Q', 1, 1],
  ['W', 1, -1],
  ['E', 1, -1],
  ['R', -1, 1],
  ['Hit', -1, -1],
] as const) {
  it(`${key} transfers weight and keeps the grip through a turn, a stride and a hit`, async () => {
    for (const moving of [false, true]) {
      const pair = await Promise.all([knight(), knight(true)]);
      const tips = [];
      for (const { root, trunk, visual, scene, anchors, point, template } of pair) {
        const before = trunk();
        const input = { ...idle, moving, speed: 3.7 };
        visual.update(260, input);
        if (key === 'A') visual.playAttack(wind);
        else if (key === 'Hit') visual.playHit();
        else {
          expect(template.def.spellClips?.[key]).toBe(`Cast_${key}`);
          expect(template.def.authoredTiming?.spellRelease?.[key]).toBe(2 / 24);
          visual.playCast(key);
        }
        const beat = key === 'A' ? wind : 2 / 24;
        const path = [];
        for (let i = 1; i <= 72; i++) {
          root.rotation.y = i > 1 ? 2.36 : 0;
          visual.update((beat * 1000) / 6, input);
          if (i === 1 && (key === 'Q' || key === 'E')) launchExit(scene, visual, `ostrand_${key}`);
          if (i === 2) visual.playHit();
          const tip = weaponPoint(scene, visual)!;
          path.push(tip);
          expect(tip.y).toBeGreaterThan(0);
          const palm = root.worldToLocal(anchors[0]!.prop.getWorldPosition(new T.Vector3()));
          expect(palm.distanceTo(point('handslotr'))).toBeLessThan(0.001);
          if (i === (key === 'Q' || key === 'E' ? 1 : 6)) {
            const now = trunk();
            expect(now.hip.distanceTo(before.hip)).toBeGreaterThan(0.13);
            expect((now.lead - before.lead) * lean).toBeGreaterThan(0.105);
            expect((now.yaw - before.yaw) * turn).toBeGreaterThan(0.18);
          }
        }
        tips.push(path);
        visual.update(600, idle);
        visual.update(200, idle);
        expect(trunk().hip.distanceTo(before.hip)).toBeLessThan(0.07);
      }
      for (const [i, p] of tips[0]!.entries())
        expect(p.distanceTo(tips[1]![i]!)).toBeLessThan(0.001);
    }
  });
}
it('fits Pursuit to the second E and carries the spring through the mirror', async () => {
  const sim = new Sim(47);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'ostrand');
  const enemy = sim.addChampion(1, { x: 81, z: 75 }, 'torv');
  u.abilityRanks.E = 1;
  enemy.statuses.push({ kind: 'sworn', until: 8, sourceId: u.id });
  u.recastArmed = { key: 'E', until: 3, origin: { ...u.pos } };
  expect(sim.castAbility(u.id, 'E', enemy.pos)).toBe(true);
  const frame = buildSnapshot(sim, 0, u.id, new Set(), sim.tick());
  if (frame.t !== 'snap') throw Error('missing snapshot');
  expect(frame.events).toContainEqual({ e: 'cast', unitId: u.id, k: 'E', recast: true });
  const client = new ClientWorld(() => undefined, sim.map);
  client.applyServer(frame);
  expect(traveling(client.units.get(u.id))).toBe(true);
  const duration = vaultDuration(u, 18)!;
  expect(duration).toBeCloseTo((6 - u.radius - enemy.radius) / 18);
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    const { visual, trunk } = await knight(true);
    const start = trunk();
    visual.playCast('E', fraction / 3, true);
    visual.update((fraction * 1000) / 6, { ...idle, moving: true });
    expect(trunk().lead - start.lead).toBeGreaterThan(0.32);
    expect(trunk().hip.y - start.hip.y).toBeGreaterThan(0.13);
    visual.update((fraction * 1000) / 6, { ...idle, moving: true });
    expect(trunk().hip.y - start.hip.y).toBeLessThan(-0.3);
  }
});

it.each([1.94, 4])(
  'faces the visible leap across a gap of %s even with the gauntlet still flying',
  async (gap) => {
    const sim = new Sim(47);
    const u = sim.addChampion(0, { x: 75, z: 75 }, 'ostrand');
    const target = sim.addChampion(1, { x: 75 + gap, z: 75 }, 'torv');
    u.abilityRanks.E = 1;
    target.statuses.push({ kind: 'sworn', until: 8, sourceId: u.id });
    u.recastArmed = { key: 'E', origin: { ...u.pos }, until: 3 };
    const prev = { ...u.pos };
    expect(sim.castAbility(u.id, 'E', target.pos)).toBe(true);
    const client = new ClientWorld(() => undefined, sim.map);
    const known = new Set<number>();
    function tick() {
      const snap = buildSnapshot(sim, 0, u.id, known, sim.tick());
      if (snap.t !== 'snap') throw Error('missing snapshot');
      client.applyServer(snap);
      return snap;
    }
    const frame = tick();
    const cast = frame.events.find((e) => e.e === 'cast');
    if (cast?.e !== 'cast') throw Error('missing cast');
    const { visual, trunk } = await knight(true);
    const start = trunk();
    const t = { prev, curr: client.units.get(u.id)!.pos, yaw: 0 };
    const renderer = Object.assign(Object.create(Renderer.prototype), {
      world: {
        units: client.units,
        championDef: () => OSTRAND,
        isVisible: () => true,
        projectiles: new Map([[1, { sourceId: u.id, vfx: 'ostrand_E', pos: { x: 75, z: 78 } }]]),
      },
      tracked: new Map([[u.id, t]]),
      championVisuals: new Map([[u.id, visual]]),
      followId: u.id,
      viewerTeam: 0,
      flashMarker: () => undefined,
    });
    renderer.onCombatNotes({
      golds: [],
      hits: [],
      attacks: [],
      casts: [{ unitId: u.id, key: cast.k, recast: cast.recast }],
    });
    expect(t.yaw).toBeCloseTo(Math.PI / 2);
    const moving = () => traveling(client.units.get(u.id));
    expect(moving()).toBe(gap > 2);
    if (!moving()) {
      const half = (500 * (gap - u.radius - target.radius)) / 18;
      visual.update(half, { ...idle, travelEnded: true });
      expect(trunk().hip.y - start.hip.y).toBeGreaterThan(0.13);
      visual.update(half, { ...idle, travelEnded: true });
    } else {
      for (let i = 0; i < 6 && moving(); i++) {
        visual.update(50, { ...idle, moving: true, travelEnded: false });
        tick();
      }
      expect(moving()).toBe(false);
      visual.update(16, { ...idle, travelEnded: true });
    }
    expect(trunk().hip.y - start.hip.y).toBeLessThan(-0.3);
  },
);
