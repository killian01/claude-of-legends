// The snow that lies on the Star Orchard while the Snowfall is on (CONTEXT.md:
// Snowfall): the map's own materials whiten where they face the sky, in
// patches, thin on the paved lanes where the fight is read and thick on the
// grass, the crowns and the roofs. No mesh is added and no picture is
// loaded: a few instructions in the materials the map already draws, on
// every rung of the quality ladder. Presentation only.

import * as THREE from 'three';

const NOISE_CELLS = 64;

// Soft tiled noise, one byte a point: where the snow lies and where the wind
// took it. The same every time.
export function snowNoise(cells = NOISE_CELLS): Uint8Array {
  const at = (x: number, y: number, period: number): number => {
    const px = ((x % period) + period) % period;
    const py = ((y % period) + period) % period;
    let h = Math.imul(px + 1, 374761393) ^ Math.imul(py + 1, 668265263) ^ (period * 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  const out = new Uint8Array(cells * cells * 4);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      let v = 0;
      let weight = 0.5;
      for (const period of [4, 8, 16, 32]) {
        const x = (i / cells) * period;
        const y = (j / cells) * period;
        const [cx, cy] = [Math.floor(x), Math.floor(y)];
        const [fx, fy] = [smooth(x - cx), smooth(y - cy)];
        const top = at(cx, cy, period) * (1 - fx) + at(cx + 1, cy, period) * fx;
        const low = at(cx, cy + 1, period) * (1 - fx) + at(cx + 1, cy + 1, period) * fx;
        v += (top * (1 - fy) + low * fy) * weight;
        weight /= 2;
      }
      const k = (j * cells + i) * 4;
      out[k] = out[k + 1] = out[k + 2] = Math.round(Math.min(1, v / 0.9375) * 255);
      out[k + 3] = 255;
    }
  }
  return out;
}

// How much snow a material of the export takes, 0 for none: what glows, the
// water and the see-through stay bare.
export function snowDepth(m: THREE.Material): number {
  if (!(m instanceof THREE.MeshStandardMaterial) || m.transparent) return 0;
  if (/coeur saphir|cristal|Amber|eau|water/i.test(m.name)) return 0;
  if (/Limestone/.test(m.name)) return 0.74;
  if (/Gold|Bronze|Obsidian/.test(m.name)) return 0.55;
  return 1;
}

const VERTEX_PARS = /* glsl */ `
varying vec3 vColSnowAt;
`;
const VERTEX_BODY = /* glsl */ `
{
  vec4 snowPosition = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    snowPosition = instanceMatrix * snowPosition;
  #endif
  vColSnowAt = ( modelMatrix * snowPosition ).xyz;
}
`;
const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D colSnowNoise;
uniform float colSnowDepth;
varying vec3 vColSnowAt;
`;
const FRAGMENT_BODY = /* glsl */ `
{
  float snowUp = inverseTransformDirection( normal, viewMatrix ).y;
  float snowWide = texture2D( colSnowNoise, vColSnowAt.xz / 31.0 ).r;
  float snowFine = texture2D( colSnowNoise, vColSnowAt.zx / 6.3 ).r;
  float snowLies = smoothstep( 0.27, 0.56, snowWide * 0.66 + snowFine * 0.34 + ( colSnowDepth - 0.6 ) * 0.5 );
  float snow = colSnowDepth * snowLies * smoothstep( 0.24, 0.66, snowUp + ( snowFine - 0.5 ) * 0.35 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.72, 0.80, 0.93 ) * ( 0.86 + 0.2 * snowFine ), snow );
  roughnessFactor = mix( roughnessFactor, 0.82, snow );
  metalnessFactor *= 1.0 - snow;
}
`;

const LIT = '#include <lights_physical_fragment>';

// The shader sources a material compiles, with the snow added; anything
// without the chunks it hooks onto is left as it was.
export function snowShader(shader: { vertexShader: string; fragmentShader: string }): boolean {
  if (!shader.vertexShader.includes('#include <project_vertex>')) return false;
  if (!shader.fragmentShader.includes(LIT)) return false;
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${VERTEX_PARS}\nvoid main() {`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${FRAGMENT_PARS}\nvoid main() {`)
    .replace(LIT, `${FRAGMENT_BODY}\n${LIT}`);
  return true;
}

export class SnowCover {
  private readonly noise: THREE.DataTexture;
  private readonly laid = new WeakSet<THREE.Material>();

  constructor() {
    this.noise = new THREE.DataTexture(snowNoise(), NOISE_CELLS, NOISE_CELLS);
    this.noise.wrapS = this.noise.wrapT = THREE.RepeatWrapping;
    this.noise.magFilter = THREE.LinearFilter;
    this.noise.minFilter = THREE.LinearMipmapLinearFilter;
    this.noise.generateMipmaps = true;
    this.noise.needsUpdate = true;
  }

  // Every material under a root of the map's scenery, once each.
  lay(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (m) this.layOn(m);
      }
    });
  }

  private layOn(m: THREE.Material): void {
    const depth = snowDepth(m);
    if (depth === 0 || this.laid.has(m)) return;
    this.laid.add(m);
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      if (!snowShader(shader)) return;
      shader.uniforms.colSnowNoise = { value: this.noise };
      shader.uniforms.colSnowDepth = { value: depth };
    };
    m.customProgramCacheKey = () => `${key}|snow`;
    m.needsUpdate = true;
  }

  dispose(): void {
    this.noise.dispose();
  }
}
