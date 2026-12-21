import * as THREE from 'three';
import type { SpawnSpot } from '../../sim/content/map';
import {
  COURT_RADIUS,
  courtOffset,
  FLARE,
  FLARE_RUN,
  GUARD_ADVANCE,
  GUARD_FLANK,
  nexusOffset,
} from '../../sim/content/orchard_courts';
import { teamLook } from '../../ui/team_look';

// These batches contain only the raised strips or dial marks. Lamp fittings,
// arch feet and bridge bearings in mixed batches are separated in metres below.
export function raisedTrim(name: string) {
  return (
    /web_floor_0[234] .*\| Gold$/.test(name) ||
    /web_floor_(14|16|18|64) .*\| (GoldLight|Gold|Bronze)$/.test(name) ||
    /web_floor_(47|58) .*\| Bronze$/.test(name)
  );
}

export function keepFittings(name: string, geometry: THREE.BufferGeometry) {
  const centre = /web_floor_47 .*\| Gold$/.test(name);
  if (!centre && !/web_floor_(0[5-8]|51) .*\| Gold$/.test(name)) return;
  const pos = geometry.getAttribute('position');
  const idx = geometry.getIndex()!;
  const keep = [];
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i),
      b = idx.getX(i + 1),
      c = idx.getX(i + 2);
    const top = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
    if (centre ? top > 1.8 : top < 1.3) keep.push(a, b, c);
  }
  geometry.setIndex(keep);
}

// Distances below are signed distances to the edge of a cut in metres.
// The inner fillet, patinated metal and outer groove share the stone's
// texture, normals, shadows and depth. Subpixel bands fade with distance.
const fill = /* glsl */ `
  float aa = max(.003, .50*length(fwidth(p)));
  float wear = clamp(.83 + broad*.56 + broken*.56,.36,1.);
  float bed = 1.-smoothstep(.021-aa,.021+aa,cut);
  float inset = 1.-smoothstep(-aa,aa,cut);
  float fillet = smoothstep(-.018-aa,-.018+aa,cut)*inset;
  vec3 stoneColor = diffuseColor.rgb;
  float grain = clamp(dot(stoneColor,vec3(.27,.57,.16))*relief,.30,1.20);
  vec3 brass = mix(vec3(.30,.152,.052),vec3(.78,.49,.172),shine);
  brass *= (.58+.49*grain)*(.89+.41*broken+.24*broad);
  float opacity = wear * (1.-.75*smoothstep(.04,.20,aa));
  diffuseColor.rgb *= 1.-.59*bed*opacity;
  diffuseColor.rgb = mix(diffuseColor.rgb,brass,opacity*inset);
  diffuseColor.rgb += fillet*opacity*vec3(.071,.047,.015);
`;

const road = /* glsl */ `
  float margin = (texture2D(orchardGround,(p+44.)/240.).a*255.-130.)*.01;
  float cut = min(abs(margin-.305)-.038,abs(margin-.468)-.012);
  float shine = .40;
  float relief = 2.45;
  diffuseColor.rgb *= mix(vec3(.73,.77,.81),vec3(1.),smoothstep(.27,.52,margin));
`;

// A leaf, a four-point star and a crescent cut into the same slab as the
// verge. The bends have no stable tangent, so leave a gap at the elbows.
function laneMark(id: number) {
  if (id < 2 || id > 4) return '';

  // Measure from the lane axis, never the atlas distance at a cross
  // joint. At a stair that distance runs across the entire road.
  const path =
    id === 2
      ? `float along = p.x < 19. ? p.y : p.x;
     float lateral = p.x < 19. ? p.x-9.3913 : p.y-137.87;
     float gate = max(step(p.y,113.),step(34.,p.x));`
      : id === 4
        ? `float along = p.y < 26. ? p.x : p.y;
     float lateral = p.y < 26. ? p.y-15.78 : p.x-140.22;
     float gate = max(step(p.x,115.),step(41.,p.y));`
        : `vec2 fromStar = p-vec2(75.39,77.35);
     float along = dot(fromStar,axis);
     float lateral = dot(fromStar,vec2(-axis.y,axis.x));
     float gate = step(18.,abs(along))*step(abs(along),62.);`;
  const emblem =
    id === 2
      ? `
    // Two arcs taper to the tips of the leaf.
    float symbol=abs(length(vec2(leaf.x*.66,abs(leaf.y)+.198))-.375)-.028;
    symbol=min(symbol,max(abs(leaf.y)-.02,abs(leaf.x)-.403));
    vec3 enamel=vec3(.025,.109,.115);`
      : id === 3
        ? `
    float symbol=min(abs(leaf.x)*.38+abs(leaf.y),abs(leaf.y)*.45+abs(leaf.x))-.139;
    vec3 enamel=vec3(.047,.063,.151);`
        : `
    float symbol=max(length(leaf)-.29,.251-length(leaf-vec2(.122,.091)));
    symbol=min(symbol,length(leaf-vec2(.16,.11))-.054);
    vec3 enamel=vec3(.164,.069,.061);`;
  return `
    ${path}
    vec2 leaf=vec2(${id === 3 ? 'mod(along,18.6)-9.3' : 'mod(along+1.,12.)-6.'},abs(lateral)-4.96);
    float shield=abs(leaf.x)*.54+abs(leaf.y);
    ${emblem}

    float ink=gate*(1.-smoothstep(.33,.426,shield));
    diffuseColor.rgb=mix(diffuseColor.rgb,enamel*shadow,ink*.86);
    cut=min(cut,mix(1.,min(abs(shield-.397)-.027,symbol),gate));`;
}

