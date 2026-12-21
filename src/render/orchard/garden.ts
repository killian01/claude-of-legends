import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SpawnSpot } from '../../sim/content/map';
import type { RingClock } from '../../sim/rings';
import { aspectColor } from '../aspect_colors';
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
    vec2 face = p + vec2(.37,-.81)*vOrchard.y;
    float grain = texture2D(orchardGround,face/3.2).b - .485;
    float moss = smoothstep(.49, .85, .42 + broad + broken*.61 + grain*.93) * top;
    vec3 tint = mix(vec3(.006,.018,.033),vec3(.044,.075,.103),top);
    float bedding = vOrchard.y*3.1 + dot(p,vec2(.23,-.33)) + broad*1.14 + broken*.22;
    float seam = abs(fract(bedding)-.5);
    float vein = (1.-smoothstep(.008,.051,seam))*(1.-smoothstep(.16,.54,fwidth(bedding)));
    float lichen = smoothstep(.32,.91,moss+.47*broken+.37*grain);
    diffuseColor.rgb = diffuseColor.rgb * (1.21 + .23*broken + .29*grain) + tint;
    diffuseColor.rgb += vein * (.056+.052*broad)*vec3(.57,.84,1.);
    vec3 patina = mix(vec3(.034,.094,.069),vec3(.126,.207,.061),clamp(.65+grain+broken,0.,1.));
    diffuseColor.rgb = mix(diffuseColor.rgb,patina,.79*lichen);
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
  marker: /* glsl */ `
    float grain = texture2D(orchardGround,p / 3.1).b - .49;
    diffuseColor.rgb *= (.98 + broken*.35 + grain*.57) * mix(.65,1.,terrain.r);
  `,
  bank: /* glsl */ `
    float depth = smoothstep(-7.3,-.24,vOrchard.y);
    float fissure = texture2D(orchardGround,(p.yx + vOrchard.y*.64)/5.7).b - .48;
    diffuseColor.rgb *= (.59 + depth*.52 + fissure*.38 + broad*.24);
    diffuseColor.rgb += vec3(.005,.019,.052)*(1.-depth);
  `,
  abutments: /* glsl */ `
    // Keep the course joints from the terrace texture under the iron rim.
    float bedding = dot(diffuseColor.rgb,vec3(.21,.57,.22));
    diffuseColor.rgb = vec3(.005,.009,.014) + vec3(.48,.625,.78)
                     * bedding * (.91+.53*broad+.37*broken);
  `,
  walls: /* glsl */ `
    // Light from the sky on the cut faces. Below the lip of an island
    // the facets fade towards the colour of the void.
    float air = smoothstep(-9.0,1.8,vOrchard.y + broad);
    float lip = smoothstep(-1.6,.03,vOrchard.y+.44*broken+.15*broad);
    float strata = sin(vOrchard.y*4.8 + broad*4. + dot(p,vec2(.4,-.54)));
    diffuseColor.rgb *= .93+.095*strata+.23*lip;
    diffuseColor.rgb += vec3(.006,.035,.057) * (1.-lip)*(.81+.55*broken);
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
  material.customProgramCacheKey = () =>
    `${key}|garden:${kind}|${metal?.shape ?? ''}|${metal?.lane ?? ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    if (metal?.axis) shader.uniforms.axis = { value: metal.axis };
    if (metal?.courtSide !== undefined) shader.uniforms.courtSide = { value: metal.courtSide };
    if (metal?.seats) shader.uniforms.seats = { value: metal.seats };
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
      (metal?.courtSide !== undefined ? 'uniform float courtSide;\n' : '') +
      (metal?.seats ? 'uniform vec3 seats[5];\n' : '') +
      (metal?.dial ? 'uniform vec3 dial;\n' : '') +
      'varying vec3 vOrchard;\nuniform sampler2D orchardGround;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      #include <map_fragment>
      float reliefHeight=0.;
      {
        vec2 p = vec2(vOrchard.x,-vOrchard.z);
        vec2 terrain = texture2D(orchardGround,(p + 44.0) / 240.0).rg;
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
  spawns?: readonly SpawnSpot[],
  viewerTeam = 0,
) {
  const discs = new Map<string, THREE.Vector4>();
  const dressed = new Set<THREE.Material>();
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (!(m instanceof THREE.MeshStandardMaterial)) return;
    if (m.name === 'Hanging shale' || m.name === 'Camp seals') {
      if (!dressed.has(m))
        groundPaint(m, m.name === 'Camp seals' ? 'marker' : 'bank', garden.atlas);
      dressed.add(m);
      return;
    }
    if (/web_floor_(208|210|212|213|215|217|25[2-9]) .*\| Fortress(Face)?$/.test(m.name)) {
      groundPaint(m, 'abutments', garden.atlas);
    } else if (/web_floor_(210|215|253|256) .*\| Gold$/.test(m.name)) {
      // Copper nosings on the stair risers. Keep the limestone seats and
      // their team insignia on the separate pavement material.
      m.color.multiply(new THREE.Color(0.39, 0.285, 0.245));
      m.metalness = 0.36;
    } else if (
      /FortressFace|mousse au pied|schiste bleu|facettes de schiste|Moss et schiste/.test(m.name)
    ) {
      groundPaint(m, 'walls', garden.atlas);
    }
    if (m.name.includes('pointes lunaires')) groundPaint(m, 'orchard', garden.atlas);
    if (m.name.includes('terre mousse')) groundPaint(m, 'moss', garden.atlas);
    const metal = paving ? engrave(part.geometry, m.name, spawns, viewerTeam) : undefined;
    if (metal?.shape === 'compass') groundPaint(m, 'obsidian', garden.atlas, metal);
    if (/Limestone|Pierre grise|gradins concentriques/.test(m.name)) {
      groundPaint(m, 'pavement', garden.atlas, metal);
    }
    if (m.name.includes('schiste feuillete')) groundPaint(m, 'slate', garden.atlas);
    if (m.name.includes('nuances du bosquet')) groundPaint(m, 'fir', garden.atlas);
    if (/web_floor_25[25] .*Obsidian concentrique/.test(m.name)) {
      const ring = m.name.includes('floor_252 ') ? 'top' : 'bot';
      const light = new THREE.Vector4(0, 0, 0, 0);
      discs.set(ring, light);
      inlay(part.geometry, m, light, ring === 'top');
    }
  });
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
    // The Blender export shares one default material. Separate the slate
    // before the canopy tint attaches its shader to the tree material.
    let ledge: THREE.MeshStandardMaterial | undefined;
    garden.cedars.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      part.receiveShadow = true;
      if (part.name.startsWith('ledge_')) {
        if (!ledge) {
          ledge = new THREE.MeshStandardMaterial({ vertexColors: true });
          groundPaint(ledge, 'slate', garden.atlas);
        }
        part.material = ledge;
        return;
      }
      prepareFoliage(part.geometry, 'Cedar');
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
  // Only an occupied, visible arena may illuminate. The next aspect is
  // present in the clock before the creature appears.
  const tint = new THREE.Color();
  return (clocks: readonly RingClock[], visible: (id: number) => boolean, time: number) => {
    for (const light of discs.values()) light.set(0, 0, 0, 0);
    for (const clock of clocks) {
      const light = discs.get(clock.ring);
      if (!light || clock.unitId === null || !visible(clock.unitId)) continue;
      tint.setHex(aspectColor(clock.aspect, clock.ascendant).hex);
      const pulse = 0.78 + 0.15 * Math.cos(time * 2.7);
      light.set(tint.r * pulse, tint.g * pulse, tint.b * pulse, clock.ascendant ? 1 : 0);
    }
  };
}

