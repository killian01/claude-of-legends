import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { prepareFoliage } from '../foliage';
import cedarsUrl from './cedars.glb?url';
import atlasUrl from './ground.png?url';
import { engrave, stoneRelief } from './paving';
import plantsUrl from './understory.glb?url';

// ground.png is data. The red and green channels are registered to the
// navigation export. Blue repeats at two scales. Alpha stores road edge distance.
export async function loadGarden(): Promise<{
  atlas: THREE.Texture;
  plants: THREE.Group;
  cedars?: THREE.Group;
}> {
  const [atlas, plants, cedars] = await Promise.all([
    new THREE.TextureLoader().loadAsync(atlasUrl),
    new GLTFLoader().loadAsync(plantsUrl),
    new GLTFLoader().loadAsync(cedarsUrl).catch(() => null),
  ]);
  atlas.flipY = false;
  atlas.wrapS = atlas.wrapT = THREE.RepeatWrapping;
  return { atlas, plants: plants.scene, cedars: cedars?.scene };
}

const stone = /* glsl */ `
  float lip = smoothstep(0.48,1.0,terrain.g + broken * 0.13);
  vec3 side = mix(vec3(0.59,0.72,0.82), vec3(1.0), lip);
  diffuseColor.rgb *= side * (0.99 + broad * 0.31 + broken * 0.32) * terrain.r;
`;

const paint = {
  obsidian: '',
  moss: /* glsl */ `
    float track = smoothstep(0.35, 0.94, terrain.g + broken * 0.41);
    float open = smoothstep(0.76, 1.0, terrain.g + broad * 0.2);
    vec3 verge = mix(vec3(0.031,0.10,0.071), vec3(0.111,0.232,0.084), 0.5 + broad);
    vec3 dust = mix(vec3(0.245,0.252,0.119), vec3(0.351,0.303,0.217), open);
    float value = dot(diffuseColor.rgb,vec3(0.27,0.59,0.14));
    vec3 earth = mix(verge, dust, track);
    earth *= clamp(0.71 + 1.95 * value + broken * 0.76 + broad * 0.43, 0.48, 1.61);
    diffuseColor.rgb = earth * mix(vec3(0.20,0.35,0.47), vec3(1.0), smoothstep(0.28,1.0,terrain.r));
  `,
  pavement: stone,
  slate: /* glsl */ `
    float top = smoothstep(0.25, 2.4, vOrchard.y + broken * 0.54);
    float moss = smoothstep(0.7, 0.98, 0.5 + broad + broken * 0.6) * top;
    vec3 tint = mix(vec3(0.008,0.022,0.043),vec3(0.06,0.098,0.132),top);
    diffuseColor.rgb = diffuseColor.rgb * 1.32 + tint + moss * vec3(0.055,0.134,0.016);
  `,
  cedar: /* glsl */ `
    float tip = smoothstep(.5,4.7,vOrchard.y);
    float mottling = texture2D(orchardGround,(p+vOrchard.y*.45)/9.).b-.5;
    diffuseColor.rgb *= (.93+.32*tip+.51*broad+.31*mottling);
  `,
  leaves: /* glsl */ `
    float gleam = smoothstep(0.2,1.2,vOrchard.y + broken * 0.6);
    float chlorophyll = smoothstep(0.05,0.36,diffuseColor.g - diffuseColor.r * 0.4);
    vec3 sage = mix(vec3(0.55,0.65,0.92),vec3(1.1,1.04,0.99),gleam);
    diffuseColor.rgb *= mix(vec3(1.0),sage,chlorophyll);
    diffuseColor.rgb *= 0.83 + broken * 0.72 + broad * 0.52;
    diffuseColor.rgb += vec3(0.001,0.008,0.013);
  `,
  walls: /* glsl */ `
    // Light from the sky on the cut faces. Below the lip of an island
    // the facets fade towards the colour of the void.
    float air = smoothstep(-9.0,1.8,vOrchard.y + broad);
    float base = 1.0-smoothstep(0.0,0.9,vOrchard.y + broken*0.64);
    float moss = smoothstep(-0.15,0.19,broad + 0.62*broken) * base * air;
    vec3 slate = mix(vec3(0.01,0.025,0.062),vec3(0.025,0.061,0.116),air);
    diffuseColor.rgb = diffuseColor.rgb*(0.62+0.57*air) + slate*(0.7+broken);
    diffuseColor.rgb += moss*vec3(0.022,0.066,0.026);
  `,
  orchard: /* glsl */ `
    float sun = smoothstep(2.4,5.9,vOrchard.y + broken*1.6);
    diffuseColor.rgb *= 1.13 + 0.34*broad;
    diffuseColor.rgb += mix(vec3(0.001,0.023,0.048),vec3(0.12,0.28,0.21),sun*sun);
  `,
  fir: /* glsl */ `
    float light = smoothstep(0.3,4.6,vOrchard.y + broken * 1.7);
    diffuseColor.rgb *= 1.1 + 0.65 * light;
    diffuseColor.rgb += mix(vec3(0.002,0.024,0.035),vec3(0.06,0.144,0.061),light * light);
  `,
};

