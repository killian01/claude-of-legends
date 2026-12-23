import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildSnapshot, unitRecord } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { emberTimes } from '../src/net/ember';
import { buildCampMesh } from '../src/render/camp_shapes';
import { blessing } from '../src/render/figures/spellwork';
import { buildMinionMesh } from '../src/render/minion_shapes';
import { dressGarden } from '../src/render/orchard/garden';
import { Embers, GUARD_RADIUS } from '../src/render/vfx/embers';
import type { VfxSystem } from '../src/render/vfx/system';
import { TimedEffects } from '../src/render/vfx/timed';
import { buildHungLantern, buildSpark, buildWick } from '../src/render/vfx/ysmer_fx';
import { CAMP_KINDS, CAMPS } from '../src/sim/content/camps';
import { DAIN, SOLO_DAIN } from '../src/sim/content/champions/dain';
import type { RingClock } from '../src/sim/rings';
import { Sim } from '../src/sim/sim';
import { createCamp, createChampion, createMinion } from '../src/sim/unit';

const at = { x: 75, z: 75 };
const fx = () =>
  ({
    rings: { spawn: vi.fn() },
    sparkBurst: vi.fn(),
    glowFlash: vi.fn(),
    onSound: vi.fn(),
    groundAt: () => 0,
    lightPulse: vi.fn(),
    onShake: vi.fn(),
    schedule: vi.fn(),
    decals: { spawn: vi.fn() },
    debris: { burst: vi.fn() },
    timed: new TimedEffects(new THREE.Scene()),
  }) as unknown as VfxSystem;

describe('Orchard Blender cast', () => {
  it('only plays the fall on a reported death, never when a camp leaves sight', () => {
    const sim = new Sim(43);
    const viewer = sim.addChampion(0, { ...at }, 'dain');
    const view = new ClientWorld(() => undefined, sim.map);
    const known = new Set<number>();
    const frame = buildSnapshot(sim, 0, viewer.id, known, []);
    if (frame.t !== 'snap') throw Error('missing snapshot');
    const camp = createCamp(801, CAMPS.spinecrest, at);
    const shown = { ...frame, units: [unitRecord(camp, 0, 0, known)] };
    const gone = { ...frame, units: [], gone: [camp.id] };
    view.applyServer(shown);
    view.applyServer(gone);
    expect(view.wasKilled(camp.id)).toBe(false);
    view.applyServer(shown);
    view.applyServer({
      ...gone,
      events: [{ e: 'death', unitId: camp.id, killerId: viewer.id }],
    });
    expect(view.wasKilled(camp.id)).toBe(true);
    view.applyServer(frame);
    expect(view.wasKilled(camp.id)).toBe(false);
  });

  const models = [
    ...(['melee', 'caster', 'siege', 'vanguard'] as const).map((kind) => ({
      kind,
      build: () => buildMinionMesh(createMinion(3, 0, kind, 'mid', at), 0x2266ee),
    })),
    ...CAMP_KINDS.map((kind) => ({
      kind,
      build: () => buildCampMesh(createCamp(4, CAMPS[kind], at), new THREE.Group()),
    })),
  ];
  for (const { kind, build } of models)
    it(`${kind} plants alternating feet, shares one mesh and strikes below its bar`, () => {
      const a = build(),
        b = build();
      const mesh = a.holder.children[0] as THREE.Mesh;
      const other = b.holder.children[0] as THREE.Mesh;
      expect(a.holder.children).toHaveLength(1);
      expect(mesh.geometry).toBe(other.geometry);
      expect(mesh.material).not.toBe(other.material);
      expect(mesh.geometry.getAttribute('position').count / 3).toBeLessThan(2500);
      const weights = mesh.morphTargetInfluences!;
      const lifted = new Set<number>();
      for (let i = 0; i < 16; i++) {
        a.pose(1000 + i * 16, i * 0.413, 1, i % 2 === 0 ? -0.22 : 1);
        expect(weights[1]! * weights[2]!).toBe(0);
        lifted.add(weights[1]! > weights[2]! ? 1 : 2);
        const bounds = new THREE.Box3().setFromObject(mesh, true);
        expect(bounds.min.y).toBeGreaterThan(-0.055);
        expect(bounds.min.y).toBeLessThan(0.055);
        expect(bounds.max.y).toBeLessThan(a.barY);
      }
      expect(lifted.size).toBe(2);
      expect(other.morphTargetInfluences).toEqual([0, 0, 0, 0, 0]);
      for (let frame = 1; frame <= 17; frame++) {
        a.pose(1600, 0, 0, 0, frame / 17);
        const contact = new THREE.Box3().setFromObject(mesh, true).min.y;
        expect(Math.abs(contact)).toBeLessThan(0.055);
      }
      expect(mesh.rotation.z).toBeGreaterThan(1);
      a.pose(1800, 0, 0, 0);
      expect(mesh.position.y).toBe(0);
      expect(mesh.rotation.x).toBe(0);
    });

  it('only illuminates an occupied, visible arena and clears the last aspect', () => {
    const m = new THREE.MeshStandardMaterial();
    m.name = 'WEB | web_floor_252 VA100 | Obsidian concentrique';
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.CircleGeometry(7).rotateX(-Math.PI / 2), m));
    const sync = dressGarden(root, { atlas: new THREE.Texture(), plants: new THREE.Group() });
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    const light = shader.uniforms.arenaLight!.value as THREE.Vector4;
    expect(shader.fragmentShader).toContain('arenaLight.rgb');
    const clock: RingClock = {
      ring: 'top',
      creature: 'pyrefang',
      x: 0,
      z: 0,
      riseAt: null,
      roseAt: 3,
      unitId: 44,
      aspect: 'tide',
      ascendant: false,
    };
    sync([clock], () => false, 4);
    expect(light.length()).toBe(0);
    sync([clock], (id) => id === 44, 4);
    expect(light.z).toBeGreaterThan(light.x);
    sync([{ ...clock, ascendant: true, aspect: null }], () => true, 5);
    expect(light.w).toBe(1);
    sync([{ ...clock, unitId: null }], () => true, 6);
    expect(light.length()).toBe(0);
  });
});

