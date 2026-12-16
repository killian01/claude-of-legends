// The fog of war on what stands taller than its sheet. The Star Orchard's
// fog is a dark sheet draped FOG_LIFT over the ground (fog_sheet.ts): the
// ground, the grass and the boulders under it darken by it, but a tree
// crown, a tower or a Sanctum spike rising past it stood in front of it,
// fully lit in the dark. So the map's own materials take the fog as well:
// each fragment above the sheet darkens by the fog canvas at its own
// place, the way the sheet darkens what is under it, and a fragment under
// the sheet is left to the sheet, so nothing darkens twice. The sheet's
// height comes from a small picture of the ground's height (groundBytes),
// read where the fragment stands. Presentation only.

import * as THREE from 'three';
import { FOG_LIFT, FOG_MARGIN, type HeightAt } from './fog_sheet';

// Points along each side of the ground's height picture: at 196 m with
// its margins, about two meters a point, as fine as the sheet's own cells.
export const GROUND_CELLS = 96;

// The ground's height over the map square and its margin, one byte a
// point from `min` (0) to `min + span` (255): the height picture the
// material reads to know where the sheet floats. Row by row along z, each
// point at -margin + i / (cells - 1) * (size + 2 margin).
export function groundBytes(
  size: number,
  heightAt: HeightAt,
  cells = GROUND_CELLS,
  margin = FOG_MARGIN,
): { data: Uint8Array; min: number; span: number } {
  const heights = new Float32Array(cells * cells);
  const reach = size + 2 * margin;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let iz = 0; iz < cells; iz++) {
    for (let ix = 0; ix < cells; ix++) {
      const h = heightAt((ix / (cells - 1)) * reach - margin, (iz / (cells - 1)) * reach - margin);
      const v = Number.isFinite(h) ? h : 0;
      heights[iz * cells + ix] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const span = Math.max(max - min, 1e-3);
  const data = new Uint8Array(cells * cells * 4);
  for (let i = 0; i < heights.length; i++) {
    const byte = Math.round((((heights[i] ?? min) - min) / span) * 255);
    data[i * 4] = byte;
    data[i * 4 + 3] = 255;
  }
  return { data, min, span };
}

// Where the picture is read for a point of the map, its texel centers on
// the sampled points, as the shader below reads it.
export function groundUv(
  x: number,
  z: number,
  size: number,
  cells = GROUND_CELLS,
  margin = FOG_MARGIN,
): { u: number; v: number } {
  const reach = size + 2 * margin;
  return {
    u: (0.5 + ((x + margin) / reach) * (cells - 1)) / cells,
    v: (0.5 + ((z + margin) / reach) * (cells - 1)) / cells,
  };
}

// Whether a point stands above the sheet over the ground under it: the
// rule the shader applies to each fragment.
export function aboveSheet(y: number, ground: number, lift = FOG_LIFT): boolean {
  return y > ground + lift;
}

export interface FogDimUniforms {
  [name: string]: THREE.IUniform;
  colFogMap: { value: THREE.Texture };
  colFogSize: { value: number };
  colFogLift: { value: number };
  colFogGround: { value: THREE.Texture };
  colFogGroundMin: { value: number };
  colFogGroundSpan: { value: number };
  colFogCells: { value: number };
  colFogMargin: { value: number };
  // The scene's world into the map's own frame (the scene mirrors z), the
  // frame the fog canvas and the ground are read in.
  colFogFromWorld: { value: THREE.Matrix4 };
}

// The uniforms every patched material shares: the fog canvas, and the
// ground's height picture built once for the match's map.
export function fogDimUniforms(
  fogMap: THREE.Texture,
  size: number,
  heightAt: HeightAt,
): FogDimUniforms {
  const ground = groundBytes(size, heightAt);
  const texture = new THREE.DataTexture(ground.data, GROUND_CELLS, GROUND_CELLS);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return {
    colFogMap: { value: fogMap },
    colFogSize: { value: size },
    colFogLift: { value: FOG_LIFT },
    colFogGround: { value: texture },
    colFogGroundMin: { value: ground.min },
    colFogGroundSpan: { value: ground.span },
    colFogCells: { value: GROUND_CELLS },
    colFogMargin: { value: FOG_MARGIN },
    colFogFromWorld: { value: new THREE.Matrix4() },
  };
}

const VERTEX_PARS = /* glsl */ `
uniform mat4 colFogFromWorld;
varying vec3 vColFogAt;
`;

const VERTEX_BODY = /* glsl */ `
vec4 colPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  colPosition = instanceMatrix * colPosition;
#endif
vColFogAt = ( colFogFromWorld * modelMatrix * colPosition ).xyz;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D colFogMap;
uniform float colFogSize;
uniform float colFogLift;
uniform sampler2D colFogGround;
uniform float colFogGroundMin;
uniform float colFogGroundSpan;
uniform float colFogCells;
uniform float colFogMargin;
varying vec3 vColFogAt;
`;

const FRAGMENT_BODY = /* glsl */ `
{
  float colReach = colFogSize + 2.0 * colFogMargin;
  vec2 colAt = ( vColFogAt.xz + colFogMargin ) / colReach;
  vec2 colGroundUv = ( 0.5 + clamp( colAt, 0.0, 1.0 ) * ( colFogCells - 1.0 ) ) / colFogCells;
  float colGround = colFogGroundMin + texture2D( colFogGround, colGroundUv ).r * colFogGroundSpan;
  if ( vColFogAt.y > colGround + colFogLift ) {
    vec2 colFogUv = vec2( vColFogAt.x / colFogSize, 1.0 - vColFogAt.z / colFogSize );
    gl_FragColor.rgb *= 1.0 - texture2D( colFogMap, clamp( colFogUv, 0.0, 1.0 ) ).a;
  }
}
`;

// The shader sources a material compiles, with the fog above the sheet
// added; anything without the chunks it hooks onto is left as it was.
export function fogDimShader(shader: { vertexShader: string; fragmentShader: string }): boolean {
  if (!shader.vertexShader.includes('#include <project_vertex>')) return false;
  if (!shader.fragmentShader.includes('#include <dithering_fragment>')) return false;
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${VERTEX_PARS}\nvoid main() {`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${FRAGMENT_PARS}\nvoid main() {`)
    .replace('#include <dithering_fragment>', `${FRAGMENT_BODY}\n#include <dithering_fragment>`);
  return true;
}

const patched = new WeakSet<THREE.Material>();

// Gives one material the fog above the sheet, once.
export function fogDimMaterial(material: THREE.Material, uniforms: FogDimUniforms): void {
  if (patched.has(material)) return;
  patched.add(material);
  const before = material.onBeforeCompile;
  const own =
    material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? material.customProgramCacheKey
      : null;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    if (!fogDimShader(shader)) return;
    for (const [name, uniform] of Object.entries(uniforms)) shader.uniforms[name] = uniform;
  };
  material.customProgramCacheKey = () => `col-fog-dim|${own ? own.call(material) : ''}`;
  material.needsUpdate = true;
}

// Every material under a root of the map's scenery, patched.
export function fogDimTree(root: THREE.Object3D, uniforms: FogDimUniforms): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m) fogDimMaterial(m, uniforms);
    }
  });
}

// A body drawn while it stands in the fog (the Warden, a ring's creature,
// a tower built in the engine; sim/revealed.ts): the solid hide darkens
// with the ground under it, so the sheet no longer cuts it in two, a dark
// lower half under a fully lit top. What gives light keeps it: a beacon,
// a flame, a glow (a see-through material) still marks where the body
// stands from across the map.
export function fogDimBody(root: THREE.Object3D, uniforms: FogDimUniforms): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m && !m.transparent) fogDimMaterial(m, uniforms);
    }
  });
}