// The avenue runs from the three lane mouths past the Nexus to the stair
// landings. Set the dark stone bands and gold in the limestone surface.
const ward = /* glsl */ `
  float span = length(axis);
  vec2 dir = axis/span;
  vec2 rel = p - dial.xy;
  vec2 local = vec2(dot(rel,dir)+span*.5,dot(rel,vec2(dir.y,-dir.x)));
  float flank = abs(local.y);
  float nearEnd = min(local.x,span-local.x);
  float perimeter = nearEnd<0. ? ${COURT_RADIUS}-length(vec2(nearEnd,flank))
    : ${COURT_RADIUS}+${FLARE.toFixed(1)}*min(1.,nearEnd/${FLARE_RUN.toFixed(1)})-flank;
  vec2 around = local-vec2(dial.z,0.);
  float r = length(around);
  float entry = length(local);
  float spawnR = length(local-vec2(span,0.));
  float radius = r;
  vec2 slab = local/vec2(1.63,.98);
  if(r<12.5 || entry<10.5 || spawnR<11.5 || nearEnd<0.){
    vec2 polar = r<12.5?around:local-vec2(local.x>span*.5?span:0.,0.);
    radius=length(polar);
    float row=(radius-.5)*1.12;
    float count=max(12.,floor((.5+(floor(row)+.5)/1.12)*4.0));
    slab=vec2(atan(polar.y,polar.x+1e-6)*count/6.2831853,row);
  }
`;
const avenue = /* glsl */ `
  vec3 enamel = mix(vec3(.028,.086,.173),vec3(.195,.042,.058),courtSide);
  vec3 slate = vec3(.045,.081,.127);
  float verge=abs(perimeter-2.54);
  float roadEdge = abs(flank-5.31);
  float laneBand = max(roadEdge-.14,max(12.5-r,max(10.5-entry,local.x-dial.z)));
  float courtBand = min(abs(r-12.14)-.36,abs(entry-10.36)-.14);
  float trim=min(min(courtBand, laneBand),verge-.35);
  float edgeBand = 1.-smoothstep(-pixel,pixel,trim);
  float cut = min(abs(trim)-.042,abs(trim+.104)-.018);
  float walk = min(r-11.78,min(entry-10.22,min(spawnR-9.48,flank-5.17)));
  vec3 tones=mix(vec3(.71,.74,.77),vec3(1.04,1.04,1.03),1.-smoothstep(-pixel,pixel,walk));
  diffuseColor.rgb*=tones;
  vec3 stripe=mix(slate,enamel,.51+.37*cos(trim*13.));
  diffuseColor.rgb=mix(diffuseColor.rgb,stripe*variation*shadow,edgeBand*.88);
  // Repeat the entrance seal beside the Nexus. The silhouette identifies
  // the team even without colour. Both cuts use the actual slab normals.
  vec2 wing = vec2(local.x-span*.5,flank-16.94);
  bool sideSeal = length(wing) < 3.28;
  float scale = sideSeal ? .5 : 1.;
  vec2 seal = sideSeal ? wing/scale : local;
  float disk = length(seal);
  if(disk < 6.43) {
    float turn = atan(seal.y,seal.x+1.e-6);
    float point = abs(fract(turn*12./6.2831853+.5)-.5);
    float knot = abs(point*2.75 + abs(disk-4.98)-.51)-.044;
    float rim = min(abs(disk-5.81)-.044,abs(disk-6.02)-.026);
    float frame = min(min(rim,abs(disk-4.08)-.051),knot);
    float crest;
    if(dir.x<0.) {
      float crescent = max(disk-3.42,2.92-length(seal+vec2(1.43,0.)));
      vec2 star = abs(seal+vec2(1.15,0.));
      crest = min(crescent,min(star.x,star.y)+.245*max(star.x,star.y)-.373);
    } else {
      float ray = abs(fract(turn*8./6.2831853+.5)-.5);
      float corona = max(disk-3.78+ray*4.48,1.94-disk);
      crest = min(corona,max(disk-1.72,.87-dot(abs(seal),vec2(1.))));
    }
    float border = 1.-smoothstep(5.81-pixel/scale,5.81+pixel/scale,disk);
    vec3 inlay = mix(slate,enamel,.65)*variation*shadow;
    inlay *= 1.+.88*(1.-smoothstep(-pixel,pixel,crest*scale));
    diffuseColor.rgb=mix(diffuseColor.rgb,inlay,.89*border);
    cut = min(cut,scale*min(frame,min(abs(crest)-.092,abs(crest+.27)-.026)));
  }
  float rim = min(abs(r-8.2)-.049,abs(r-10.74)-.032);
  float spoke=abs(fract(atan(around.y,around.x+1.e-6)*16./6.2831853+.5)-.5);
  cut=min(cut,min(rim,abs(spoke*2.9+abs(r-9.45)-.61)-.047));
  // Terminate the circular inlay at each permanent plinth.
  float socket = length(vec2(around.x+${GUARD_ADVANCE.toFixed(2)},flank-${GUARD_FLANK.toFixed(2)}))-2.54;
  cut = min(max(cut,-socket),abs(socket)-.038);
  diffuseColor.rgb=mix(stripe*shadow*variation,diffuseColor.rgb,smoothstep(-pixel,pixel,socket));
  diffuseColor.rgb*=.74+.26*smoothstep(-.17,.32,socket);
  float well = abs(spawnR-4.32);
  cut=min(cut,min(abs(well-.25)-.041,abs(spawnR-3.68)-.041));
  diffuseColor.rgb=mix(diffuseColor.rgb,enamel*variation*shadow,.86*(1.-smoothstep(4.56-pixel,4.56+pixel,spawnR)));
  // A lighter stone path to each staircase, outside the garden borders.
  float gardenA=length(vec2(local.x-12.37,flank-16.9));
  float gardenB=length(vec2(local.x-span+12.65,flank-17.25));
  float gardenEdge=min(gardenA-3.56,gardenB-3.98);
  cut=min(cut,min(abs(gardenEdge-.52)-.048,abs(gardenEdge-.989)-.025));
  diffuseColor.rgb=mix(diffuseColor.rgb,slate*shadow,.48*(1.-smoothstep(.42,.56,gardenEdge)));
  float shine = .61+.24*edgeBand;
  float relief = 4.1;
`;

