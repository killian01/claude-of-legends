import * as THREE from 'three';

// Shared sphere coordinates come from duskMaterial. They stay stationary
// during the rotation of the chart, right through the six face boundaries.
const noise = /* glsl */ `
  float seedGrain(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.103,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y) * a.z);
  }
  float seedWash(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(seedGrain(i),seedGrain(i+vec2(1,0)),f.x),
               mix(seedGrain(i+vec2(0,1)),seedGrain(i+1.),f.x),f.y)-.5;
  }
`;

const stone = /* glsl */ `
  // Sample adjacent height slices so the mottling stays round even at
  // a tangent to one of the sphere's axes.
  float seedGround(vec3 p) {
    vec2 shift=vec2(61.,37.);
    vec2 q=p.xy+floor(p.z)*shift;
    float t=fract(p.z);
    return mix(seedWash(q),seedWash(q+shift),t*t*(3.-2.*t));
  }
  vec3 seedStone(vec2 tile, float grain, float pixel) {
    tile.x += .5*mod(floor(tile.y),2.);
    float tint = seedGrain(floor(tile));
    vec2 face = fract(tile)-.5;
    float corner = .042+.044*tint;
    vec2 edge = (abs(face)-.5)*vec2(1.46,.92)+corner;
    float lip = corner-length(max(edge,0.))-min(max(edge.x,edge.y),0.);
    float joint = 1.-smoothstep(.017-pixel,.017+pixel,lip);
    float bevel = 1.-smoothstep(.052-pixel,.052+pixel,lip);
    float shine = edge.x>edge.y ? -face.x : face.y;
    float detail = (.12+.58*shine)*(bevel-joint)-.53*joint-.10*bevel;
    vec3 ivory = mix(vec3(.344,.324,.255),vec3(.513,.447,.331),tint);
    return ivory*(1.+.30*grain + detail*(1.-smoothstep(.034,.126,pixel)));
  }
`;

