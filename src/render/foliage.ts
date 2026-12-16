import * as THREE from 'three';

const LEAVES =
  /nuances du bosquet|nervures du sous-bois|^(Cypress(Light)?|Olive|Grass|TallGrass|Fern|Reed|BushLeaf|BushTop)$/;

export function prepareFoliage(geometry: THREE.BufferGeometry, name: string): void {
  if (!LEAVES.test(name) || geometry.hasAttribute('leafHeight')) return;
  const positions = geometry.getAttribute('position');
  let base = Infinity;
  let top = -Infinity;
  for (let index = 0; index < positions.count; index++) {
    const height = positions.getY(index);
    base = Math.min(base, height);
    top = Math.max(top, height);
  }
  const weights = new Uint8Array(positions.count);
  if (top > base) {
    for (let index = 0; index < positions.count; index++) {
      weights[index] = Math.round(255 * ((positions.getY(index) - base) / (top - base)));
    }
  }
  geometry.setAttribute('leafHeight', new THREE.Uint8BufferAttribute(weights, 1, true));
}

const VERTEX = `
  float patchTone = sin(dot(position, vec3(0.42, 0.21, 0.32)));
  float gust = sin(leafTime * 1.65 + dot(position, vec3(0.53, 0.26, -0.31)) + patchTone);
  vec3 breeze = vec3(0.105, 0.0, -0.055);
  #ifdef LEAF_PLANET
    vec3 up = normalize(position);
    breeze -= up * dot(up, breeze);
  #endif
  transformed += breeze * gust * leafHeight * leafHeight;
  leafTint = mix(vec3(0.62, 0.74, 0.87), vec3(1.86, 1.52, 1.09), leafHeight);
  leafTint *= 1.0 + vec3(0.29, 0.13, -0.08) * patchTone;
`;

export class Foliage {
  readonly time = { value: 0 };
  private readonly depth = new THREE.MeshDepthMaterial();

  constructor(root: THREE.Object3D, planet: boolean) {
    const patched = new Set<THREE.Material>();
    const dress = (material: THREE.Material): void => {
      if (patched.has(material)) return;
      patched.add(material);
      const before = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.customProgramCacheKey = () => `${key}|foliage:${planet}`;
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);
        shader.uniforms.leafTime = this.time;
        const header = 'varying vec3 leafTint;\n';
        shader.vertexShader =
          (planet ? '#define LEAF_PLANET\n' : '') +
          header +
          'attribute float leafHeight;\nuniform float leafTime;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>\n${VERTEX}`,
          );
        if (material !== this.depth) {
          shader.fragmentShader =
            header +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              '#include <color_fragment>\ndiffuseColor.rgb *= leafTint;',
            );
        }
      };
    };
    root.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.geometry.hasAttribute('leafHeight')) return;
      dress(part.material);
      if (part.castShadow) {
        dress(this.depth);
        part.customDepthMaterial = this.depth;
      }
    });
  }

  dispose(): void {
    this.depth.dispose();
  }
}