const ring = /* glsl */ `
  // Leave the broad walking surface clear. Twin lines meet in a tapered
  // leaf either side of each small compass point.
  float r = length(q);
  float turn = atan(q.y,q.x)*(12./6.2831853);
  float cycle = abs(fract(turn+.5)-.5);
  float bend = .5-.5*cos(cycle*6.2831853);
  float band = abs(r-.815);
  float thread = abs(band-(.018+.034*bend));
  float point = cycle*.44 + band;
  float cut = min(min(abs(r-.694)-.0027, abs(r-.939)-.0027),
                  min(abs(r-.575)-.0018, abs(r-.921)-.0012));
  cut = min(cut,min(thread-.00165,point-.021))*dial.z;
  float shine = .49+.30*(1.-smoothstep(.02,.05,point));
  float relief = 2.45;
  diffuseColor.rgb *= 1.-.14*(1.-smoothstep(.103,.116,band));
`;

// A small compass rose per champion, inlaid in the actual landing stones.
// Read the five simulated positions so a spawn and its seal stay together.
const spawn = /* glsl */ `
  vec2 nearest = p-seats[0].xy;
  for (int i=1;i<5;i++){
    vec2 v = p-seats[i].xy;
    if(dot(v,v)<dot(nearest,nearest)) nearest=v;
  }
  float r = length(nearest);
  vec2 f = abs(nearest);
  float ray = min(f.x,f.y) + .215*max(f.x,f.y);
  float rim = min(abs(r-1.17)-.044,abs(r-1.01)-.018);
  float cut = min(rim,min(abs(ray-.159)-.032,abs(r-.413)-.019));
  cut = min(cut,min(ray-.081, min(f.x,f.y)+abs(r-1.094)*.47-.108));
  float shine = .62+.27*(1.-smoothstep(.15,.55,r));
  float relief = 4.25;
  float insetMask = 1.-smoothstep(1.15-pixel,1.15+pixel,r);
  vec3 enamel = mix(vec3(.019,.084,.229),vec3(.243,.033,.052),seats[0].z);
  vec3 tint=enamel*(.73+.54*variation+.49*smoothstep(.73,1.18,r));
  diffuseColor.rgb=mix(diffuseColor.rgb,tint*shadow,.887*insetMask);
`;

