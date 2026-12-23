// The flat cut-out of a Siltwight (docs/design/sabran.md, "A phone"): at the
// low quality rungs the dead nearest the view are drawn whole and the rest as
// this, a card of a few triangles in the same colours that always faces the
// camera. Every one of them is one instance of one mesh. Presentation only.

import * as THREE from 'three';

// How many of the dead stay whole on a low quality rung.
export const WHOLE_NEAREST = 24;
// One already whole counts as this much nearer, so two at the line between do
// not trade places every frame.
const KEPT = 0.85;

// What a corner of the card is, kept in the z of its position: the body as
// painted, the light of whose it is, a part only a Mourner shows.
const PAINTED = 0;
const LIT = 1;
const MOURNERS = 2;

const BONE = 0xb7a57c;
const SILT = 0x46382a;
const DARK_BONE = 0x6e5c42;
const HOLLOW = 0x17110c;
const STONE = 0x596068;

type Point = readonly [number, number];

// The silhouette, feet at the origin, meters.
export function flatGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const paint = new THREE.Color();
  const shape = (hex: number, flag: number, ...points: Point[]) => {
    paint.setHex(hex);
    for (let i = 1; i + 1 < points.length; i++) {
      for (const [x, y] of [points[0]!, points[i]!, points[i + 1]!]) {
        position.push(x, y, flag);
        color.push(paint.r, paint.g, paint.b);
      }
    }
  };
  for (const side of [-1, 1]) {
    // A leg, then an arm hanging to its claws.
    shape(
      DARK_BONE,
      PAINTED,
      [side * 0.06, 0.46],
      [side * 0.18, 0.46],
      [side * 0.3, 0],
      [side * 0.18, 0],
    );
    shape(
      DARK_BONE,
      PAINTED,
      [side * 0.2, 0.86],
      [side * 0.3, 0.8],
      [side * 0.48, 0.34],
      [side * 0.39, 0.32],
    );
    shape(BONE, PAINTED, [side * 0.37, 0.36], [side * 0.52, 0.36], [side * 0.47, 0.18]);
  }
  shape(SILT, PAINTED, [-0.17, 0.42], [0.17, 0.42], [0.27, 0.86], [-0.27, 0.86]);
  shape(BONE, PAINTED, [-0.17, 0.62], [0.17, 0.62], [0.19, 0.68], [-0.19, 0.68]);
  shape(BONE, PAINTED, [-0.2, 0.75], [0.2, 0.75], [0.22, 0.81], [-0.22, 0.81]);
  shape(
    BONE,
    PAINTED,
    [-0.11, 0.9],
    [0.11, 0.9],
    [0.18, 1.05],
    [0.09, 1.17],
    [-0.09, 1.17],
    [-0.18, 1.05],
  );
  for (const side of [-1, 1]) {
    shape(HOLLOW, PAINTED, [side * 0.02, 1.02], [side * 0.11, 1.0], [side * 0.08, 1.09]);
    shape(0, LIT, [side * 0.045, 1.03], [side * 0.09, 1.025], [side * 0.075, 1.065]);
  }
  // The shard standing out of the chest.
  shape(0, LIT, [0.04, 0.62], [0.13, 0.84], [0.2, 1.3], [0.02, 0.86]);
  // A Mourner's headstone, held as a club.
  shape(
    STONE,
    MOURNERS,
    [0.34, 0.02],
    [0.66, 0.02],
    [0.66, 0.46],
    [0.58, 0.57],
    [0.42, 0.57],
    [0.34, 0.46],
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

// The card faces the camera from its instance's feet, as wide and tall as
// the instance is scaled. Written with the model-view product the planet's
// bend knows how to carry (planet_bend.ts). Takes a `wCard` per instance:
// the colour of its light, and in w whether it is a Mourner.
export function flatMaterial(): THREE.Material {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec4 wCard;\nvoid main() {')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        if ( position.z > 0.5 && position.z < 1.5 ) vColor.rgb = wCard.rgb;`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 );
        vec2 wCorner = position.z > 1.5 && wCard.w < 0.5 ? vec2( 0.0 ) : position.xy;
        mvPosition.xy += wCorner * vec2( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ) );
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  material.customProgramCacheKey = () => 'siltwight-flat';
  return material;
}

export interface Placed {
  x: number;
  z: number;
  // Drawn whole last frame.
  whole?: boolean;
}

// Marks which of the dead are drawn whole: all of them without a `focus`,
// else the `count` nearest to it.
export function markWhole(
  dead: readonly Placed[],
  focus: { x: number; z: number } | null,
  count = WHOLE_NEAREST,
): void {
  if (!focus || dead.length <= count) {
    for (const w of dead) w.whole = true;
    return;
  }
  const near = dead.map((w) => {
    const dx = w.x - focus.x;
    const dz = w.z - focus.z;
    return { w, d: (dx * dx + dz * dz) * (w.whole ? KEPT : 1) };
  });
  near.sort((a, b) => a.d - b.d);
  for (let i = 0; i < near.length; i++) near[i]!.w.whole = i < count;
}
