import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { fogDimTree, fogDimUniforms } from '../src/render/fog_dim';
import { FOG_LIFT, fogSheetGeometry } from '../src/render/fog_sheet';
import { dressGarden } from '../src/render/orchard/garden';
import { sceneryVisibility } from '../src/render/orchard/visibility';

describe('Star Orchard scenery', () => {
  it('sets the base enamel uniform even when the friendly slot is zero', () => {
    const root = new THREE.Group();
    const materials = [0, 1].map((team) => {
      const material = new THREE.MeshStandardMaterial();
      material.name = `Limestone Esplanade_${team}`;
      root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
      return material;
    });
    dressGarden(root, { atlas: new THREE.Texture(), plants: new THREE.Group() }, true, [], 1);
    for (const [team, material] of materials.entries()) {
      const shader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      } as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.courtSide?.value).toBe(team === 1 ? 0 : 1);
      expect(shader.fragmentShader).toContain('uniform float courtSide;');
    }
  });

  it('keeps only the visible transforms and restores them on a return pan', () => {
    const group = new THREE.Group();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
    for (let i = 0; i < 3; i++)
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 10, 0, -5));
    group.add(mesh);
    group.updateMatrixWorld(true);
    const cull = sceneryVisibility(group);
    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 10);
    for (const x of [10, 0, 20, 50, 10]) {
      camera.position.x = x;
      camera.updateMatrixWorld(true);
      cull(camera);
      expect(mesh.count).toBe(x === 50 ? 0 : 1);
      expect(mesh.visible).toBe(x !== 50);
      if (mesh.visible) {
        expect(mesh.instanceMatrix.array[12]).toBe(x);
        expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
      }
      const version = mesh.instanceMatrix.version;
      cull(camera);
      expect(mesh.instanceMatrix.version).toBe(version);
    }
  });

  it('loads one instanced draw per species and keeps it under the fog of war', async () => {
    const bytes = readFileSync('src/render/orchard/understory.glb');
    const { scene: plants } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    const root = new THREE.Group();
    const atlas = new THREE.Texture();
    dressGarden(root, { atlas, plants });
    const fog = fogDimUniforms(new THREE.Texture(), 156, () => 0.08);
    fogDimTree(root, fog);
    let groups = 0;
    let sites = 0;
    plants.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      groups++;
      sites += part.count;
      expect(part.geometry.hasAttribute('color')).toBe(true);
      const shader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      } as THREE.WebGLProgramParametersWithUniforms;
      part.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.orchardGround?.value).toBe(atlas);
      expect(shader.uniforms.colFogMap).toBe(fog.colFogMap);
      expect(shader.vertexShader).toContain('instanceMatrix * colPosition');
    });
    expect(groups).toBe(5);
    expect(sites).toBe(1886);
  });

  it('softens drops over the void without moving paths or raised platforms', () => {
    const h = (x: number, z: number) => (x < 18 && z > 135 ? 3.31 : z < 100 ? 0.08 : 0);
    const pos = fogSheetGeometry(156, h).getAttribute('position');
    let slopes = 0;
    for (let i = 0; i < pos.count; i++) {
      const ground = h(pos.getX(i), pos.getZ(i));
      if (ground > 0) expect(pos.getY(i)).toBeCloseTo(ground + FOG_LIFT, 4);
      else if (pos.getY(i) > FOG_LIFT + 0.01) slopes++;
    }
    expect(slopes).toBeGreaterThan(0);
  });
});
