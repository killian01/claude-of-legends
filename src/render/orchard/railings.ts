import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import railingsUrl from './railings.glb?url';

export { replacedRailing } from './surfaces';

// Unlike the four free-standing bridges, the plaza crossings share a
// continuous footing with mid lane. Recess that footing below the paving
// (5.75 m either side) so it cannot cut across the faces of the two vaults.
export function recessMidFooting(geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute('position');
  const axis = new THREE.Vector2(0.739, 0.674).normalize();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - 75.391305,
      z = -pos.getZ(i) - 77.34783;
    if (Math.abs(x * axis.x + z * axis.y) > 38) continue;
    const offset = z * axis.x - x * axis.y;
    const excess = offset - THREE.MathUtils.clamp(offset, -5.7, 5.7);
    pos.setX(i, pos.getX(i) + axis.y * excess);
    pos.setZ(i, pos.getZ(i) + axis.x * excess);
  }
}

export async function loadRailings(loader: GLTFLoader) {
  const { scene } = await loader.loadAsync(railingsUrl);
  if (!scene.children.length) throw new Error('Empty balustrade export');
  for (const part of scene.children) {
    if (
      !(part instanceof THREE.Mesh) ||
      !part.geometry.hasAttribute('color') ||
      !(part.material instanceof THREE.MeshStandardMaterial)
    ) {
      throw new Error('Missing balustrade paint');
    }
    part.receiveShadow = true;
    part.material.metalness = 0.06;
    part.material.roughness = 0.59;
  }
  return scene;
}

// The tiles have separate quantization transforms. Project both scales of
// the stone grain in world space so the painted surface spans their seams.
export function finishRailings(rails: THREE.Group, atlas: THREE.Texture) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  for (const tile of rails.children) {
    if (tile instanceof THREE.Mesh) materials.add(tile.material);
  }
  for (const material of materials) {
    material.customProgramCacheKey = () => 'orchard-enamel';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.orchardGround = { value: atlas };
      shader.vertexShader =
        'varying vec3 vEnamel;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vEnamel = (modelMatrix * vec4(transformed,1.0)).xyz;',
        );
      shader.fragmentShader =
        'varying vec3 vEnamel;\nuniform sampler2D orchardGround;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        {
          vec2 uv = vEnamel.xz + vEnamel.y * vec2(0.58,1.14);
          float broad = texture2D(orchardGround,uv / 43.0).b - 0.485;
          float grain = texture2D(orchardGround,uv.yx / 8.0).b - 0.485;
          float patina = 0.64*broad + 0.38*grain;
          vec3 shine = reflect(-normalize(vViewPosition), normal);
          float band = pow(max(0.0,1.0-abs(shine.x*.82+shine.y*.3-.2)),5.0);
          float sky = smoothstep(-0.2,2.1,vEnamel.y + broad*.54);
          if (diffuseColor.g > .79 && diffuseColor.r>.9) {
            outgoingLight += vec3(1.,.51,.115)*(.80+.3*band);
          } else if (diffuseColor.r > diffuseColor.b) {
            outgoingLight = outgoingLight*(.86 + .24*band + .22*patina)
                          + diffuseColor.rgb*(.083+.21*band);
          } else if (diffuseColor.g > 0.20) {
            outgoingLight += vec3(0.018,0.17,0.65) + band*vec3(0.26,0.55,0.68);
          } else {
            vec3 haze = mix(vec3(0.007,0.021,0.038),vec3(0.019,0.04,0.078),sky);
            outgoingLight = (outgoingLight*.77+haze*(.65+.55*band))*(1.+patina)
                          + vec3(.022,.035,.038)*smoothstep(.06,.32,patina);
          }
        }
        #include <opaque_fragment>`,
        );
    };
  }
}
