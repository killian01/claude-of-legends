import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Match } from '../server/match';
import { selfRecord, unitRecord } from '../server/snapshot';
import { starOrchard } from '../server/star_orchard';
import { activeRecast } from '../src/game/recast';
import { ClientWorld } from '../src/net/client_world';
import { spellVisualOf } from '../src/render/vfx/catalog';
import { DuelMotion, meleeCut } from '../src/render/vfx/duel';
import { arrowFlight } from '../src/render/vfx/nightbow';
import { PinChains } from '../src/render/vfx/pinning_arrow';
import { VfxSystem } from '../src/render/vfx/system';
import { CHAMPIONS } from '../src/sim/content/champions';
import { Sim } from '../src/sim/sim';
import { createChampion } from '../src/sim/unit';

const colors = { main: 0xfffaff, glow: 0x92dfff };
const fenn = () => createChampion(1, 0, { x: 1, z: 2 }, CHAMPIONS.fenn!);
const spot = { x: 1, z: 2 };
let scene: THREE.Scene;
let fx: VfxSystem;
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.spyOn(performance, 'now').mockReturnValue(100);
  scene = new THREE.Scene();
  fx = new VfxSystem(scene);
});
afterEach(() => {
  fx.timed.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Ashvyn', () => {
  function archer() {
    const body = new THREE.Group();
    const model = new THREE.Group();
    const head = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    head.name = 'Skeleton_Rogue_Head';
    const ring = new THREE.Group();
    ring.name = 'teamRing';
    const hidden = new THREE.Group();
    hidden.visible = false;
    model.add(head, ring, hidden);
    body.add(model);
    scene.add(body);
    const u = createChampion(1, 0, { ...spot }, CHAMPIONS.ashvyn!);
    const motion = new DuelMotion(body);
    motion.sync(u, spot, 0, fx, true);
    return { body, model, head, ring, hidden, motion, u };
  }

  it('shows the shooter every stack and the opponent only a ready Twinshot', () => {
    const match = new Match(7, [
      { clientId: 1, name: 'alice', team: 0, championId: 'ashvyn', sigils: ['riftstep', 'mend'] },
      { clientId: 2, name: 'bob', team: 1, championId: 'fenn', sigils: ['zephyr', 'sear'] },
    ]);
    const a = match.sim.units.get(match.players.get(1)!.unitId)!;
    const b = match.sim.units.get(match.players.get(2)!.unitId)!;
    const plaza = match.sim.map.lanes.mid[1]!;
    a.pos = { x: plaza.x - 4, z: plaza.z };
    b.pos = { x: plaza.x + 4, z: plaza.z };
    const clients = [a, b].map((player) => {
      const client = new ClientWorld(() => undefined, starOrchard().map);
      client.applyServer({ t: 'match_start', selfUnitId: player.id, team: player.team });
      return client;
    });
    for (const stacks of [1, 2, 0]) {
      a.passiveStacks = stacks;
      match.tick();
      clients.forEach((client, i) => {
        client.applyServer(match.buildSnapshotFor(i + 1)!);
        const shown = i === 0 || stacks === 2 ? stacks : 0;
        expect(client.units.get(a.id)!.passiveStacks).toBe(shown);
      });
    }
  });

  it('reforms from the actual distance of a short step and preserves hidden parts', () => {
    const { body, model, head, ring, hidden, motion, u } = archer();
    u.pos = { x: 1.55, z: 2 };
    u.passiveStacks = 2;
    motion.sync({ ...u, trail: 'ashvyn_W' }, spot, 0.05, fx, true);
    motion.tick(100, 0.05, 1, model);
    expect(head.visible).toBe(true);
    expect(ring.visible).toBe(true);
    expect(body.getObjectByName('soulSmoke')).toBeDefined();
    const parts = model.getObjectByName('scatteredBones')!;
    const skull = parts.getObjectByName(head.name)!;
    const before = skull.position.clone();
    expect(parts.position.z).toBeLessThan(0);
    motion.sync(u, u.pos, 0.1, fx, true);
    motion.tick(101, 0.1, 1, model);
    expect(skull.position.distanceTo(before)).toBeLessThan(0.002);
    motion.tick(215, 0.2, 1, model);
    expect(head.visible).toBe(true);
    expect(hidden.visible).toBe(false);
    expect(parts.parent).toBeNull();
    expect(body.getObjectByName('soulSmoke')).toBeUndefined();
    expect(body.getObjectByName('twinSign')!.visible).toBe(true);
    motion.clear();
  });

  it.each(['death', 'fog'])('restores the original rig if interrupted by %s', (reason) => {
    const { body, model, head, motion, u } = archer();
    u.pos = { x: 3, z: 2 };
    u.passiveStacks = 2;
    motion.sync({ ...u, trail: 'ashvyn_W' }, spot, 0.05, fx, true);
    motion.tick(100, 0.05, 1, model);
    expect(head.visible).toBe(true);
    body.visible = reason !== 'fog';
    u.dead = reason === 'death';
    motion.sync(u, u.pos, 0.1, fx, true);
    motion.tick(110, 0.1, 1, model);
    expect(head.visible).toBe(true);
    expect(body.children).toEqual([model]);
    expect(model.getObjectByName('scatteredBones')).toBeUndefined();
  });

  it.each([false, true])('converges on one target with reduced effects %s', (reduced) => {
    fx.setReducedEffects(reduced);
    const { body, model, motion, u } = archer();
    const build = spellVisualOf('ashvyn_A')!.projectile!;
    const normal = build(0.35, colors);
    motion.nightbow!.fire(fx, normal, model);
    expect(normal.getObjectByName('twinArrow')).toBeUndefined();
    u.passiveStacks = 2;
    motion.sync(u, spot, 0.05, fx, true);
    expect(body.getObjectByName('twinArcher')).toBeUndefined();
    const shot = build(0.35, colors);
    motion.nightbow!.fire(fx, shot, model);
    const twin = shot.getObjectByName('twinArrow')!;
    const gap = twin.position.z;
    arrowFlight(shot, 1, reduced);
    expect(twin.position.z).toBeLessThan(gap);
    expect(twin.children[0]!.visible).toBe(!reduced);
    motion.tick(155, 0.1, 1, model);
    expect(!!body.getObjectByName('twinArcher')).toBe(!reduced);
    expect(model.position.z < 0).toBe(!reduced);
    motion.tick(430, 0.35, 1, model);
    u.passiveStacks = 0;
    vi.mocked(performance.now).mockReturnValue(440);
    motion.sync(u, spot, 0.4, fx, true);
    motion.tick(450, 0.4, 1, model);
    expect(model.position.z).toBeCloseTo(0);
    expect(body.children).toEqual([model]);
  });

  it('lights the attack at its first drawn position exactly once', () => {
    const { motion, model } = archer();
    const vis = spellVisualOf('ashvyn_A')!;
    const mesh = vis.projectile!(0.35, colors);
    const flash = vi.spyOn(fx, 'glowFlash');
    motion.nightbow!.fire(fx, mesh, model);
    expect(flash).not.toHaveBeenCalled();
    mesh.position.set(3.1, 3.28, 5.4);
    vis.projectileTick!(fx, 3, 5, 16, colors, 116, mesh);
    vis.projectileTick!(fx, 3, 6, 16, colors, 132, mesh);
    expect(flash).toHaveBeenCalledTimes(1);
    expect(flash.mock.calls[0]!.slice(0, 3)).toEqual(mesh.position.toArray());
    motion.clear();
  });

  it('shows the echo once when the entire flight falls between snapshots', () => {
    const { body, model, motion, u } = archer();
    u.passiveStacks = 2;
    motion.sync(u, spot, 0.05, fx, true);
    u.passiveStacks = 0;
    motion.sync(u, spot, 0.1, fx, true);
    motion.tick(155, 0.1, 1, model);
    expect(body.getObjectByName('twinArcher')).toBeDefined();
    motion.clear();
    expect(body.children).toEqual([model]);
    expect(model.position.z).toBeCloseTo(0);
  });
});

