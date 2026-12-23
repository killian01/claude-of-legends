import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildProjectileMesh, spellColorsOf } from '../src/render/ability_vfx';
import {
  instantiateChampion,
  preloadChampion,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { areaLaunches, launchExit, pendingLaunch } from '../src/render/champions/launch';
import { ChampionVisual } from '../src/render/champions/visual';
import { blendMotion, swingPose } from '../src/render/combat_motion';
import { previewSpell } from '../src/render/pick_spell';
import { Renderer } from '../src/render/renderer';
import { spellVisualOf } from '../src/render/vfx/catalog';
import { DuelMotion } from '../src/render/vfx/duel';
import { preloadSabranEffects } from '../src/render/vfx/sabran_fx';
import { VfxSystem } from '../src/render/vfx/system';
import { RANGED_THRESHOLD } from '../src/sim/combat/auto_attack';
import { CHAMPION_LIST, CHAMPIONS, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';
import type { Projectile } from '../src/sim/projectiles';
import type { AbilityKey } from '../src/sim/types';
import { createChampion } from '../src/sim/unit';
import { idle } from './champion_pose';

// Measure against landmarks on the shipped files independently of the manifest.
// Allow at most half the narrower span at the rim, palm or grip. Maera
// carries no weapon, so use half the 0.084 wide pearl.
type Exit = { node: string; point: [number, number, number]; tolerance: number };
const landmarks: Record<string, Exit> = {
  sabran: { node: 'Rod', point: [0, 0.345, 0], tolerance: 0.06 },
  sylra: { node: 'Sylra_Staff', point: [0, 0.96, 0], tolerance: 0.05 },
  elowen: { node: 'R_Hand', point: [0, 0.06, 0], tolerance: 0.109 },
  vesk: { node: 'prop', point: [0.126, 1.95, 0], tolerance: 0.063 },
  nisk: { node: 'prop', point: [0, 1.13, 0], tolerance: 0.115 },
  ysmer: { node: 'R_Hand', point: [0, 0.06, 0], tolerance: 0.091 },
  ashvyn: { node: 'BowGrip', point: [0, 0.1, 0.076], tolerance: 0.106 },
  maera: { node: 'Pearl', point: [0, 0, 0], tolerance: 0.042 },
  ostrand_Q: { node: 'prop', point: [0, (1.28 * 4) / 2.6, 0], tolerance: (0.034 * 4) / 2.6 },
  ostrand_E: { node: 'handslotl', point: [0, 0, 0], tolerance: (0.104 * 4) / 2.6 },
};
const exceptions: Record<string, string> = {
  ...areaLaunches,
  fenn_W:
    'Twin Fangs is a pair of projectiles. Its replacement body has no measured exits here yet.',
  sabran_A: 'Sabran is behind the release switch and has no body yet to measure an exit on.',
  sabran_W: 'Sabran is behind the release switch and has no body yet to measure an exit on.',
};
// Hidden kits participate in the handoff contract before becoming pickable.
vi.mock('../src/render/champions/manifest', async (original) => {
  const manifest = await original<typeof import('../src/render/champions/manifest')>();
  return {
    ...manifest,
    CHAMPION_VISUALS: manifest.ALL_CHAMPION_VISUALS,
    championVisualDef: (id: string) => manifest.ALL_CHAMPION_VISUALS[id] ?? null,
  };
});
const roster = [...CHAMPION_LIST, ...Object.values(UNRELEASED_CHAMPIONS)];
const keys: AbilityKey[] = ['Q', 'W', 'E', 'R'];
const launches = roster.flatMap((c) => {
  const list: ('A' | AbilityKey)[] = keys.filter((k) => c.abilities[k].spec.kind === 'skillshot');
  if (c.base.attackRange > RANGED_THRESHOLD) list.unshift('A');
  return list.map((key) => ({ id: c.id, key, tag: `${c.id}_${key}` }));
});
let now = 100;
beforeAll(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

it.each(launches)('$tag has a measured handoff or a reason', async ({ id, key, tag }) => {
  if (tag in exceptions) {
    expect(exceptions[tag]!.length).toBeGreaterThan(15);
    if (tag in areaLaunches) {
      const caster = createChampion(
        1,
        0,
        { x: 0, z: 0 },
        CHAMPIONS[id] ?? UNRELEASED_CHAMPIONS[id]!,
      );
      expect(pendingLaunch(caster, { vfx: tag, pos: { x: 1, z: 0 } })).toBeNull();
    }
    return;
  }
  if (id === 'sabran') await preloadSabranEffects();
  const exit = landmarks[tag] ?? landmarks[id];
  if (!exit) throw Error(`Missing exit for ${tag}`);
  const def = CHAMPIONS[id] ?? UNRELEASED_CHAMPIONS[id]!;
  preloadChampion(id, {} as THREE.WebGLRenderer);
  const template = await whenChampionTemplateReady(id);
  if (!template) throw Error(id);
  const scene = new THREE.Scene();
  scene.scale.z = -1;
  scene.position.z = 120;
  const fx = new VfxSystem(scene);
  const ability = key === 'A' ? null : def.abilities[key];
  const spec = ability?.spec.kind === 'skillshot' ? ability.spec : null;
  const maxima: Record<string, number> = {};
  for (const state of ['still', 'move', 'turn', 'hill', 'snap']) {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, {
        ring: false,
      });
      const visual = new ChampionVisual(template, root, rig, anchors);
      const holder = new THREE.Group();
      scene.add(holder);
      holder.add(root);
      const swingTurn = state === 'snap' && key !== 'A';
      const ground = state === 'hill' ? 0.83 : 0;
      const moving = state === 'move' || state === 'turn';
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw);
      const u = createChampion(1, 0, { x: 3, z: 5 }, def);
      const duel = new DuelMotion(holder);
      duel.sync(u, u.pos, 0, fx, true);
      const t = {
        kind: u.kind,
        mesh: holder,
        duel,
        pulseUntil: 0,
        yaw: state === 'turn' || swingTurn ? yaw - 1.6 : yaw,
        swingWindup: 0,
        bowAimUntil: 0,
        prev: u.pos,
        curr: u.pos,
      };
      holder.rotation.y = t.yaw;
      holder.position.set(3, ground, 5);
      visual.update(180, idle);
      if (moving) visual.update(260, { ...idle, moving, speed: u.moveSpeed });
      const d = (spec?.speed ?? 30) * 0.05;
      const p = {
        sourceId: 1,
        pos: { x: 3 + d * dx, z: 5 + d * dz },
        radius: spec?.radius ?? 0.35,
        vfx: tag,
      } as Projectile;
      const world = {
        time: 0,
        units: new Map([
          [1, u],
          [2, { ...u, pos: { x: 3 + dx * 3, z: 5 + dz * 3 } }],
        ]),
        championDef: () => def,
        projectiles: new Map<number, Projectile>(),
        isVisible: () => true,
      };
      const r = Object.assign(Object.create(Renderer.prototype), {
        world,
        scene,
        vfx: fx,
        followId: 1,
        viewerTeam: 0,
        look: () => 0,
        groundHeight: () => ground,
        tracked: new Map([[1, t]]),
        championVisuals: new Map([[1, visual]]),
        creatureVisuals: new Map(),
        flashMarker: vi.fn(),
      });
      const note = () =>
        r.onCombatNotes({
          golds: [],
          hits: [],
          attacks: key === 'A' ? [{ unitId: 1, targetId: 2 }] : [],
          casts: key === 'A' ? [] : [{ unitId: 1, key }],
        });
      now += 1000;
      // An attack turns on the windup note. Only instant casts arrive
      // in the same snapshot as the missile.
      if (key === 'A' || ability?.windup) {
        note();
        const ms = t.swingWindup || (ability?.windup ?? 0) * 1000;
        holder.rotation.y = t.yaw;
        for (let i = 0; i < ms; i += 16) {
          const dt = Math.min(16, ms - i);
          now += dt;
          visual.update(dt, { ...idle, windingUp: key !== 'A' });
        }
        if (key === 'A') holder.position.set(3 + 0.08 * dx, ground, 5 + 0.08 * dz);
      }
      // The attack itself turns at windup. A snap at its strike is
      // stress only. For a spell the same tick can start a new attack.
      if (state === 'snap' && key === 'A') holder.rotation.y = yaw - 1.6;
      world.projectiles.set(1, p);
      const vis = spellVisualOf(tag, r.world);
      const colors = spellColorsOf(tag, r.world, 0xffffff, vis?.projectilePalette);
      const mesh = vis?.projectile?.(p.radius, colors) ?? buildProjectileMesh(p, r.world, 0xffffff);
      const read = vi.spyOn(visual, 'muzzleWorld');
      const shot = {
        prev: p.pos,
        curr: p.pos,
        tag,
        mesh,
        colors,
        vis,
        trailDistance: 0,
        bornAt: now,
        spawnOfs: r.muzzleOffset(p),
      };
      expect(read).not.toHaveBeenCalled();
      scene.add(mesh);
      r.trackedProjectiles = new Map([[1, shot]]);
      if (swingTurn)
        r.onCombatNotes({
          golds: [],
          hits: [],
          attacks: [{ unitId: 1, targetId: 2 }],
          casts: ability?.windup ? [] : [{ unitId: 1, key }],
        });
      else if (key !== 'A' && !ability?.windup) note();
      now += 16;
      if (moving && now >= t.bowAimUntil) t.yaw += (yaw - t.yaw) * blendMotion(16, 62);
      holder.rotation.y = t.yaw;
      const travel =
        (moving ? u.moveSpeed * 0.016 : 0) +
        (key === 'A'
          ? 0.08 * swingPose(t.swingWindup + 16, t.swingWindup)
          : swingTurn
            ? (def.base.attackRange > RANGED_THRESHOLD ? 0.08 : 0.28) * swingPose(16, t.swingWindup)
            : 0);
      holder.position.set(3 + dx * travel, ground, 5 + dz * travel);
      visual.update(16, { ...idle, moving, speed: u.moveSpeed });
      duel.tick(now, now / 1000, 1, root);
      if (t.pulseUntil > now)
        holder.scale.setScalar(1 + 0.16 * Math.sin(((t.pulseUntil - now) / 280) * Math.PI));
      r.drawProjectiles(now, 1, 16);
      const node = exit.node === 'prop' ? anchors[0]?.prop : rig.getObjectByName(exit.node);
      if (!node) throw Error(exit.node);
      const tip = scene.worldToLocal(node.localToWorld(new THREE.Vector3(...exit.point)));
      maxima[state] = Math.max(maxima[state] ?? 0, tip.distanceTo(mesh.position));
      expect(mesh.visible).toBe(true);
      expect(r.trackedProjectiles.size).toBe(1);
      expect(read).toHaveBeenCalledTimes(1);
      if (id === 'vesk') expect(mesh.scale.x).toBeLessThan(0.25);
      if (id === 'ashvyn') expect(rig.getObjectByName('Eclipse')!.scale.x).toBeLessThan(0.001);
      const first = mesh.position.clone();
      holder.position.x += 4;
      r.drawProjectiles(now + 16, 1, 16);
      expect(read).toHaveBeenCalledTimes(1);
      expect(mesh.position.distanceTo(first)).toBeLessThan(0.001);
      shot.curr = { x: p.pos.x + dx * 2, z: p.pos.z + dz * 2 };
      r.drawProjectiles(now + 160, 1, 16);
      expect(
        mesh.position.distanceTo(new THREE.Vector3(shot.curr.x, ground + 1.2, shot.curr.z)),
      ).toBeLessThan(0.001);
      duel.clear();
      holder.removeFromParent();
      mesh.removeFromParent();
      visual.dispose();
    }
  }
  if (key !== 'A') {
    const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
    const visual = new ChampionVisual(template, root, rig, anchors);
    const stage = new THREE.Scene();
    stage.add(root);
    root.rotation.y = Math.PI / 2;
    visual.update(180, idle);
    const read = vi.fn(() => launchExit(stage, visual, tag));
    const preview = previewSpell(def, key, root, true, () => visual.playCast(key), undefined, read);
    stage.add(preview.scene);
    const existing = new Set(preview.scene.children);
    const cam = new THREE.PerspectiveCamera();
    const advance = (windingUp: boolean) =>
      visual.update(16, { ...idle, windingUp, stowAfterShot: true });
    now += (ability?.windup ?? 0) * 1000 + 16;
    preview.update(now, 16, cam, 384, advance);
    const node = exit.node === 'prop' ? anchors[0]?.prop : rig.getObjectByName(exit.node);
    const tip = node!.localToWorld(new THREE.Vector3(...exit.point));
    expect(
      preview.scene.children.filter(
        (child) => !existing.has(child) && child.position.distanceTo(tip) < 0.001,
      ),
    ).toHaveLength(1);
    preview.update(now + 16, 16, cam, 384, advance);
    expect(read).toHaveBeenCalledTimes(1);
    preview.dispose();
    visual.dispose();
  }
  for (const [state, gap] of Object.entries(maxima))
    expect.soft(gap, state).toBeLessThan(exit.tolerance);
});

