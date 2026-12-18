// The fog of war's ground sheet, draped over the terrain. The fog is a
// canvas painted dark where the viewer's team has no sight and punched
// open around every friendly unit (renderer.ts, paintFog), mapped onto
// one mesh over the whole map. That mesh used to be a flat plane four
// meters up: the Star Orchard's ring discs and spawn terraces stand three
// to four meters above the ground, so a creature on its ring stood lit
// through the fog with its platform (the forest round, ADR 0023). The
// sheet now follows the ground: every vertex sits FOG_LIFT above the
// terrain under it, high enough that grass blades and boulders stay
// under it instead of poking through fully lit, and the same height
// over a disc as over the ground. Pure geometry over a height function,
// so the shape is testable without a renderer.

import * as THREE from 'three';

// Meters above the ground the sheet floats at.
export const FOG_LIFT = 4.1;
// Extend the sheet over the edges of the terrain. Outside the map
// square the canvas clamps to its edge.
export const FOG_MARGIN = 20;

// Preserve the samples per metre of the original 156 m Orchard as
// the courts grow. Only the sheet and height texture cover the margin.
export function fogResolution(size: number) {
  const scale = Math.max(1, (size + 2 * FOG_MARGIN) / (156 + 2 * FOG_MARGIN));
  return {
    pixels: Math.max(128, Math.ceil((size * 128) / 156)),
    segments: Math.ceil(78 * scale),
    ground: 1 + Math.ceil(95 * scale),
  };
}

export type HeightAt = (x: number, z: number) => number;

// The vertices and triangles of the sheet over a square map of `size`
// meters and its margin: a grid of (segments + 1) squared points, each
// lifted over the ground, with the texture's u along x and v against z
// over the square itself, the way the fog canvas is painted (x scaled to
// the canvas's width, z to its height).
export function fogSheetData(
  size: number,
  heightAt: HeightAt,
  segments = fogResolution(size).segments,
  lift = FOG_LIFT,
  margin = FOG_MARGIN,
): { positions: Float32Array; uvs: Float32Array; indices: Uint32Array } {
  const n = segments + 1;
  const positions = new Float32Array(n * n * 3);
  const uvs = new Float32Array(n * n * 2);
  const span = size + 2 * margin;
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = (ix / segments) * span - margin;
      const z = (iz / segments) * span - margin;
      const at = (iz * n + ix) * 3;
      positions[at] = x;
      positions[at + 1] = heightAt(x, z) + lift;
      positions[at + 2] = z;
      uvs[(iz * n + ix) * 2] = x / size;
      uvs[(iz * n + ix) * 2 + 1] = 1 - z / size;
    }
  }
  const indices = new Uint32Array(segments * segments * 6);
  let k = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * n + ix;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      // Two triangles a cell, wound to face up (+y).
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }
  return { positions, uvs, indices };
}

export function fogSheetGeometry(size: number, heightAt: HeightAt): THREE.BufferGeometry {
  const { segments } = fogResolution(size);
  const { positions, uvs, indices } = fogSheetData(size, heightAt, segments);
  // The Orchard's walkable surfaces start at 8 cm. At their edge a
  // sudden drop to the void can fold the translucent sheet over itself.
  // Limit the slope over empty cells alone, along both grid axes.
  const row = segments + 1;
  const empty = Math.fround(FOG_LIFT);
  const fall = ((size + 2 * FOG_MARGIN) / segments) * 0.43;
  const voidCells = Uint8Array.from({ length: row * row }, (_, i) =>
    Number(positions[3 * i + 1] === empty),
  );
  for (const [outer, step] of [
    [row, 1],
    [1, row],
  ] as const) {
    for (let i = 0; i < row; i++) {
      for (const direction of [-1, 1]) {
        const first = i * outer + (direction === 1 ? 0 : (row - 1) * step);
        for (let j = 1; j < row; j++) {
          const index = first + j * step * direction;
          if (!voidCells[index]) continue;
          const y = index * 3 + 1;
          positions[y] = Math.max(positions[y]!, positions[y - 3 * step * direction]! - fall);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

// The ground the camera sees through a point of the sheet. The sheet
// floats FOG_LIFT over the ground and the camera looks down at a slant, so
// a point of the sheet covers the ground a little farther along the view
// ray, not the ground under it: at the game camera's tilt about two and a
// half meters up the screen. Mapped by its own point, the sheet drew every
// clear circle that far off the unit it is around, and an enemy in sight at
// its near edge stood in the dark. Each vertex reads the canvas at this
// point instead, so the clear circle lands on the ground the unit sees.
// The vertex shader below does the same sum; this one is its test.
export function groundBehind(
  p: { x: number; y: number; z: number },
  camera: { x: number; y: number; z: number },
  lift = FOG_LIFT,
): { x: number; z: number } {
  const drop = camera.y - p.y;
  if (drop <= 1e-6) return { x: p.x, z: p.z };
  const k = lift / drop;
  return { x: p.x + (p.x - camera.x) * k, z: p.z + (p.z - camera.z) * k };
}

// The sheet's material: dark by the fog canvas's alpha, as the plain
// textured material drew it, read at groundBehind's point. `cameraLocal`
// is the camera in the sheet's own frame (the scene mirrors z), set every
// frame.
export function fogSheetMaterial(
  map: THREE.Texture,
  size: number,
  lift = FOG_LIFT,
): THREE.ShaderMaterial & { uniforms: FogSheetUniforms } {
  const uniforms: FogSheetUniforms = {
    fogMap: { value: map },
    fogSize: { value: size },
    fogLift: { value: lift },
    cameraLocal: { value: new THREE.Vector3(size / 2, 1000, size / 2) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
uniform float fogSize;
uniform float fogLift;
uniform vec3 cameraLocal;
varying vec2 vFogUv;
varying float vFogEdge;
void main() {
  // Feather the outermost sky beyond the islands. The playable square
  // and the ring platforms keep the full fog value.
  vec2 outer = abs(position.xz - fogSize * 0.5) - fogSize * 0.5;
  vFogEdge = 1.0 - smoothstep(13.0, ${FOG_MARGIN.toFixed(1)}, max(outer.x, outer.y));
  float drop = max(cameraLocal.y - position.y, 1e-3);
  vec2 ground = position.xz + (position.xz - cameraLocal.xz) * (fogLift / drop);
  vFogUv = vec2(ground.x / fogSize, 1.0 - ground.y / fogSize);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D fogMap;
varying vec2 vFogUv;
varying float vFogEdge;
void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(fogMap, vFogUv).a * vFogEdge);
}`,
    transparent: true,
    depthWrite: false,
  });
  return material as THREE.ShaderMaterial & { uniforms: FogSheetUniforms };
}

export interface FogSheetUniforms {
  [name: string]: THREE.IUniform;
  fogMap: { value: THREE.Texture };
  fogSize: { value: number };
  fogLift: { value: number };
  cameraLocal: { value: THREE.Vector3 };
}
