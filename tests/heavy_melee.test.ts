import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  instantiateChampion,
  preloadChampion,
  whenChampionTemplateReady,
} from '../src/render/champions/assets';
import { ChampionVisual } from '../src/render/champions/visual';
import { Renderer } from '../src/render/renderer';
import { VfxSystem } from '../src/render/vfx/system';
import { CHAMPIONS } from '../src/sim/content/champions';
import { createChampion } from '../src/sim/unit';
import { idle } from './champion_pose';

let now = 100;
beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterEach(() => vi.unstubAllGlobals());

async function stage(id: string) {
  const def = CHAMPIONS[id]!;
  preloadChampion(id, {} as THREE.WebGLRenderer);
  const template = await whenChampionTemplateReady(id);
  if (!template) throw Error(id);
  const { root, rig, anchors } = instantiateChampion(id, template, 0xffffff, 0, { ring: false });
  const visual = new ChampionVisual(template, root, rig, anchors);
  const scene = new THREE.Scene();
  scene.scale.z = -1;
  const mesh = new THREE.Group();
  scene.add(mesh);
  mesh.add(root);
  const fx = new VfxSystem(scene);
  const unit = createChampion(1, 0, { x: 3, z: 4 }, def);
  const target = { ...unit, id: 2, pos: { x: 6, z: 4 } };
  const victim = new THREE.Group();
  victim.position.set(6, 0.8, 4);
  const actor = {
    mesh,
    kind: 'champion',
    yaw: -1.6,
    prev: unit.pos,
    curr: unit.pos,
    pulseUntil: 0,
    swingReach: 0,
  };
  mesh.rotation.y = actor.yaw;
  mesh.position.set(3, 0.8, 4);
  visual.update(180, idle);
  const world = {
    time: 0,
    units: new Map([
      [1, unit],
      [2, target],
    ]),
    championDef: () => def,
    isVisible: () => true,
    projectiles: new Map([
      [1, { sourceId: 1, pos: { x: 3, z: 3 }, vfx: id === 'torv' ? 'torv_R' : 'korrath_E' }],
    ]),
  };
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    world,
    scene,
    vfx: fx,
    followId: 1,
    viewerTeam: 0,
    look: () => 0,
    groundHeight: () => 0.8,
    tracked: new Map([
      [1, actor],
      [2, { ...actor, mesh: victim }],
    ]),
    championVisuals: new Map([[1, visual]]),
    creatureVisuals: new Map(),
    flashMarker: vi.fn(),
  });
  const note = (cast?: string) =>
    renderer.onCombatNotes({
      golds: [],
      hits: [],
      attacks: [{ unitId: 1, targetId: 2 }],
      casts: cast ? [{ unitId: 1, key: cast }] : [],
    });
  const draw = (dt: number) => {
    now += dt;
    mesh.rotation.y = actor.yaw;
    visual.update(dt, idle);
    scene.updateMatrixWorld(true);
    fx.update(now, dt, new THREE.Vector3(0, 0, 1));
  };
  return { actor, note, draw, fx, def, rig };
}
it.each(['korrath', 'torv'])(
  '%s turns on the attack note and flashes at contact on raised ground',
  async (id) => {
    const { actor, note, draw, fx, def } = await stage(id);
    const flash = vi.spyOn(fx, 'contact');
    note();
    expect(actor.yaw).toBeCloseTo(Math.PI / 2);
    expect(actor.swingReach).toBe(0);
    for (let f = 0; f < 7; f++) draw(49);
    expect(flash).not.toHaveBeenCalled();
    draw(7);
    expect(flash).toHaveBeenCalledOnce();
    const [x, z, , , , , height] = flash.mock.calls[0]!;
    expect(x).toBeCloseTo(3 + def.base.radius + def.base.attackRange);
    expect(z).toBeCloseTo(4);
    expect(height).toBeCloseTo(id === 'torv' ? 1.77 : 2.47);
  },
);
it.each(['korrath', 'torv'])(
  '%s follows the ground wave when an attack starts on the same tick',
  async (id) => {
    const { actor, note, draw, rig } = await stage(id);
    const head = () => rig.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3());
    const before = head();
    note(id === 'torv' ? 'R' : 'E');
    expect(actor.yaw).toBeCloseTo(Math.PI);
    expect(actor.pulseUntil).toBe(0);
    for (let f = 0; f < 5; f++) draw(1000 / 60);
    expect(head().y).toBeLessThan(before.y - 0.2);
  },
);
