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
    part.material.metalness = 0.39;
    part.material.roughness = 0.37;
  }
  return scene;
}

// Worn edges and scoring on iron only. Use the same noise atlas as the stone.
const steelPatina = /* glsl */ `
        {
          vec3 pos = vEnamel;
          vec3 N = normalize(cross(dFdx(pos),dFdy(pos)));
          vec2 uv = vec2(pos.x - pos.z*.74, pos.y + .43*pos.x + .46*pos.z);
          float broad = texture2D(orchardGround,uv*.157).b - .485;
          float grit = texture2D(orchardGround,uv.yx*.61).b - .485;
          float scuff = texture2D(orchardGround,uv * vec2(.105,1.22)).b - .485;
          float edge = smoothstep(.18,.37,scuff + grit*.35 + broad*.24);
          float ash = clamp(.88 + broad*.95 + grit*.76 + .42*scuff,.37,1.32);
          float relief = smoothstep(.75,2.05,pos.y + .28*broad);
          float warm = smoothstep(.012,.036,diffuseColor.r-diffuseColor.b);
          float darkMetal = 1.-smoothstep(.0,.11,diffuseColor.g*4.-diffuseColor.r);
          vec3 cold = outgoingLight*vec3(.92,.858,.748) - vec3(.002,.006,.013);
          vec3 ochre = outgoingLight*vec3(.92,.94,.88);
          outgoingLight = max(mix(cold,ochre,warm),vec3(.003,.004,.007));
          float armour = (1.-.84*darkMetal)*smoothstep(.015,.16,diffuseColor.g);
          float sky = .5+.5*N.y;
          float fresnel = pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.8);
          float lobe = pow(max(.0,dot(N,normalize(vec3(.1,1.,-.35)))),4.);
          vec3 sheen = mix(vec3(.22,.31,.4),vec3(.4,.26,.12),warm);
          outgoingLight *= ash * mix(.82,1.1,relief);
          outgoingLight += vec3(.005,.009,.014)*(1.-relief)*(1.-warm);
          outgoingLight += darkMetal*warm*diffuseColor.rgb*.102;
          outgoingLight += sheen*(.18*lobe+.44*fresnel+.29*edge+.043*sky)*armour;
          outgoingLight += vec3(.032,.026,.015)*edge*(1.-darkMetal);
        }`;

// The tiles have separate quantization transforms. Project both scales of
// the stone grain in world space so the painted surface spans their seams.
export function finishRailings(rails: THREE.Group, atlas: THREE.Texture) {
  const materials = new Set<THREE.MeshStandardMaterial>();
  for (const tile of rails.children) {
    if (tile instanceof THREE.Mesh) materials.add(tile.material);
  }
  for (const material of materials) {
    material.customProgramCacheKey = () => 'orchard-steel';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.orchardGround = { value: atlas };
      shader.vertexShader =
        'varying vec3 vEnamel;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          vec4 enamelPosition = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            enamelPosition = instanceMatrix * enamelPosition;
          #endif
          vEnamel = (modelMatrix * enamelPosition).xyz;`,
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
          if (diffuseColor.r > diffuseColor.b) {
            outgoingLight = outgoingLight*(.86 + .24*band + .22*patina)
                          + diffuseColor.rgb*(.083+.21*band);
          } else {
            vec3 haze = mix(vec3(0.007,0.021,0.038),vec3(0.019,0.04,0.078),sky);
            outgoingLight = (outgoingLight*.77+haze*(.65+.55*band))*(1.+patina)
                          + vec3(.022,.035,.038)*smoothstep(.06,.32,patina);
          }
        }
        ${steelPatina}
        // Only the ember paint is full red. Keep the iron cage dark even
        // in direct sunlight, with no extra light per lantern.
        if (diffuseColor.r > .95 && diffuseColor.b < .09) {
          float heat = texture2D(orchardGround, vEnamel.yx*.37 + vEnamel.z*.21).b;
          outgoingLight = mix(vec3(.69,.029,.003),vec3(2.36,.391,.039),heat);
        }
        #include <opaque_fragment>`,
        );
    };
  }
}
