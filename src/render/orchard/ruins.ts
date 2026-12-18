import * as THREE from 'three';
import type { TowerSpot } from '../../sim/content/map';
import type { Unit } from '../../sim/unit';
import data from '../figures/landmarks.json';
import { readFigure } from '../figures/mesh';

type Design = 'spire' | 'astrolabe' | 'portico';

// Keep one draw per ruin. The first Blender group is the stationary core.
// The other six rotate around their own centres, land and settle.
function fragments(design: Design, color: number) {
  const { geo, joints } = readFigure(data.models[design], data.palette, color);
  const position = geo.getAttribute('position');
  const bounds = Array.from({ length: 7 }, () => new THREE.Box3());
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    bounds[joints[i]!]!.expandByPoint(point.fromBufferAttribute(position, i));
  }
  const pivots = bounds.map((box) => box.getCenter(new THREE.Vector3()));
  const pieces = new THREE.Float32BufferAttribute(new Float32Array(position.count * 4), 4);
  for (let i = 0; i < position.count; i++) {
    const group = joints[i]!;
    const pivot = pivots[group]!;
    pieces.setXYZW(i, pivot.x, pivot.y, pivot.z, group);
  }
  geo.setAttribute('shard', pieces);
  // Account for the initial position above the plinth during frustum culling.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4.7, 0), 5.4);
  return geo;
}

function fallenStone(geometry: THREE.BufferGeometry) {
  const age = { value: 2 };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.89,
  });
  mat.customProgramCacheKey = () => 'orchard-fracture';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.fallAge = age;
    shader.vertexShader =
      'attribute vec4 shard; uniform float fallAge;\n' +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
      #include <beginnormal_vertex>
      float drop = 2.8 + 5.34*fract(.617*shard.w);
      float time = max(0.,fallAge-.017*shard.w);
      float impact = sqrt(drop/11.0);
      float progress = min(1.,time/impact);
      float angle = (1.-progress)*(.82+.19*shard.w)*sign(mod(shard.w,2.)-.5);
      mat2 spin = mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      if(shard.w>0.) objectNormal.xy = spin*objectNormal.xy;
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      if(shard.w>0.){
        transformed.xy=spin*(transformed.xy-shard.xy)+shard.xy;
        // Spread the pieces away from the core before they hit the
        // plinth. Each shard returns to its exact Blender transform.
        transformed.xz+=shard.xz*(1.-progress)*(1.96*progress-.52);
        float afterHit = max(0.,time-impact);
        transformed.y+=max(0.,drop-11.*time*time)+max(0.,afterHit*(2.1-11.*afterHit));
      }
      `,
        );
  };
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'Ruin';
  mesh.visible = false;
  mesh.receiveShadow = true;
  return { mesh, age, unitId: -1, start: -Infinity };
}

export function buildRuins() {
  const pool = new Map<string, THREE.BufferGeometry>();
  const sites = new Map<TowerSpot, ReturnType<typeof fallenStone>>();
  let previous = -Infinity;
  return {
    add(base: THREE.Mesh, site: TowerSpot, design: Design, color: number) {
      const key = design + color;
      if (!pool.has(key)) pool.set(key, fragments(design, color));
      const ruin = fallenStone(pool.get(key)!);
      base.add(ruin.mesh);
      sites.set(site, ruin);
    },
    bind(site: TowerSpot, id: number) {
      sites.get(site)!.unitId = id;
    },
    // Towers are always public in the match snapshot. A late join or
    // replay seek must show the remains without replaying a destruction.
    update(units: ReadonlyMap<number, Readonly<Unit>>, time: number, reduced: boolean) {
      const jump = time < previous - 0.2 || time - previous > 1;
      for (const ruin of sites.values()) {
        const unit = units.get(ruin.unitId);
        if (unit?.kind === 'tower' && !unit.dead) {
          ruin.mesh.visible = false;
          continue;
        }
        if (!ruin.mesh.visible) ruin.start = time;
        if (jump || reduced || ruin.unitId < 0) ruin.start = -Infinity;
        ruin.age.value = THREE.MathUtils.clamp(time - ruin.start, 0, 2);
        ruin.mesh.visible = true;
      }
      previous = time;
    },
  };
}
