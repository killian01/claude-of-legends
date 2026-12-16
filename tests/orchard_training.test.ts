import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ornament } from '../src/render/figures/spellwork';
import { FollowCamera } from '../src/render/follow_camera';
import { buildPostMesh } from '../src/render/post_shapes';
import { buildChargeGuide } from '../src/render/vfx/charge_guide';
import { zoneBorder } from '../src/render/vfx/shapes';
import type { VfxSystem } from '../src/render/vfx/system';
import { KORRATH } from '../src/sim/content/champions/korrath';
import { SYLRA } from '../src/sim/content/champions/sylra';
import { VESK } from '../src/sim/content/champions/vesk';
import { STRIKEPOSTS } from '../src/sim/content/strikeposts';
import { createStrikepost } from '../src/sim/unit';

const at = { x: 22, z: 37 };

describe('Range', () => {
  for (const kind of ['bare', 'plated'] as const) {
    it(`${kind} reacts once even to a hit that refills the post, with the socket planted`, () => {
      const unit = createStrikepost(7, STRIKEPOSTS[kind], at);
      const { holder, barY, post } = buildPostMesh(unit, new THREE.Group());
      const twin = buildPostMesh(unit, new THREE.Group());
      const fx = { sparkBurst: vi.fn(), onSound: vi.fn() } as unknown as VfxSystem;
      const body = holder.children[1] as THREE.Mesh;
      expect(holder.children).toHaveLength(2);
      expect(body.geometry).toBe((twin.holder.children[1] as THREE.Mesh).geometry);
      expect(body.material).not.toBe((twin.holder.children[1] as THREE.Mesh).material);
      const socket = new THREE.Box3().setFromObject(holder.children[0]!, true);
      expect(socket.min.y).toBe(0);
      post.sync(unit, 0, 10, fx);
      expect(fx.onSound).not.toHaveBeenCalled();
      unit.lastDamagedAt = 2;
      post.sync(unit, 0, 200, fx);
      post.sync(unit, 0, 240, fx);
      post.tick(264);
      expect(body.rotation.x).toBeGreaterThan(0);
      expect(new THREE.Box3().setFromObject(holder, true).max.y).toBeLessThan(barY);
      expect(new THREE.Box3().setFromObject(holder.children[0]!, true)).toEqual(socket);
      expect(fx.onSound).toHaveBeenCalledWith(kind === 'plated' ? 'chain' : 'blunt', at.x, at.z);
      expect(fx.sparkBurst).toHaveBeenCalledTimes(1);
      post.tick(690);
      expect(Math.abs(body.rotation.x)).toBe(0);
      holder.visible = false;
      post.sync(unit, 170, 920, fx);
      expect(fx.onSound).toHaveBeenCalledTimes(1);
    });
  }
});