// A worn astrolabe engraved in each objective's dark disc. Work in the
// plane of the disc itself, keeping the clear space around the existing star.
function inlay(
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
  light: THREE.Vector4,
  north: boolean,
) {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const center = bounds.getCenter(new THREE.Vector3());
  const radius = bounds.getSize(new THREE.Vector3()).x * 0.5;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|astrolabe:${north}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.arenaLight = { value: light };
    shader.uniforms.disc = { value: new THREE.Vector3(center.x, center.z, radius) };
    shader.vertexShader =
      'uniform vec3 disc; varying vec2 vDisc;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vDisc = (position.xz-disc.xy)/disc.z;',
      );
    shader.fragmentShader =
      'uniform vec4 arenaLight; varying vec2 vDisc;\n' +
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
        float radialDistance = abs(r-.651);
        float mark = ${north ? 'abs(delta*.59+radialDistance-.076)' : 'abs(length(vec2(delta*.52,radialDistance+.035))-.102)'};
        float rim = 1.-smoothstep(.006,.006+aa*1.3,mark);
        float crown = 1.-smoothstep(.005,.007+aa,abs(diamond-.081));
        float facet = 1.-smoothstep(.055,.122,delta*.52+radialDistance);
        vec3 glow = arenaLight.rgb*(facet*.42+rim*.56+arenaLight.w*crown);
        outgoingLight += vec3(.31,.17,.047)*rim+.48*glow;
        outgoingLight += vec3(0.258,0.145,0.039)*brass + vec3(0.003,0.018,0.041)*(1.0-r);
      }
      #include <opaque_fragment>`,
      );
  };
}
