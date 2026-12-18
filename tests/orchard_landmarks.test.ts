import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { starOrchard } from '../server/star_orchard';
import { orchardSim } from '../src/net/replay';
import { fogDimTree, fogDimUniforms } from '../src/render/fog_dim';
import { dressGarden } from '../src/render/orchard/garden';
import { addLandmarks } from '../src/render/orchard/landmarks';
import { playerSight } from '../src/render/orchard/sight';
import { buildSentinels } from '../src/render/orchard/towers';
import { ORCHARD_MARGIN } from '../src/sim/content/orchard_courts';
import { TerrainNavGrid } from '../src/sim/terrain_nav';

function compile(mesh: THREE.Mesh) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms;
  (mesh.material as THREE.Material).onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('Orchard landmarks', () => {
  it('keeps six low camp seals on their spawn points and the cliff toes off the bridges', () => {
    const { map, navigation } = starOrchard();
    const nav = new TerrainNavGrid(navigation);
    const scenery = new THREE.Group();
    addLandmarks(scenery, map.camps, (x, z) => nav.heightAt(x, z));
    const atlas = new THREE.Texture();
    dressGarden(scenery, { atlas, plants: new THREE.Group() });
    const fog = fogDimUniforms(new THREE.Texture(), map.size, () => 0.08);
    fogDimTree(scenery, fog);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let stamps = 0,
      cliffs = 0;
    for (const mesh of scenery.children) {
      if (!(mesh instanceof THREE.InstancedMesh)) continue;
      const shader = compile(mesh);
      expect(shader.uniforms.orchardGround?.value).toBe(atlas);
      expect(shader.uniforms.colFogMap).toBe(fog.colFogMap);
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox!;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        if (mesh.name.startsWith('bank')) {
          cliffs++;
          expect(bounds.min.y).toBeLessThan(-2);
          expect(bounds.max.y).toBeLessThan(0.6);
          p.set(0, 0, 1.6).applyMatrix4(m);
          expect(nav.isWalkableAt(p.x + ORCHARD_MARGIN, ORCHARD_MARGIN - p.z)).toBe(false);
        } else {
          stamps++;
          p.setFromMatrixPosition(m);
          const x = p.x + ORCHARD_MARGIN,
            z = ORCHARD_MARGIN - p.z;
          expect(map.camps.find((c) => Math.hypot(c.x - x, c.z - z) < 0.001)?.kind).toBe(mesh.name);
          expect(p.y).toBeCloseTo(nav.heightAt(x, z), 3);
          expect(bounds.min.y).toBeLessThan(0);
          expect(bounds.max.y).toBeLessThan(0.17);
        }
      }
    }
    expect(stamps).toBe(6);
    expect(cliffs).toBe(99);
  });

  it('retains the fog and clears the sight window when the followed player leaves', () => {
    const root = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 6, 1), new THREE.MeshStandardMaterial());
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(6, 0.1, 6),
      new THREE.MeshStandardMaterial(),
    );
    root.add(wall, ground);
    const sight = playerSight(236);
    sight.dress(root);
    const fog = fogDimUniforms(new THREE.Texture(), 236, () => 0.08);
    fogDimTree(root, fog);
    const shader = compile(wall);
    expect(shader.uniforms.colFogMap).toBe(fog.colFogMap);
    expect(compile(ground).uniforms.orchardFocus).toBeUndefined();
    const focus = shader.uniforms.orchardFocus!.value as THREE.Vector4;
    expect(focus.w).toBe(0);
    sight.track(new THREE.Vector3(65, 1.63, 109));
    expect(focus.toArray()).toEqual([65, 2.75, 127, 1.66]);
    sight.track(null);
    expect(focus.w).toBe(0);
  });

  it('leaves the right ruins after a late join, collapse, reduced effects and replay seek', () => {
    const sim = orchardSim(starOrchard(), 7);
    const root = new THREE.Group();
    const sentinels = buildSentinels(sim.map.towers, root, () => 1.63);
    const towers = [...sim.units.values()].filter((u) => u.kind === 'tower');
    const [already, later, quiet] = towers;
    const ruinAt = (u: (typeof towers)[number]) =>
      root.children
        .find((o) => o.position.x === u.pos.x && o.position.z === -u.pos.z)!
        .getObjectByName('Ruin') as THREE.Mesh;
    sim.units.delete(already!.id);
    for (const u of towers.slice(1)) sentinels.structure(u, new THREE.Mesh());
    const age = (u: (typeof towers)[number]) => compile(ruinAt(u)).uniforms.fallAge!.value;
    sentinels.updateTowers(sim.units, 12, false);
    expect(ruinAt(already!).visible).toBe(true);
    expect(age(already!)).toBe(2);
    expect(ruinAt(later!).visible).toBe(false);
    sim.units.delete(later!.id);
    sentinels.updateTowers(sim.units, 12.25, false);
    expect(ruinAt(later!).visible).toBe(true);
    expect(age(later!)).toBe(0);
    sentinels.updateTowers(sim.units, 12.65, false);
    expect(age(later!)).toBeCloseTo(0.4);
    sim.units.delete(quiet!.id);
    sentinels.updateTowers(sim.units, 12.7, true);
    expect(age(quiet!)).toBe(2);
    expect(age(later!)).toBe(2);
    sim.units.set(later!.id, later!);
    sentinels.updateTowers(sim.units, 7, false);
    expect(ruinAt(later!).visible).toBe(false);
    for (const u of towers) {
      const geo = ruinAt(u).geometry;
      const pos = geo.getAttribute('position'),
        shard = geo.getAttribute('shard');
      const groups = new Set<number>();
      let radius = 0;
      for (let i = 0; i < pos.count; i++) {
        radius = Math.max(radius, Math.hypot(pos.getX(i), pos.getZ(i)));
        groups.add(shard.getW(i));
      }
      expect(groups.size).toBe(7);
      expect(radius).toBeLessThan(1.8);
    }
    sentinels.dispose();
  });
});