const compass = /* glsl */ `
  float r = length(q);
  vec2 folded = abs(q);
  float major = max(folded.x,folded.y);
  float minor = min(folded.x,folded.y);
  float star = minor + .119*major - .112;
  float a = atan(q.y,q.x+1e-7)*(4./6.2831853);
  float offset = .5-abs(fract(a+.5)-.5);
  float diamond = offset*1.63+abs(r-.775);
  float cut = min(abs(r-.977)-.007,abs(r-.914)-.0027);
  cut = min(cut,min(abs(r-.73)-.0039, abs(r-.817)-.0047));
  cut = min(cut,min(abs(r-.544)-.0018, abs(r-.293)-.0015));
  cut = min(cut,abs(diamond-.044)-.005);
  float mark = abs(fract(a*9.+.5)-.5);
  float tick = abs(fract(a*3.+.5)-.5);
  cut = min(cut,min(mark*.16+abs(r-.945)-.012,tick*.42+abs(r-.945)-.026));
  cut = min(cut, star)*dial.z;
  float halfRay = step(0.,q.x*q.y);
  float shine = mix(.70,mix(.51,1.,abs(halfRay-step(folded.x,folded.y))),step(star,.001));
  float relief = 45.;
  diffuseColor.rgb *= 1.13;
`;

// In-plane coordinates use metres. Each row of the plaza is divided into
// a whole number of stones, including the last one across the polar seam.
const courses = /* glsl */ `
  float row = (radius-dial.z)*1.12;
  float stones = max(12.,floor((dial.z+(floor(row)+.5)/1.12)*4.0));
  vec2 slab = vec2(atan(rel.y,rel.x+1e-6)*stones/6.2831853,row);
`;
const linear = /* glsl */ `
  vec2 slab = vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)))/vec2(1.63,.98);
`;

const radial = /* glsl */ `
  vec2 rel = p - dial.xy;
  float radius = length(rel);
${courses}`;

// Fine strokes and pits sample the repeatable grain at the scale of a slab,
// independent of the object atlas resolution. All widths are in metres.
const stone = /* glsl */ `
  float stroke = texture2D(orchardGround,(p+vec2(broken,broad)*.14)/6.7).b-.50;
  float pore = texture2D(orchardGround,(p.yx-p*.39)/2.12).b-.50;
  vec2 noise = vec2(stroke,pore)*.024+vec2(broad,broken)*.019;
  slab += noise;
  slab.x += .5*mod(floor(slab.y),2.);
  vec2 id = floor(slab);
  vec2 face = fract(slab)-.5;
  float hue = fract(dot(id,vec2(.3247,.6129))+.46*fract(id.x*.37));
  float chip = smoothstep(.074,.36,stroke+.52*pore);
  float rounding = .044+.042*hue+.033*chip;
  vec2 edge = (abs(face)-.5)*vec2(1.55,.91)+rounding;
  float dist = rounding-length(max(edge,0.))-min(max(edge.x,edge.y),0.);
  float pixel = max(.002,.45*length(fwidth(p)));
  float seam = 1.-smoothstep(.012-pixel,.012+pixel,dist-.011*chip);
  float bevel = 1.-smoothstep(.045-pixel,.051+pixel,dist-.018*chip);
  float fade = 1.-smoothstep(.029,.118,pixel);
  float exposure = edge.x>edge.y ? -face.x : face.y;
  float ledge = (bevel-seam)*(.075+.63*exposure);
  float fogging = 1.-smoothstep(.00,.19,dist);
  float erosion = smoothstep(.19,.39,abs(pore)*.83+stroke*.71);
  float variation = .86 + .47*broad + .35*broken + .27*stroke + .30*pore
                  + .125*(hue-.5) - .16*erosion;
  vec3 limestone = mix(vec3(.304,.332,.331),vec3(.452,.425,.353),
                      clamp(.46+.49*broad+.37*(hue-.5),0.,1.));
  float shadow = mix(1.,terrain.r,.76);
  diffuseColor.rgb = mix(limestone*variation*shadow,diffuseColor.rgb,.08);
  diffuseColor.rgb *= 1.+fade*(ledge-.49*seam-.125*fogging);
  diffuseColor.rgb += vec3(.015,.026,.035)*seam*fade;
  reliefHeight = fade*(.008*(1.-bevel)+.002*(1.-seam)+.002*stroke+.001*pore);
`;
export const stoneRelief = /* glsl */ `
  vec3 dpdx = dFdx(-vViewPosition);
  vec3 dpdy = dFdy(-vViewPosition);
  vec3 across = cross(dpdy,normal);
  vec3 along = cross(normal,dpdx);
  float det = dot(dpdx,across);
  vec3 slope = across*dFdx(reliefHeight)+along*dFdy(reliefHeight);
  normal = normalize(max(abs(det),1.e-9)*normal-sign(det)*slope);
`;