describe('cast warnings', () => {
  it('keeps the steady pollen inside the spell width without relying on particles', () => {
    const def = SYLRA.abilities.Q.spec;
    if (def.kind !== 'skillshot') throw Error('wrong shape');
    const leaf = ornament('pollen');
    const box = new THREE.Box3().setFromObject(leaf, true);
    expect(box.min.x).toBeLessThan(0);
    expect(box.max.x).toBeGreaterThan(0);
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(def.radius);
    expect(leaf.geometry).toBe(ornament('pollen').geometry);
    expect(leaf.userData.sharedGeo).toBe(true);
    expect(leaf.material.toneMapped).toBe(false);
  });

  it('keeps the warning inside the radius and identifies an inward pull by shape', () => {
    for (const pull of [false, true]) {
      const ring = zoneBorder(5, true, 0x68ddff, pull);
      const positions = ring.geometry.getAttribute('position');
      const radii = Array.from({ length: positions.count }, (_, i) =>
        Math.hypot(positions.getX(i), positions.getY(i)),
      );
      expect(Math.max(...radii)).toBeCloseTo(5, 5);
      expect(Math.min(...radii) < 4.5).toBe(pull);
      expect(ring.material.vertexColors).toBe(true);
    }
  });
  const ground = (x: number, z: number) => 0.023 * x + 0.021 * z;
  const flat = () => 0;
  const shaderFor = (mesh: THREE.Mesh) => {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.basic.vertexShader,
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    } as THREE.WebGLProgramParametersWithUniforms;
    (mesh.material as THREE.Material).onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return shader.uniforms;
  };
  it('lays both edges along the height of the terrain for the full range, in every direction', () => {
    const def = VESK.abilities.R.spec;
    if (def.kind !== 'skillshot') throw Error('wrong shape');
    const guide = buildChargeGuide('vesk_R', def, true, ground)!;
    const strip = guide.group.children[0] as THREE.Mesh;
    const p = strip.geometry.getAttribute('position');
    const uv = strip.geometry.getAttribute('uv');
    for (const [x, z] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ] as const) {
      guide.update(at, { x: at.x + x, z: at.z + z }, 0.4);
      for (let i = 0; i < p.count; i++) {
        const dx = p.getX(i),
          dz = p.getZ(i);
        expect(dx * x + dz * z).toBeCloseTo(def.range * uv.getY(i), 4);
        expect(dx * z - dz * x).toBeCloseTo(def.radius * (2 * uv.getX(i) - 1), 4);
        expect(p.getY(i)).toBeCloseTo(ground(at.x + dx, at.z + dz) + 0.146, 5);
      }
    }
    expect(shaderFor(strip).progress!.value).toBe(0.4);
    expect(buildChargeGuide('vesk_Q', VESK.abilities.Q.spec, true, flat)).toBeUndefined();
  });
  it('keeps the inner and outer radii fixed and stops the path at the landing rim', () => {
    const guide = buildChargeGuide('korrath_R', KORRATH.abilities.R.spec, false, flat)!;
    const disc = guide.group.getObjectByName('landing') as THREE.Mesh;
    const path = guide.group.getObjectByName('path') as THREE.Mesh;
    guide.update(at, { x: at.x, z: at.z + 7 }, 0.95);
    const u = shaderFor(disc);
    expect(u.centerRadius!.value).toBe(1.5);
    expect(u.span!.value.x).toBe(6);
    expect(u.progress!.value).toBe(0.95);
    expect(disc.position.z).toBe(7);
    expect(new THREE.Box3().setFromObject(path).max.z).toBeCloseTo(4);
    guide.update(at, at, 0);
    expect(path.visible).toBe(false);
    expect(u.span!.value.x).toBe(6);
    expect(new THREE.Box3().setFromObject(disc).max.z).toBeCloseTo(3);
  });
});

describe('camera handovers', () => {
  const p = (x: number) => new THREE.Vector3(x, 0, 0);
  it('tracks ordinary motion exactly and allows an interrupted switch without a jump', () => {
    const lens = new FollowCamera();
    expect(lens.focus(0, p(30), 1, false).x).toBe(30);
    expect(lens.focus(10, p(31), 1, false).x).toBe(31);
    expect(lens.focus(20, p(56), 2, false).x).toBe(31);
    const mid = lens.focus(109, p(57), 2, false).x;
    expect(mid).toBeGreaterThan(31);
    expect(mid).toBeLessThan(57);
    expect(lens.focus(110, p(7), 3, false).x).toBe(mid);
    expect(lens.focus(390, p(9), 3, false).x).toBe(9);
    expect(lens.moving).toBe(false);
  });
  it('lets manual pan and reduced effects take over, carries the curve on a moving planet', () => {
    const lens = new FollowCamera();
    lens.focus(0, p(45), 1, false);
    lens.respawn(1);
    expect(lens.focus(10, p(10), 1, false).x).toBe(45);
    lens.rechart((x, z) => ({ x: x - 5, z }));
    expect(lens.focus(10, p(5), 1, false).x).toBe(40);
    expect(lens.focus(30, p(3), null, false).x).toBe(3);
    expect(lens.focus(45, p(13), 1, false).x).toBe(3);
    expect(lens.focus(55, p(14), 1, true).x).toBe(14);
    expect(lens.moving).toBe(false);
  });
});
