import * as THREE from 'three';
import type { CastSpec } from '../../sim/combat/casting';
import type { Vec2 } from '../../sim/types';
import type { GroundHeight } from '../terrain';
import { AUTHORED, BARROW_DRAWN_M } from './sabran_fx';
import { asSignal } from './shapes';

// Only the central disc launches an opponent. Keep both radii fixed
// throughout the charge. The bright arc at the rim is the clock.
const landing = /* glsl */ `
  vec2 p = (guideUV-.5)*span;
  float r = length(p);
  float outer = span.x*.5;
  float feather = max(.013, .72*fwidth(r));
  float rim = outer - r;
  float core = r - centerRadius;
  float a = atan(p.x,p.y);
  float part = abs(fract(a*1.27323954+.5)-.5);
  float tip = abs(r-(outer-.31))+.90*part;
  float tick = 1.-smoothstep(.102,.102+feather,tip);
  float band = min(abs(rim-.095),abs(core+.084));
  float outline = 1.-smoothstep(.096,.096+feather,band);
  float edge = 1.-smoothstep(.047,.047+feather,band);
  float inner = 1.-smoothstep(-feather,feather,core);
  float charge = step(fract(a/6.2831853+1.),progress);
  float arch = 1.-smoothstep(.032,.032+feather,abs(rim-.23));
  float crossMark = min(abs(p.x)*.42+abs(p.y),abs(p.y)*.42+abs(p.x));
  float star = 1.-smoothstep(.128,.128+feather,crossMark);
  float point = max(star,max(tick,arch*charge));
  vec3 c = mix(signalTint,shadowTint,outline);
  c=mix(c,mix(signalTint,hotTint,.24+.53*inner),edge);
  diffuseColor.rgb=mix(c,hotTint,point);
  diffuseColor.a = max(max(point,outline*.96),.17+inner*(.22+.16*progress))
                   *smoothstep(0.,feather,rim);
`;

// Both rails sit inside the spell width. Repeated chevrons give the
// direction even at the opposite end of the lane, with the caster offscreen.
const line = /* glsl */ `
  float side = abs(guideUV.x-.5)*span.x;
  float d = guideUV.y*span.y;
  float edge = span.x*.5-side;
  float f = max(.015,min(.09,fwidth(d)*.65));
  float head = mod(d+side*.78+.6,2.95)-1.10;
  float mark = max(abs(head)-.074,side-.46);
  float trim = abs(edge-.094)-.044;
  float ink = min(mark,trim);
  float dark = 1.-smoothstep(.052,.052+f,ink);
  float light = 1.-smoothstep(-f,f,ink);
  float filled = 1.-smoothstep(-.08,.08,d-progress*span.y);
  vec3 c = mix(signalTint,shadowTint,dark);
  diffuseColor.rgb=mix(c,mix(signalTint,hotTint,mark<trim?.94:.35),light);
  diffuseColor.a=max(.18+.21*filled,dark*.95)*smoothstep(0.,f,edge);
`;

const path = /* glsl */ `
  float x=abs(guideUV.x-.5)*span.x;
  float d=guideUV.y*span.y;
  float k=mod(d+.82*x,.94);
  float mark=max(abs(k-.61)-.074,x-.43);
  float f=max(.013,.65*fwidth(d));
  float edge=1.-smoothstep(.04,.04+f,mark);
  vec3 bright=mix(signalTint,hotTint,.28+.56*step(guideUV.y,progress));
  diffuseColor.rgb=mix(shadowTint,bright,1.-smoothstep(-f,f,mark));
  diffuseColor.a=edge*smoothstep(0.,.26,span.y-d);
`;

// The edge stays on the exact hit boundary throughout the cast. The
// expanding band shows time left, with a dark keyline on bright terrain.
const sweep = /* glsl */ `
  float radius = span.y * (sector > 0. ? 1. : .5);
  vec2 p = (guideUV - vec2(.5, sector > 0. ? 0. : .5))*span;
  float r = length(p);
  float limit = radius-r;
  if(sector > 0.) limit=min(limit, p.y*sin(sector)-abs(p.x)*cos(sector));
  float feather = clamp(fwidth(limit),.012,.09);
  float band = abs(r - progress*radius);
  float ink = min(abs(limit-.095),band);
  float border = 1.-smoothstep(.07,.07+feather,ink);
  float shine = 1.-smoothstep(.024,.024+feather,ink);
  float sweepFill = 1.-smoothstep(-feather,feather,r-progress*radius);
  vec3 base = mix(signalTint,shadowTint,border);
  diffuseColor.rgb = mix(base,hotTint,shine);
  diffuseColor.a = max(.13+.16*sweepFill,.98*border)*smoothstep(0.,feather,limit);
`;

const art = { landing, line, path, sweep };
type Shape = keyof typeof art;