function groundPaint(
  material: THREE.MeshStandardMaterial,
  kind: keyof typeof paint,
  atlas: THREE.Texture,
  metal?: ReturnType<typeof engrave>,
) {
  const cutStone = metal && metal.shape !== 'compass';
  if (cutStone) material.bumpMap = null;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|garden:${kind}|${metal?.shape ?? ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    if (metal?.axis) shader.uniforms.axis = { value: metal.axis };
    if (metal?.dial) shader.uniforms.dial = { value: metal.dial };
    shader.uniforms.orchardGround = { value: atlas };
    shader.vertexShader =
      'varying vec3 vOrchard;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vOrchard = position;
      #ifdef USE_INSTANCING
        vOrchard = (instanceMatrix * vec4(position,1.0)).xyz;
      #endif`,
      );
    shader.fragmentShader =
      (metal?.axis ? 'uniform vec2 axis;\n' : '') +
      (metal?.dial ? 'uniform vec3 dial;\n' : '') +
      'varying vec3 vOrchard;\nuniform sampler2D orchardGround;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      #include <map_fragment>
      float reliefHeight=0.;
      {
        vec2 p = vec2(vOrchard.x,-vOrchard.z);
        vec2 terrain = texture2D(orchardGround,(p + 20.0) / 192.0).rg;
        float broad = texture2D(orchardGround,p / 61.0).b - 0.485;
        float broken = texture2D(orchardGround,p.yx / 20.0).b - 0.485;
        ${paint[kind]}
        { ${metal?.code ?? ''} }
      }`,
      );
    if (cutStone)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n{${stoneRelief}}`,
      );
  };
}

export function dressGarden(
  root: THREE.Group,
  garden: Awaited<ReturnType<typeof loadGarden>>,
  paving = true,
) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (!(m instanceof THREE.MeshStandardMaterial)) return;
    if (
      /FortressFace|mousse au pied|schiste bleu|facettes de schiste|Moss et schiste/.test(m.name)
    ) {
      groundPaint(m, 'walls', garden.atlas);
    }
    if (m.name.includes('pointes lunaires')) groundPaint(m, 'orchard', garden.atlas);
    if (m.name.includes('terre mousse')) groundPaint(m, 'moss', garden.atlas);
    const metal = paving ? engrave(part.geometry, m.name) : undefined;
    if (metal?.shape === 'compass') groundPaint(m, 'obsidian', garden.atlas, metal);
    if (/Limestone|Pierre grise|gradins concentriques/.test(m.name)) {
      groundPaint(m, 'pavement', garden.atlas, metal);
    }
    if (m.name.includes('schiste feuillete')) groundPaint(m, 'slate', garden.atlas);
    if (m.name.includes('nuances du bosquet')) groundPaint(m, 'fir', garden.atlas);
    if (/web_floor_25[25] .*Obsidian concentrique/.test(m.name)) inlay(part.geometry, m);
  });
  const dressed = new Set<THREE.Material>();
  garden.plants.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || dressed.has(part.material)) return;
    dressed.add(part.material);
    groundPaint(part.material, 'leaves', garden.atlas);
    part.material.side = THREE.DoubleSide;
    part.material.roughness = 1;
    part.material.metalness = 0;
    part.material.color.setRGB(1.05, 1.12, 1.26);
  });
  if (garden.cedars) {
    garden.cedars.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      prepareFoliage(part.geometry, 'Cedar');
      part.receiveShadow = true;
      const m = part.material;
      if (dressed.has(m)) return;
      dressed.add(m);
      m.roughness = 1;
      m.metalness = 0;
      groundPaint(m, 'cedar', garden.atlas);
    });
    garden.plants.add(garden.cedars);
  }
  root.add(garden.plants);
}

// A worn astrolabe engraved in each objective's dark disc. Work in the
// plane of the disc itself, keeping the clear space around the existing star.
function inlay(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const center = bounds.getCenter(new THREE.Vector3());
  const radius = bounds.getSize(new THREE.Vector3()).x * 0.5;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|astrolabe`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.disc = { value: new THREE.Vector3(center.x, center.z, radius) };
    shader.vertexShader =
      'uniform vec3 disc; varying vec2 vDisc;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vDisc = (position.xz-disc.xy)/disc.z;',
      );
    shader.fragmentShader =
      'varying vec2 vDisc;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      {
        float r = length(vDisc);
        float aa = max(fwidth(r),0.002);
        float a = atan(vDisc.y,vDisc.x) * (12.0/6.2831853);
        float delta = abs(fract(a + 0.5) - 0.5);
        float ring = min(abs(r-0.44),min(abs(r-0.80),abs(r-0.9)));
        float diamond = abs(delta*0.52 + abs(r-0.65) - 0.12);
        float dash = max(abs(fract(4.0*a + 0.5)-0.5)*0.1,abs(r-0.85)-0.018);
        float brass = 1.0 - smoothstep(0.0,aa*1.35,min(min(ring,diamond),dash));
        outgoingLight += vec3(0.258,0.145,0.039)*brass + vec3(0.003,0.018,0.041)*(1.0-r);
      }
      #include <opaque_fragment>`,
      );
  };
}