describe('duel effects', () => {
  it('shares geometry across casts but gives each projectile its own material', () => {
    for (const id of ['ashvyn_A', 'ashvyn_E', 'fenn_W']) {
      const build = spellVisualOf(id)!.projectile!;
      const a = build(0.5, colors) as THREE.Mesh;
      const b = build(0.5, colors) as THREE.Mesh;
      expect(a.geometry).toBe(b.geometry);
      expect(a.material).not.toBe(b.material);
      expect(a.userData.stretch).toBe(false);
      expect(a.userData.sharedGeo).toBe(true);
    }
  });

  it('opens the actual seven metre volley towards the aim and fades out', () => {
    spellVisualOf('ashvyn_Q')!.release!(fx, 3, 2, 3, 11, colors);
    fx.timed.update(197);
    const shot = scene.getObjectByName('volley')!;
    expect(shot.getObjectByName('volleyLight')).toBeDefined();
    const box = new THREE.Box3().setFromObject(shot);
    expect(box.max.z).toBeCloseTo(9, 1);
    expect(box.min.z).toBeGreaterThan(2);
    expect(box.max.x - 3).toBeLessThan(3.5);
    expect(box.max.x - 3).toBeGreaterThan(3);
    fx.timed.update(365);
    expect(shot.parent).toBeNull();
  });

  it('keeps a long narrow shaft on basic shots, pinning arrows and rain', () => {
    const zone = spellVisualOf('ashvyn_R')!.zone!(5.2, colors, true);
    const rain = zone.getObjectByName('rain') as THREE.InstancedMesh;
    const projectiles = ['ashvyn_A', 'ashvyn_E'].map(
      (tag) => spellVisualOf(tag)!.projectile!(0.5, colors) as THREE.Mesh,
    );
    for (const mesh of [rain, ...projectiles]) {
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox!.getSize(new THREE.Vector3());
      expect(bounds.x).toBeGreaterThan(3.9);
      expect(bounds.x / bounds.z).toBeGreaterThan(10);
    }
  });

  it.each(['ashvyn_A', 'ashvyn_E'])(
    '%s keeps the spectral trail ahead of the archer at release',
    (tag) => {
      const spell = spellVisualOf(tag)!;
      const mesh = spell.projectile!(0.55, colors);
      const step = (x: number) => spell.projectileTick!(fx, x, 2, 50, colors, 100, mesh);
      step(0);
      const box = new THREE.Box3();
      expect(box.setFromObject(mesh, true).min.x).toBeGreaterThan(-0.6);
      for (let i = 1; i <= 6; i++) step(i);
      expect(box.setFromObject(mesh, true).min.x).toBeLessThan(-2.5);
    },
  );

  it('charges only as the arrow advances and hides the wake in reduced mode', () => {
    const spell = spellVisualOf('ashvyn_E')!;
    const mesh = spell.projectile!(0.55, colors);
    const wake = mesh.getObjectByName('meteor') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >;
    const step = (x: number) => spell.projectileTick!(fx, x, 2, 50, colors, 100, mesh);
    step(20);
    const initial = wake.scale.x;
    for (let i = 1; i <= 6; i++) step(20 + i);
    expect(wake.scale.x).toBeGreaterThan(initial * 3);
    const full = wake.scale.x;
    step(27);
    expect(wake.scale.x).toBe(full);
    fx.setReducedEffects(true);
    step(28);
    expect(wake.visible).toBe(false);
    expect(mesh.scale.x).toBe(mesh.scale.y);
    spell.impact!(fx, 28, 2, colors);
    expect(scene.getObjectByName('pinChains')).toBeUndefined();
  });

  it('anchors four articulated chains through a turn and frees them at release', () => {
    const body = new THREE.Group();
    scene.add(body);
    const bind = new PinChains(body, 0.6, 100);
    const sounds = vi.fn();
    fx.onSound = sounds;
    bind.strike(fx, 1, 2);
    expect(sounds.mock.calls).toEqual([['chain', 1, 2]]);
    const stakes = bind.getObjectByName('pinStake') as THREE.InstancedMesh;
    const links = bind.getObjectByName('pinLink') as THREE.InstancedMesh;
    const cuff = bind.getObjectByName('pinCuff')!;
    const start = new THREE.Matrix4();
    const end = new THREE.Matrix4();
    bind.tick(100, false);
    const atGround = cuff.position.y;
    bind.tick(335, false);
    expect(cuff.position.y).toBeGreaterThan(atGround);
    expect(links.count).toBe(20);
    expect(stakes.count).toBe(4);
    stakes.getMatrixAt(0, start);
    body.rotation.y = 1.2;
    bind.tick(500, false);
    stakes.getMatrixAt(0, end);
    expect(end.equals(start)).toBe(true);
    expect(bind.getWorldQuaternion(new THREE.Quaternion()).w).toBeCloseTo(1);
    const dispose = vi.spyOn(links, 'dispose');
    const burst = vi.spyOn(fx, 'sparkBurst');
    bind.release();
    expect(burst).not.toHaveBeenCalled();
    expect(body.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it.each([5.9, 6, 9])(
    'marks only a confirmed pin for the victim and observers at %i metres',
    (distance) => {
      const sim = new Sim(21);
      const a = sim.addChampion(0, { x: 75, z: 75 }, 'ashvyn');
      const b = sim.addChampion(1, { x: 75 + distance, z: 75 }, 'sylra');
      a.abilityRanks = { Q: 1, W: 1, E: 1, R: 0 };
      expect(sim.castAbility(a.id, 'E', b.pos)).toBe(true);
      for (let i = 0; i < 10; i++) sim.tick();
      const pinned = distance >= 6;
      expect(b.statuses.some((s) => s.kind === 'root' && s.chains)).toBe(pinned);
      expect(b.statuses.some((s) => s.kind === 'slow')).toBe(!pinned);
      const seat = { ack: 0, ackAt: 0 };
      expect(selfRecord(b, sim.time, seat).statuses.some((s) => s.k === 'root' && s.v === 1)).toBe(
        pinned,
      );
      const record = unitRecord(b, sim.time, 0, new Set());
      expect(record.st?.some((s) => s.k === 'root' && s.v === 1)).toBe(pinned);
      expect(unitRecord(b, sim.time + 1, 0, new Set()).st?.some((s) => s.k === 'root')).toBeFalsy();
    },
  );

  it('mirrors pinned and ordinary roots independently for the target and the attacker', () => {
    const match = new Match(7, [
      { clientId: 1, name: 'alice', team: 0, championId: 'ashvyn', sigils: ['riftstep', 'mend'] },
      { clientId: 2, name: 'bob', team: 1, championId: 'fenn', sigils: ['zephyr', 'sear'] },
    ]);
    const a = match.sim.units.get(match.players.get(1)!.unitId)!;
    const b = match.sim.units.get(match.players.get(2)!.unitId)!;
    const plaza = match.sim.map.lanes.mid[1]!;
    a.pos = { x: plaza.x - 4, z: plaza.z };
    b.pos = { x: plaza.x + 4, z: plaza.z };
    b.statuses.push({ kind: 'root', until: 1, chains: true }, { kind: 'root', until: 2 });
    match.tick();
    for (const [id, player] of [
      [1, a],
      [2, b],
    ] as const) {
      const client = new ClientWorld(() => undefined, starOrchard().map);
      client.applyServer({ t: 'match_start', selfUnitId: player.id, team: player.team });
      client.applyServer(match.buildSnapshotFor(id)!);
      const roots = client.units.get(b.id)!.statuses.filter((s) => s.kind === 'root');
      expect(roots.map((s) => s.chains)).toEqual([true, undefined]);
    }
  });

  it('plants the first meteor at the centre on the first damage tick and burns it away', () => {
    const spell = spellVisualOf('ashvyn_R')!;
    const zone = spell.zone!(5.2, colors, true);
    const tick = (age: number) => spell.zoneTick!(fx, zone, 2, 5, 5.2, age, colors, 16);
    const arrows = zone.getObjectByName('rain') as THREE.InstancedMesh;
    const tail = zone.getObjectByName('meteor') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const tip = () => {
      arrows.getMatrixAt(0, matrix);
      return new THREE.Vector3(0.55, 0, 0).applyMatrix4(matrix);
    };
    const sounds = vi.fn();
    fx.onSound = sounds;
    expect(zone.getObjectByName('greatbow')).toBeUndefined();
    tick(320);
    expect(tail.count).toBeGreaterThan(0);
    expect(tip().y).toBeGreaterThan(4);
    tick(480);
    expect(tip().y).toBeGreaterThan(0.5);
    expect(sounds).not.toHaveBeenCalled();
    tick(500);
    expect(tip().distanceTo(new THREE.Vector3(0, 0.04, 0))).toBeLessThan(0.001);
    expect(sounds).toHaveBeenCalledWith('eclipse_break', 2, 5);
    tick(490);
    tick(510);
    expect(sounds).toHaveBeenCalledTimes(1);
    tick(640);
    expect(tip().y).toBeLessThan(0);
    const planted = matrix.clone();
    tick(1000);
    tip();
    expect(matrix.equals(planted)).toBe(true);
    tick(1240);
    tip();
    expect(matrix.getMaxScaleOnAxis()).toBeLessThan(planted.getMaxScaleOnAxis() * 0.5);
  });

  it('ejects rock at the impact point and clears the bombardment with the zone', () => {
    const spell = spellVisualOf('ashvyn_R')!;
    const zone = spell.zone!(5.2, colors, true);
    const tick = (age: number) => spell.zoneTick!(fx, zone, 2, 5, 5.2, age, colors, 16);
    const rocks = zone.getObjectByName('eclipseShard') as THREE.InstancedMesh;
    const blasts = zone.getObjectByName('impactCrown') as THREE.InstancedMesh;
    const first = new THREE.Matrix4();
    tick(480);
    expect(rocks.count).toBe(0);
    expect(blasts.count).toBe(0);
    tick(535);
    expect(blasts.count).toBe(1);
    expect(rocks.count).toBeGreaterThan(0);
    rocks.getMatrixAt(0, first);
    const launch = first.elements[13];
    tick(710);
    rocks.getMatrixAt(0, first);
    expect(first.elements[13]).toBeGreaterThan(launch);
    tick(895);
    rocks.getMatrixAt(0, first);
    expect(first.elements[13]).toBeLessThan(launch);
    tick(3000);
    for (const name of ['rain', 'meteor', 'impactCrown', 'eclipseShard']) {
      expect((zone.getObjectByName(name) as THREE.InstancedMesh).count).toBe(0);
    }
  });

  it('keeps the warning and impact sound without trails or debris in reduced mode', () => {
    const spell = spellVisualOf('ashvyn_R')!;
    const zone = spell.zone!(5.2, colors, true);
    fx.setReducedEffects(true);
    const sounds = vi.fn();
    fx.onSound = sounds;
    const flash = vi.spyOn(fx, 'lightPulse');
    for (const age of [0, 320, 500, 550]) {
      spell.zoneTick!(fx, zone, 2, 5, 5.2, age, colors, 16);
      for (const name of ['meteor', 'impactCrown', 'eclipseShard']) {
        expect((zone.getObjectByName(name) as THREE.InstancedMesh).count).toBe(0);
      }
      expect(zone.getObjectByName('deathmark')!.visible).toBe(true);
    }
    expect(flash).not.toHaveBeenCalled();
    expect(sounds.mock.calls).toEqual([['eclipse_break', 2, 5]]);
  });

  it.each([24, 60, 144])('staggers the shaft impacts and their sounds at %i fps', (fps) => {
    const spell = spellVisualOf('ashvyn_R')!;
    const zone = spell.zone!(5.2, colors, true);
    const arrows = zone.getObjectByName('rain') as THREE.InstancedMesh;
    const impacts = vi.spyOn(fx, 'sparkBurst');
    const sounds = vi.fn();
    fx.onSound = sounds;
    const landed: number[] = [];
    const matrix = new THREE.Matrix4();
    for (let i = 0; i <= fps * 3; i++) {
      const age = (i * 1000) / fps;
      const prev = impacts.mock.calls.length;
      spell.zoneTick!(fx, zone, 2, 5, 5.2, age, colors, 1000 / fps);
      if (impacts.mock.calls.length !== prev) landed.push(age);
      if (age >= 460 && age <= 2730) {
        // No empty frame when the combat simulation advances a damage tick.
        expect(arrows.count).toBeGreaterThan(5);
        const heights = [];
        for (let j = 0; j < arrows.count; j++) {
          arrows.getMatrixAt(j, matrix);
          heights.push(matrix.elements[13]);
        }
        expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2);
      }
    }
    expect(landed.length).toBeGreaterThan(44);
    expect(impacts).toHaveBeenCalledTimes(58);
    expect(sounds).toHaveBeenCalledTimes(10);
    expect(sounds.mock.calls[0]).toEqual(['eclipse_break', 2, 5]);
    for (const [name, x, z] of sounds.mock.calls.slice(1)) {
      expect(name).toBe('moon_rain');
      expect(Math.hypot(x - 2, z - 5)).toBeLessThan(5.2);
    }
    expect(arrows.userData.sharedGeo).toBe(true);
    expect(arrows.count).toBe(0);
  });

  it.each([true, false])(
    'skips old hits and ignores clock corrections, reduced effects %s',
    (reduced) => {
      fx.setReducedEffects(reduced);
      const sounds = vi.fn();
      fx.onSound = sounds;
      const spell = spellVisualOf('ashvyn_R')!;
      const zone = spell.zone!(5.2, colors, true);
      const arrows = zone.getObjectByName('rain') as THREE.InstancedMesh;
      const tick = (age: number) => spell.zoneTick!(fx, zone, 2, 5, 5.2, age, colors, 16);
      tick(1330);
      expect(sounds).not.toHaveBeenCalled();
      expect(zone.getObjectByName('ribs')!.visible).toBe(!reduced);
      expect(arrows.count).toBeGreaterThan(0);
      expect(arrows.count <= 6).toBe(reduced);
      for (let age = 1340; age < 1590; age += 10) tick(age);
      expect(sounds).toHaveBeenCalledTimes(1);
      tick(1370);
      tick(1590);
      expect(sounds).toHaveBeenCalledTimes(1);
      tick(2999);
      expect(sounds).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the shears on the actual path and clears carried art in fog', () => {
    const body = new THREE.Group();
    scene.add(body);
    const u = fenn();
    const motion = new DuelMotion(body);
    u.recastArmed = { key: 'R', origin: spot, until: 4 };
    motion.sync(u, spot, 0, fx, false);
    expect(scene.getObjectByName('anchor')).toBeUndefined();
    u.pos = { x: 4, z: 2 };
    motion.sync({ ...u, trail: 'fenn_R' }, spot, 0.2, fx, true);
    motion.tick(220, 0.2);
    const cuts = scene.children.filter((m) => m.name === 'shear');
    expect(cuts.length).toBe(2);
    expect(cuts.every((m) => m.position.x > 1 && m.position.x < 4)).toBe(true);
    expect(scene.getObjectByName('anchor')?.position.x).toBe(1);
    expect(body.getObjectByName('wake')?.scale.x).toBe(3);
    body.visible = false;
    motion.sync(u, u.pos, 0.25, fx, true);
    expect(scene.getObjectByName('anchor')).toBeUndefined();
    expect(body.getObjectByName('wake')).toBeUndefined();
    expect(scene.getObjectByName('shatter')).toBeUndefined();
    fx.timed.update(500);
    expect(scene.getObjectByName('shear')).toBeUndefined();
  });

  it('respects the reduced mode and bounds the flecks on a high refresh display', () => {
    const shot = spellVisualOf('fenn_W')!;
    const mesh = shot.projectile!(0.5, colors);
    expect(shot.modeledTrail).toBe(true);
    const spawn = vi.spyOn(fx.particles, 'spawn');
    const tick = (now: number) => shot.projectileTick!(fx, 0, 0, 5, colors, now, mesh);
    for (let i = 0; i < 32; i++) tick(i);
    expect(spawn).toHaveBeenCalledTimes(2);
    fx.setReducedEffects(true);
    tick(95);
    expect(spawn).toHaveBeenCalledTimes(2);
    meleeCut(fx, new THREE.Group(), 'torv', 250, 2, () => true);
    expect(fx.timed.count).toBe(0);
  });

  it('hides the veil and anchor on death and removes a spent return marker', () => {
    const body = new THREE.Group();
    scene.add(body);
    const u = fenn();
    const motion = new DuelMotion(body);
    u.statuses.push({ kind: 'stealth', until: 2.5 });
    u.recastArmed = { key: 'R', origin: spot, until: 4 };
    motion.sync(u, spot, 0, fx, true);
    expect(body.getObjectByName('veil')).toBeDefined();
    u.recastArmed = null;
    motion.sync(u, spot, 1, fx, true);
    expect(scene.getObjectByName('anchor')).toBeUndefined();
    u.dead = true;
    motion.sync(u, spot, 1.1, fx, true);
    expect(body.children).toHaveLength(0);
  });

  it('lands the melee edge at the strike beat and cancels it on death', () => {
    const body = new THREE.Group();
    let alive = true;
    meleeCut(fx, body, 'fenn', 220, 1.8, () => alive);
    const arc = body.getObjectByName('cut') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >;
    expect(arc.visible).toBe(false);
    fx.timed.update(320);
    expect(arc.visible).toBe(true);
    expect(arc.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(arc.material.opacity).toBeGreaterThan(0.9);
    alive = false;
    fx.timed.update(336);
    expect(arc.visible).toBe(false);
    fx.timed.update(520);
    expect(body.children).toHaveLength(0);
  });
});

describe('second press', () => {
  it('only carries the return to the owner, including a spherical origin, until expiry', () => {
    const u = fenn();
    const seat = { ack: 0, ackAt: 0 };
    u.recastArmed = { key: 'R', origin: { ...spot, y: 8 }, until: 4 };
    u.mana = 0;
    u.cooldowns.R = 60;
    expect(activeRecast(u, 'Q', 1)).toBeNull();
    expect(activeRecast(u, 'R', 3.99)).toBeTruthy();
    expect(activeRecast(u, 'R', 4)).toBeNull();
    expect(unitRecord(u, 0, 1, new Set())).not.toHaveProperty('recast');
    expect(selfRecord(u, 1, seat).recast).toEqual(u.recastArmed);
    expect(selfRecord(u, 4, seat).recast).toBeUndefined();
    u.dead = true;
    expect(selfRecord(u, 1, seat).recast).toBeUndefined();
    expect(activeRecast(u, 'R', 1)).toBeNull();
  });
  it('clears the trail and armed key on the next snapshot without them', () => {
    const match = new Match(7, [
      { clientId: 1, name: 'alice', team: 0, championId: 'fenn', sigils: ['riftstep', 'mend'] },
    ]);
    const id = match.players.get(1)!.unitId;
    const u = match.sim.units.get(id)!;
    const client = new ClientWorld(() => undefined, starOrchard().map);
    client.applyServer({ t: 'match_start', selfUnitId: id, team: 0 });
    u.recastArmed = { key: 'R', origin: spot, until: 4 };
    u.activeDash = {
      from: spot,
      dir: { x: 1, z: 0 },
      speed: 14,
      remaining: 4,
      traveled: 1,
      landRadius: 0,
      onLand: [],
      selfEffects: [],
      passThrough: [],
      hitIds: new Set(),
      power: { ad: 1, ap: 0 },
      vfx: 'fenn_R',
    };
    client.applyServer(match.buildSnapshotFor(1)!);
    expect(client.units.get(id)?.recastArmed).toEqual(u.recastArmed);
    expect(client.units.get(id)?.trail).toBe('fenn_R');
    u.activeDash = null;
    u.recastArmed = null;
    match.tick();
    client.applyServer(match.buildSnapshotFor(1)!);
    expect(client.units.get(id)?.recastArmed).toBeNull();
    expect(client.units.get(id)?.trail).toBeUndefined();
  });
});
