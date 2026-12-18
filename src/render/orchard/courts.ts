import * as THREE from 'three';
import type { FountainSpot } from '../../sim/content/map';
import { ORCHARD_MARGIN } from '../../sim/content/orchard_courts';
import type { Vec2 } from '../../sim/types';
import { reachStrength } from '../tower_reach';

// Only the Blender water surfaces and jets use this material. Both meshes
// are centred on the basin by meshopt, with the ground still at world y=0.
function springMaterial(seconds: THREE.IUniform<number>) {
  const water = new THREE.MeshBasicMaterial({ vertexColors: true });
  water.customProgramCacheKey = () => 'orchard-spring';
  water.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = seconds;
    shader.vertexShader =
      'varying vec3 springPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n springPoint = mat3(modelMatrix) * position;',
      );
    shader.fragmentShader =
      'uniform float seconds;\nvarying vec3 springPoint;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec2 basin = springPoint.xz;
        float r = length(basin);
        if (vColor.b > .15) {
          // A jet travels radially at constant speed even as it falls.
          float glint = .5 + .5*cos(19.*r - 12.*seconds);
          outgoingLight = mix(vec3(.008,.127,.29),vec3(.26,.9,1.24),vColor.g)
                        + glint*glint*vec3(.19,.28,.32);
        } else {
          // Fold all eight jets onto the one at 22.5 degrees. A ripple
          // travels from each impact, with a quiet pool between them.
          vec2 q = abs(basin);
          q = vec2(max(q.x,q.y),min(q.x,q.y));
          float d = length(q - 2.35*vec2(.92388,.38268));
          float wave = .5 + .5*cos(22.*d - 6.*seconds);
          float froth = (1.-smoothstep(.06,.32,d)) + wave*wave*(1.-smoothstep(.12,.87,d))*.61;
          float swell = sin(12.*r - seconds*3. + .8*sin(5.*basin.x+seconds));
          float eddy = sin(4.*basin.y+seconds+swell);
          float light = .44 + .16*swell + .26*eddy;
          outgoingLight = mix(vec3(.005,.055,.17),vec3(.025,.43,.57),light);
          outgoingLight += vec3(.29,.64,.73)*froth;
          outgoingLight += vec3(.10,.24,.21)*smoothstep(1.12,1.94,swell+eddy);
          float lip = springPoint.y > 0. ? 1.20 : 2.74;
          outgoingLight *= .54 + .46*smoothstep(.0,.32,lip-r);
        }
        #include <opaque_fragment>`,
      );
  };
  return water;
}

// Measure from the same five seats as the simulation. The outer contour
// is a single line, including where two discs intersect on the steps.
export function crescentWarning(f: FountainSpot, team: number, at: Vec2 | null): number {
  if (!at || !f.crescent || f.team === team) return 0;
  let nearest = Infinity;
  for (const pad of f.pads ?? []) {
    const x = at.x - pad.x,
      z = at.z - pad.z;
    nearest = Math.min(nearest, x * x + z * z);
  }
  return reachStrength(Math.sqrt(nearest), f.crescent.radius);
}

// The steps and the court are batched in unshifted glTF coordinates. Ink
// the line into the stone itself so it never bridges a gap or floats.
function markReach(material: THREE.Material, pads: THREE.Vector2[], reach: THREE.Vector2) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|crescent`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.padSites = { value: pads };
    shader.uniforms.crescentReach = { value: reach };
    shader.vertexShader =
      'varying vec2 courtPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n courtPoint = vec2(position.x,-position.z);',
      );
    shader.fragmentShader =
      'uniform vec2 padSites[5], crescentReach;\nvarying vec2 courtPoint;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        if(crescentReach.y > 0.) {
          float nearest = 1.e6;
          for(int i=0; i<5; i++) {
            vec2 v = courtPoint - padSites[i];
            nearest = min(nearest,dot(v,v));
          }
          float d = sqrt(nearest) - crescentReach.x;
          float aa = max(.015,.55*fwidth(d));
          float line = 1.-smoothstep(.078-aa,.078+aa,abs(d));
          float glow = 1.-smoothstep(0.,.56,abs(d));
          float inside = 1.-smoothstep(-.95,.0,d);
          vec3 warning = mix(outgoingLight,vec3(.61,.031,.013),.17*inside+.7*glow);
          warning += vec3(1.7,.32,.052)*line;
          outgoingLight = mix(outgoingLight,warning,crescentReach.y);
        }
        #include <opaque_fragment>`,
      );
  };
}

export function dressCourts(scenery: THREE.Group, fountains: readonly FountainSpot[]) {
  const seconds = { value: 0 };
  const courts = fountains.map((f) => ({
    f,
    reach: new THREE.Vector2(f.crescent?.radius ?? 0, 0),
    pads: f.pads?.map((p) => new THREE.Vector2(p.x - ORCHARD_MARGIN, p.z - ORCHARD_MARGIN)) ?? [],
  }));
  let water: THREE.Material | undefined;
  scenery.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    if (part.name.startsWith('Spring_')) {
      water ??= springMaterial(seconds);
      part.material = water;
      return;
    }
    const name = part.material.name;
    const match =
      /Limestone Esplanade_([01])$|web_floor_(208|210|213|215) .* (?:Limestone longitudinal|gradins concentriques)/.exec(
        name,
      );
    if (!match) return;
    const team = match[1] !== undefined ? Number(match[1]) : Number(match[2]) < 213 ? 0 : 1;
    const court = courts.find((c) => c.f.team === team);
    if (court?.pads.length === 5) markReach(part.material, court.pads, court.reach);
  });
  return (team: number, at: Vec2 | null, time: number) => {
    seconds.value = time;
    for (const court of courts) court.reach.y = crescentWarning(court.f, team, at);
  };
}