function layer(
  shape: Shape,
  hostile: boolean,
  width: number,
  length: number,
  centerRadius = 0,
  sector = 0,
) {
  const area = shape === 'landing' || shape === 'sweep';
  const geo = new THREE.PlaneGeometry(
    width,
    length,
    area ? 12 : 2,
    area ? 12 : Math.max(1, Math.ceil(length)),
  );
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    forceSinglePass: true,
  });
  const progress = { value: 0 };
  const span = { value: new THREE.Vector2(width, length) };
  mat.customProgramCacheKey = () => `charge:${shape}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      progress,
      span,
      centerRadius: { value: centerRadius },
      sector: { value: sector },
      signalTint: { value: new THREE.Color(hostile ? 0xff5d32 : 0x36baff) },
      shadowTint: { value: new THREE.Color(hostile ? 0x631c21 : 0x0d335d) },
      hotTint: { value: new THREE.Color(hostile ? 0xffecb2 : 0xbfffff) },
    });
    shader.vertexShader =
      'varying vec2 guideUV;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n guideUV=uv;',
      );
    shader.fragmentShader = `varying vec2 guideUV;
      uniform vec3 signalTint,shadowTint,hotTint;
      uniform float progress,centerRadius,sector;
      uniform vec2 span;
      ${shader.fragmentShader}`.replace('#include <color_fragment>', art[shape]);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = shape;
  mesh.renderOrder = 5;
  // Point +v from the caster toward the aim. Measure ground height on
  // both sides of the strip, including steps between the lane and jungle.
  const uv = geo.getAttribute('uv');
  const xyz = geo.getAttribute('position');
  let lastX = NaN,
    lastZ = NaN,
    lastYaw = NaN;
  function place(origin: Vec2, base: number, yaw: number, distance: number, ground: GroundHeight) {
    mesh.visible = distance > 0.05;
    if (!mesh.visible) return;
    if (origin.x === lastX && origin.z === lastZ && yaw === lastYaw && distance === span.value.y)
      return;
    lastX = origin.x;
    lastZ = origin.z;
    lastYaw = yaw;
    span.value.y = distance;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    for (let i = 0; i < uv.count; i++) {
      const side = (uv.getX(i) - 0.5) * width;
      const along = (uv.getY(i) - (area && !sector ? 0.5 : 0)) * distance;
      const x = side * c + along * s;
      const z = along * c - side * s;
      xyz.setXYZ(i, x, ground(origin.x + x, origin.z + z) - base + 0.146, z);
    }
    xyz.needsUpdate = true;
    geo.computeBoundingSphere();
  }
  return { mesh, progress, place };
}

export function buildChargeGuide(
  tag: string,
  spec: CastSpec,
  hostile: boolean,
  ground: GroundHeight,
) {
  // A warning, read by its colour: no skin repaints it.
  const group = asSignal(new THREE.Group());
  // Sabran's Q splits the ground from the staff to the aim: a foe reads the
  // line, not a circle round the caster.
  if (tag === 'sabran_Q' && spec.kind === 'crack') {
    const strip = layer('line', hostile, spec.radius * 1.6, AUTHORED.crackLength);
    group.add(strip.mesh);
    return {
      group,
      update(from: Vec2, aim: Vec2, progress: number) {
        const dx = aim.x - from.x,
          dz = aim.z - from.z;
        strip.progress.value = progress;
        const length = Math.min(AUTHORED.crackLength, Math.hypot(dx, dz));
        strip.place(from, group.position.y, Math.atan2(dx, dz), length, ground);
      },
    };
  }
  // Sabran's R charges the ring it is about to split, at the width it is
  // drawn when the ground opens.
  if (
    spec.kind === 'burst' ||
    spec.kind === 'barrow' ||
    (spec.kind === 'cone' && spec.halfAngle <= Math.PI / 2)
  ) {
    const angle = spec.kind === 'cone' ? spec.halfAngle : 0;
    const radius =
      spec.kind === 'cone' ? spec.range : spec.kind === 'barrow' ? BARROW_DRAWN_M : spec.radius;
    const length = angle ? radius : 2 * radius;
    const width = 2 * radius * (angle ? Math.sin(angle) : 1);
    const area = layer('sweep', hostile, width, length, 0, angle);
    group.add(area.mesh);
    return {
      group,
      update(from: Vec2, aim: Vec2, progress: number) {
        area.progress.value = progress;
        const yaw = angle ? Math.atan2(aim.x - from.x, aim.z - from.z) : 0;
        area.place(from, group.position.y, yaw, length, ground);
      },
    };
  }
  if ((tag === 'vesk_R' || tag === 'maera_R') && spec.kind === 'skillshot') {
    const strip = layer('line', hostile, spec.radius * 2, spec.range);
    group.add(strip.mesh);
    return {
      group,
      update(from: Vec2, aim: Vec2, progress: number) {
        const yaw = Math.atan2(aim.x - from.x, aim.z - from.z);
        strip.progress.value = progress;
        strip.place(from, group.position.y, yaw, spec.range, ground);
      },
    };
  }
  if (tag === 'korrath_R' && spec.kind === 'dash' && spec.landRadius) {
    const effect = spec.onLand?.find(
      (e) => e.kind === 'conditional' && e.when.kind === 'withinCenter',
    );
    if (effect?.kind !== 'conditional' || effect.when.kind !== 'withinCenter') return;
    const radius = spec.landRadius;
    const disc = layer('landing', hostile, radius * 2, radius * 2, effect.when.radius);
    const leap = layer('path', hostile, 1.08, spec.range);
    group.add(disc.mesh, leap.mesh);
    return {
      group,
      update(from: Vec2, aim: Vec2, progress: number) {
        const dx = aim.x - from.x,
          dz = aim.z - from.z;
        disc.progress.value = leap.progress.value = progress;
        disc.mesh.position.set(dx, 0, dz);
        disc.place(aim, group.position.y, 0, radius * 2, ground);
        leap.place(from, group.position.y, Math.atan2(dx, dz), Math.hypot(dx, dz) - radius, ground);
      },
    };
  }
}