const paving = /* glsl */ `
  vec3 P=normalize(vColSphere)*colRadius;
  float pixel=max(.002,.42*length(fwidth(P)));
  float brush=seedGround(P*.77);
  float fine=seedGround(P*3.86);
  float wash=seedGround(P*.236);
  float grain=brush+.65*fine+.7*wash;
  float road=smoothstep(.22,.72,vColor.r+.099*brush);
  float coast=2.*vColor.g-1.;
  float beach=smoothstep(.12,.87,coast+.17*brush);
  float trail=smoothstep(.06,.68,-coast+.29*brush+.12*fine);
  if(P.y< -77.) road=max(road,1.-smoothstep(8.95,9.34,length(P.xz)+.11*brush));
  if(P.x< -77.) trail=max(trail,1.-smoothstep(5.,9.,length(P.zy)+.43*brush));
  float shade=vColor.b;
  vec3 grass = diffuseColor.rgb*vec3(1.02,1.0,.95);
  float green=smoothstep(.012,.14,grass.g-grass.r);
  vec3 meadow=mix(vec3(.061,.155,.052),vec3(.188,.331,.056),.50+.78*wash+.47*brush);
  grass=mix(grass,meadow,green*.58);
  grass*=1.+.49*grain;
  vec3 earth=vec3(.346,.269,.153)*(1.+grain*.33);
  float chips=smoothstep(.26,.41,fine+.17*brush);
  grass=mix(grass,earth*(1.+.32*chips),trail*.86);
  grass=mix(grass,vec3(.45,.329,.173)*(1.+grain*.46),beach*.72);
  diffuseColor.rgb=grass;
  if (road>.002) {
    vec3 n=abs(P);
    vec2 chart = n.z>=max(n.x,n.y) ? P.xy : n.x>n.y? P.zy : P.xz;
    float dom=max(n.x,max(n.y,n.z));
    vec2 tile=atan(chart,vec2(dom))*colRadius/vec2(1.56,.95);
    // Each heart uses its own tangent plane. The eight corner crossroads
    // are mirror copies, with the same radius and local frame.
    vec2 circle=chart;
    float size=0.;
    float arena=0.;
    vec3 corner=n-vec3(colRadius*.57735027);
    if(length(corner)<9.15) {
      size=8.97;
      circle=vec2(dot(corner,vec3(.707107,-.707107,0.)),dot(corner,vec3(.408248,.408248,-.816497)));
    } else if(P.z>76.)size=8.5;
    else if(P.y< -77.)size=9.1;
    else if(P.x>77.||P.z< -77.) {size=10.2;arena=9.;}
    else if(P.y>73.) {
      vec3 offset=P-vec3(17.389153,77.754336,-7.202823);
      if(length(offset)<11.2) {
        size=11.2;
        arena=10.;
        circle=vec2(dot(offset,vec3(.975591,-.218229,0.)),dot(offset,vec3(.019647,.087832,.995938)));
      } else size=15.;
    }
    float r=length(circle);
    float inset=20.;
    float star=0.;
    // Continuous ring roads around the lake and the northern gardens.
    float belt=P.z>69.?28.37:P.y>66.?36.59:0.;
    if (belt>0. && abs(r-belt)<2.13) {
      float a=atan(circle.y,circle.x+.00001)/6.2831853;
      float ring=(r-belt)*1.02;
      tile=vec2(a*floor(4.24*(belt+floor(ring)+.5)),ring);
      inset=abs(abs(r-belt)-1.69)-.038;
    } else if(r<size) {
      float a=atan(circle.y,circle.x+.00001)/6.2831853;
      float ring=(r-size)*1.12;
      float count=max(8.,floor(4.2*(size+(floor(ring)+.5)/1.12)));
      tile=vec2(a*count,ring);
      float rim=arena>0.?arena:size-.94;
      inset=min(abs(r-rim)-.073,abs(r-rim+.27)-.023);
      float rays=abs(fract(a*12.+.5)-.5);
      inset=min(inset,abs(r-rim+.135)+rays*1.52-.269);
      if(arena>0.)inset=min(inset,abs(r-.55*arena)-.05);
      else {
        inset=min(inset,min(abs(r-size*.50)-.05,abs(r-size*.45)-.035));
        vec2 arm=abs(circle);
        float mark=min(arm.x,arm.y)+.169*max(arm.x,arm.y)-.071*size;
        inset=min(inset,mark);
        star=1.-smoothstep(.425*size-pixel,.425*size+pixel,r);
      }
    }
    tile+=vec2(brush,fine)*.016;
    vec3 face=seedStone(tile,grain,pixel);
    float border=1.-smoothstep(.054,.32,abs(vColor.r-.53));
    face*=1.-.19*border;
    if(P.z< -56. || (P.y< -77. && r<size))
      face=mix(face,face*vec3(.249,.419,.724),.85);
    face=mix(face,vec3(.044,.075,.106)*(1.+.22*grain),star*.91);
    float metal=1.-smoothstep(-pixel,pixel,inset);
    face=mix(face,vec3(.576,.311,.081)*(1.+grain*.3),metal*.89);
    diffuseColor.rgb=mix(grass,face,road);
  }
  diffuseColor.rgb*=1.-shade*vec3(.68,.56,.42);
`;

const lake = /* glsl */ `
  vec2 P=vColSphere.xy;
  float slow=colTime*.19;
  float a=seedWash(P*.46+vec2(slow,.0));
  float b=seedWash(P.yx*vec2(1.5,.9)+vec2(.08,-.41)*colTime+a*.42);
  float c=seedWash(P*vec2(1.1,3.8)+a+slow);
  float column=(vColor.r-.25)/.75;
  float depth=clamp(column+.035*a+.023*b,0.,1.);
  vec3 deep=vec3(.007,.100,.162);
  vec3 reef=vec3(.011,.365,.325);
  vec3 shoal=vec3(.162,.62,.458);
  vec3 water=mix(shoal,reef,smoothstep(.0,.32,depth));
  water=mix(water,deep,smoothstep(.25,1.,depth));
  float ripple=smoothstep(.19,.42,c+b*.43)*smoothstep(.044,.27,a+.16);
  ripple*=1.-smoothstep(.085,.62,length(fwidth(P)));
  float crest=1.-smoothstep(.012,.052,abs(depth-.076+a*.06));
  float edge=smoothstep(.04,.31,.22-b)*crest;
  float approach=column+.031*a+.027*b;
  float lace=1.-smoothstep(.012,.065,abs(approach-.121+.022*sin(colTime*1.63+5.*b)));
  edge+=lace*smoothstep(-.25,.25,c+a*.6)*.86;
  water=mix(water,vec3(.31,.62,.443)*(.97+.23*c),.57*(1.-smoothstep(.025,.165,approach)));
  diffuseColor.rgb=water*(.87+.34*a+.21*b)+vec3(.15,.43,.365)*(edge+.32*ripple);
  diffuseColor.a=(.56+.41*smoothstep(.02,.56,depth))*smoothstep(-.024,.114,column+.012*b+.019*a);
`;