// Shadow Volley is a cone in the sim. Its arrows are born in the effect
// on release of the telegraph, without a projectile snapshot.
it('hands the visible volley to the effect after the last pose of the charge', async () => {
  const def = CHAMPIONS.ashvyn!;
  preloadChampion(def.id, {} as THREE.WebGLRenderer);
  const template = (await whenChampionTemplateReady(def.id))!;
  const tag = 'ashvyn_Q';
  const vis = spellVisualOf(tag)!;
  for (const state of ['still', 'move', 'turn', 'hill']) {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const scene = new THREE.Scene();
      scene.scale.z = -1;
      scene.position.z = 120;
      const ground = state === 'hill' ? 0.83 : 0;
      const fx = new VfxSystem(scene, () => ground);
      const { root, rig, anchors } = instantiateChampion(def.id, template, 0xffffff, 0, {
        ring: false,
      });
      const visual = new ChampionVisual(template, root, rig, anchors);
      const holder = new THREE.Group();
      scene.add(holder);
      holder.add(root);
      holder.position.set(3, ground, 5);
      visual.update(180, idle);
      const u = createChampion(1, 0, { x: 3, z: 5 }, def);
      const aim = { x: 3 + 7 * Math.sin(yaw), z: 5 + 7 * Math.cos(yaw) };
      u.pendingSpell = { key: 'Q', aim, resolveAt: now / 1000 + 0.25 };
      const t = { mesh: holder, yaw: 0, prev: u.pos, curr: u.pos, pulseUntil: 0 };
      const r = Object.assign(Object.create(Renderer.prototype), {
        scene,
        tracked: new Map([[1, t]]),
        viewerTeam: 0,
        followId: 1,
        championVisuals: new Map([[1, visual]]),
        vfx: fx,
        world: { units: new Map([[1, u]]), championDef: () => def, isVisible: () => true },
        windups: new Map([[1, { key: 'Q', group: new THREE.Group(), aim, vis, colors: {} }]]),
      });
      r.onCombatNotes({ golds: [], hits: [], attacks: [], casts: [{ unitId: 1, key: 'Q' }] });
      holder.rotation.y = t.yaw;
      const advance = (dt: number) => {
        now += dt;
        visual.update(dt, { ...idle, moving: state === 'move' });
        holder.scale.setScalar(1 + 0.16 * Math.sin(((t.pulseUntil - now) / 280) * Math.PI));
      };
      advance(234);
      r.dropWindup(1, true);
      if (state === 'turn') holder.rotation.y -= 1.6 * blendMotion(16, 62);
      if (state === 'move') holder.position.x += 0.06;
      advance(16);
      fx.update(now, 16, new THREE.Vector3(0, 0, 1));
      const tip = scene.worldToLocal(
        rig.getObjectByName('BowGrip')!.localToWorld(new THREE.Vector3(...landmarks.ashvyn!.point)),
      );
      const fans = scene.children.filter((child) => child.name === 'volley');
      expect(fans).toHaveLength(1);
      expect
        .soft(fans[0]!.position.distanceTo(tip), state)
        .toBeLessThan(landmarks.ashvyn!.tolerance);
      for (const name of ['Eclipse', 'VolleyLeft', 'VolleyRight'])
        expect(rig.getObjectByName(name)!.scale.x).toBeLessThan(0.001);
      visual.dispose();
      fx.timed.dispose();
    }
  }
});
it('starts the Great Wave wall on the waterline at the first sim position, including on a hill', () => {
  const vis = spellVisualOf('maera_R')!;
  const colors = { main: 0, glow: 0 };
  const mesh = vis.projectile!(1.6, colors);
  const scene = new THREE.Scene();
  const fx = new VfxSystem(scene);
  const pos = { x: 0.8, z: 0 };
  const draw = Object.assign(Object.create(Renderer.prototype), {
    scene,
    vfx: fx,
    groundHeight: () => 0.83,
    trackedProjectiles: new Map([
      [1, { curr: pos, prev: pos, vis, colors, mesh, tag: 'maera_R', trailDistance: 0 }],
    ]),
  });
  draw.drawProjectiles(100, 1, 16);
  expect(mesh.position.x).toBe(pos.x);
  expect(new THREE.Box3().setFromObject(mesh).min.y).toBeCloseTo(0.83);
});