describe('visible spells', () => {
  it('mirrors both of Dain’s timers on landing, including lite updates and loss of the guard', () => {
    const sim = new Sim(43);
    const d = sim.addChampion(0, { ...at }, 'dain');
    const far = sim.addChampion(1, { x: 144, z: 140 }, 'torv');
    const ally = sim.addChampion(0, { x: 80, z: 75 }, 'sylra');
    d.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
    d.level = 6;
    const view = new ClientWorld(() => undefined, sim.map);
    view.applyServer({ t: 'match_start', selfUnitId: ally.id, team: 0 });
    const known = new Set<number>();
    const frame = () => view.applyServer(buildSnapshot(sim, 0, ally.id, known, []));
    sim.tick();
    expect(sim.castAbility(d.id, 'W', ally.pos)).toBe(true);
    expect(emberTimes(d, sim.time)).toBeUndefined();
    frame();
    for (let i = 0; i < 12 && d.activeDash; i++) sim.tick();
    expect(sim.castAbility(d.id, 'E', d.pos)).toBe(true);
    frame();
    const times = emberTimes(d, sim.time);
    expect(times?.[0]).toBeGreaterThan(sim.time);
    expect(times?.[1]).toBeGreaterThan(sim.time);
    expect(view.units.get(d.id)?.fire).toEqual(times);
    const hidden = buildSnapshot(sim, 1, far.id, new Set(), []);
    if (hidden.t !== 'snap') throw Error('missing snapshot');
    expect(hidden.units.some((u) => u.i === d.id)).toBe(false);
    d.statuses = [{ kind: 'shield', remaining: 50, until: 20 }];
    frame();
    expect(view.units.get(d.id)?.fire).toBeUndefined();
  });

  it('shows the Solo block without a rescue shockwave or an explosion', () => {
    const v = fx();
    const unit = createChampion(6, 0, at, SOLO_DAIN);
    const holder = new THREE.Group();
    const aura = new Embers(holder);
    aura.sync(unit, 1, v);
    aura.sync({ ...unit, fire: [2.1, 0] }, 1.1, v);
    expect(holder.getObjectByName('guard')).toBeDefined();
    aura.sync(unit, 1.2, v);
    expect(holder.getObjectByName('guard')).toBeUndefined();
    expect(v.rings.spawn).not.toHaveBeenCalled();
    expect(v.onSound).not.toHaveBeenCalled();
  });

  it('distinguishes rupture from natural expiry, drops the charge and goes quiet in fog', () => {
    const v = fx();
    // The guard's own rings: the spent fists draw theirs at the splash's edge.
    const guardRings = () =>
      vi.mocked(v.rings.spawn).mock.calls.filter((c) => c[2] === GUARD_RADIUS).length;
    const unit = createChampion(6, 0, at, DAIN);
    const holder = new THREE.Group();
    const left = new THREE.Bone();
    left.name = 'L_Hand';
    left.position.set(0.9, 2.1, 0.71);
    holder.add(left);
    const aura = new Embers(holder);
    aura.sync(unit, 1, v);
    aura.sync({ ...unit, fire: [4, 4] }, 1.2, v);
    expect(v.onSound).toHaveBeenLastCalledWith('guard_land', at.x, at.z);
    aura.tick(74, 1.3);
    expect(holder.getObjectByName('fist')!.position.toArray()).toEqual(left.position.toArray());
    expect(v.rings.spawn).toHaveBeenCalledWith(
      at.x,
      at.z,
      GUARD_RADIUS,
      expect.any(Number),
      expect.any(Number),
      expect.anything(),
    );
    aura.sync({ ...unit, fire: [4, 0] }, 1.4, v);
    expect(holder.getObjectByName('fist')).toBeUndefined();
    expect(holder.getObjectByName('guard')).toBeDefined();
    aura.sync(unit, 4, v);
    expect(guardRings()).toBe(1);
    // Held out, the slabs sink: a quiet end, never the break.
    expect(v.onSound).toHaveBeenLastCalledWith('guard_sink', at.x, at.z);
    aura.sync({ ...unit, fire: [9, 0] }, 6, v);
    aura.sync(unit, 7, v);
    expect(guardRings()).toBe(3);
    expect(v.onSound).toHaveBeenLastCalledWith('cinder_break', at.x, at.z);
    aura.sync({ ...unit, fire: [12, 12] }, 9, v);
    holder.visible = false;
    aura.sync(unit, 9.2, v);
    expect(guardRings()).toBe(4);
    expect(v.onSound).toHaveBeenCalledTimes(5);
    expect(holder.children).toEqual([left]);
  });

  it('gives Ysmer a wick, a lantern, a paired spark and two distinct outcomes that expire', () => {
    expect(buildWick(0.6).getObjectByName('wick')).toBeDefined();
    expect(buildHungLantern(3, false).getObjectByName('lantern')).toBeDefined();
    const spark = buildSpark(0.55);
    for (const name of ['moon', 'sun']) expect(spark.getObjectByName(name)).toBeDefined();
    const host = new THREE.Group();
    const v = fx();
    for (const kind of ['halo', 'snare', 'crown'] as const) blessing(v, host, kind);
    expect(host.children.map((p) => p.name)).toEqual(['halo', 'snare', 'crown']);
    v.timed.update(performance.now() + 1600);
    expect(host.children).toHaveLength(0);
  });
});
