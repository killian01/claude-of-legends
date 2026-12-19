import * as THREE from 'three';

const LEAVES =
  /nuances du bosquet|nervures du sous-bois|^(Cedar|Cypress(Light)?|Olive|Grass|TallGrass|Fern|Reed|BushLeaf|BushTop)$/;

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

// A static canopy uses the standard depth pass. Keep the height gradient
// and mottling on merged patches without deforming vertices in either pass.
export function tintFoliage(root: THREE.Object3D): void {
  const patched = new Set<THREE.Material>();
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !part.geometry.hasAttribute('leafHeight')) return;
    const material: THREE.Material = part.material;
    if (patched.has(material)) return;
    patched.add(material);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${key}|canopy`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      const header = 'varying vec3 leafTint;\n';
      shader.vertexShader =
        header +
        'attribute float leafHeight;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            leafTint = mix(vec3(.86,.91,.96),vec3(1.09,1.05,1.),leafHeight);
          #else
            float patchTone = sin(dot(position, vec3(0.42, 0.21, 0.32)));
            leafTint = mix(vec3(0.62, 0.74, 0.87), vec3(1.86, 1.52, 1.09), leafHeight);
            leafTint *= 1.0 + vec3(0.29, 0.13, -0.08) * patchTone;
          #endif
        `,
        );
      shader.fragmentShader =
        header +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= leafTint;',
        );
    };
  });
}