// These uniforms are in the same pre-reflection space as the garden atlas.
export function engrave(
  geometry: THREE.BufferGeometry,
  name: string,
  spawns?: readonly SpawnSpot[],
  viewerTeam = 0,
) {
  if (/web_floor_0[2-8] .*\| Limestone longitudinal$/.test(name)) {
    const id = Number(name.match(/web_floor_(\d+)/)?.[1]);
    // Directions of the central causeway and the two branching bridges.
    const axis =
      id === 3
        ? new THREE.Vector2(0.739, 0.674)
        : id === 5 || id === 6
          ? new THREE.Vector2(0.776, -0.631)
          : new THREE.Vector2(1, 0);
    return {
      shape: 'road',
      lane: id <= 4 ? id : 0,
      axis: axis.normalize(),
      code: linear + stone + road + laneMark(id) + fill,
    };
  }
  const landing = /web_floor_(208|213) .*gradins concentriques/.test(name);
  if (landing) {
    const team = name.includes('floor_208 ') ? 0 : 1;
    const dial =
      team === 0
        ? new THREE.Vector3(13.69565, 21.13043, 13.04)
        : new THREE.Vector3(135.913, 132.522, 13.04);
    const delta = courtOffset(team);
    dial.x += delta.x;
    dial.y += delta.z;
    const seats = spawns
      ?.filter((s) => s.team === team)
      .map((s) => new THREE.Vector3(s.x, s.z, teamLook(team, viewerTeam)));
    if (seats?.length !== 5) return { shape: 'landing', dial, code: radial + stone };
    return { shape: 'spawn', dial, seats, code: radial + stone + spawn + fill };
  }
  const wardTeam = /Limestone Esplanade_([01])$/.exec(name);
  if (wardTeam) {
    const team = Number(wardTeam[1]);
    const d = courtOffset(team);
    const n = nexusOffset(team);
    const axis = new THREE.Vector2(d.x, d.z);
    geometry.computeBoundingBox();
    const centre = geometry.boundingBox!.getCenter(new THREE.Vector3());
    const dial = new THREE.Vector3(centre.x, -centre.z, Math.hypot(n.x, n.z));
    // Preserve each base's geometry and emblem. Only the enamel changes sides.
    return {
      shape: 'court',
      axis,
      dial,
      courtSide: teamLook(team, viewerTeam),
      code: ward + stone + avenue + fill,
    };
  }
  const terrace = /web_floor_25[25] .*Limestone concentrique$/.test(name);
  if (!terrace && !/web_floor_(14|16|47) .*\| (Limestone|Obsidian) concentrique$/.test(name))
    return;
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const centre = bounds.getCenter(new THREE.Vector3());
  const dial = new THREE.Vector3(centre.x, -centre.z, bounds.getSize(new THREE.Vector3()).x * 0.5);
  if (terrace) return { shape: 'terrace', dial, code: radial + stone };
  const dark = name.endsWith('Obsidian concentrique');
  return {
    shape: dark ? 'compass' : 'ring',
    dial,
    code: `vec2 q = (p-dial.xy)/dial.z;\n${dark ? compass : radial + stone + ring}${fill}`,
  };
}