const bridge = /* glsl */ `
  vec2 p=vColSphere.xy;
  if (vColSphere.y>55.) p=vColSphere.xz; // chapels
  else if (abs(p.x)>17.) p=vec2(p.x-p.y,p.x+p.y)*.707107;
  float pixel=max(.002,.43*length(fwidth(vColSphere)));
  diffuseColor.rgb=seedStone(p/vec2(1.22,.84),seedWash(p*1.62),pixel);
`;

// A light wash across the upper faces breaks up repeated copies of a
// single crown or block. Object-space UVs would repeat at every instance.
const leaves = new Set([
  'Cypress',
  'CypressLight',
  'Olive',
  'Hedge',
  'BushTop',
  'BushLeaf',
  'Undergrowth',
  'Moss',
]);
const masonry = new Set([
  'Limestone',
  'LimestoneDark',
  'Slate',
  'SlateDark',
  'RoofEdge',
  'Rock',
  'RockLight',
]);
const patina = /* glsl */ `
  vec2 seed=vColSphere.xy+vColSphere.z*vec2(.553,-.835);
  float shade=seedWash(seed*.86)+.57*seedWash(seed*4.74);
  diffuseColor.rgb*=1.+.21*shade;
`;
const growth = /* glsl */ `
  float bud=smoothstep(.1,.51,shade+.32*seedWash(seed*.35));
  diffuseColor.rgb*=vec3(1.+.53*shade,1.+.42*shade,1.-.12*shade);
  diffuseColor.rgb+=bud*vec3(.054,.058,.002);
`;

// Hideable foliage has pale tips above a deep blue-green skirt. Leave
// the terrain, decorative hedges and their vision rules untouched.
const cover = /* glsl */ `
  float flecks=smoothstep(.08,.27,shade+.38*seedWash(seed*2.48));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.19,.107)*(.91+.42*shade),.72);
`;
const tips = /* glsl */ `
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.671,.12)+flecks*vec3(.32,.23,.08),.86);
`;
const finish: Record<string, string> = {
  Gold: 'outgoingLight += vec3(.23,.105,.018);',
  GoldLight: 'outgoingLight += vec3(.41,.21,.046);',
  Enamel: 'outgoingLight += vec3(.004,.24,.207);',
  Slate: 'outgoingLight += vec3(.013,.029,.063);',
  RoofEdge: 'outgoingLight += vec3(.021,.055,.095);',
  Water: 'outgoingLight=mix(diffuseColor.rgb, outgoingLight, .66);',
};

// The masks are data. Consume them in place of standard vertex tinting
// before lighting, so moving shadows, Dusk, fog and cutaways still apply.
export function finishPlanet(model: THREE.Group): void {
  const seen = new Set<THREE.Material>();
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (!(m instanceof THREE.MeshStandardMaterial) || seen.has(m)) return;
    seen.add(m);
    const mask = part.geometry.hasAttribute('color');
    const land = mask && m.name.startsWith('PlanetGround_');
    const water = mask && m.name === 'Water';
    const deck = m.name === 'Flagstone';
    const crown = leaves.has(m.name);
    const brush = m.name === 'BushLeaf' ? cover : m.name === 'BushTop' ? cover + tips : '';
    const textured = crown || masonry.has(m.name);
    const extra = Object.hasOwn(finish, m.name) ? finish[m.name] : undefined;
    if (!land && !water && !deck && !extra && !textured) return;
    if (land) m.bumpMap = null;
    if (water) m.roughness = 0.71;
    const base = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key}|isle:${land ? 'land' : m.name}`;
    m.onBeforeCompile = (shader, renderer) => {
      base.call(m, shader, renderer);
      if (land || water || deck) {
        shader.fragmentShader =
          noise +
          (water ? '' : stone) +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `{${land ? paving : water ? lake : bridge}}`,
          );
      }
      if (textured)
        shader.fragmentShader =
          noise +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>\n{${patina}${crown ? growth : ''}${brush}}`,
          );
      if (extra)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `${extra}\n#include <opaque_fragment>`,
        );
    };
  });
}
