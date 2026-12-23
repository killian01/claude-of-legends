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

const SECOND_LIGHT = 3;

const BONE = 0xf3e6c6;
const SHROUD = 0x182b32;
const DARK_BONE = 0xb49870;
const HOLLOW = 0x0d131b;
const STONE = 0xb9ae8e;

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
  // The hooked arms flank the shroud. Leave the elbows and feet open.
  for (const s of [-1, 1]) {
    shape(
      DARK_BONE,
      PAINTED,
      [s * 0.073, 0.5],
      [s * 0.165, 0.52],
      [s * 0.226, 0],
      [s * 0.154, 0.044],
    );
    shape(BONE, PAINTED, [s * 0.19, 0.88], [s * 0.287, 0.9], [s * 0.435, 0.63], [s * 0.39, 0.56]);
    const hand = 0.32 - s * 0.076;
    shape(
      DARK_BONE,
      PAINTED,
      [s * 0.394, 0.65],
      [s * 0.453, 0.62],
      [s * 0.444, hand],
      [s * 0.384, hand],
    );
    shape(
      BONE,
      PAINTED,
      [s * 0.344, hand + 0.034],
      [s * 0.498, hand + 0.047],
      [s * 0.456, hand - 0.146],
      [s * 0.36, hand - 0.063],
    );
    shape(0, s < 0 ? LIT : SECOND_LIGHT, [s * 0.08, 0.84], [s * 0.27, 1.28], [s * 0.237, 0.94]);
  }
  shape(SHROUD, PAINTED, [0, 0.25], [-0.256, 0.835], [0, 0.961], [0.256, 0.835]);
  for (const y of [0.57, 0.7]) {
    shape(BONE, PAINTED, [-0.19, y + 0.027], [0.185, y], [0.19, y + 0.057], [-0.19, y + 0.086]);
  }
  shape(0, LIT, [-0.087, 0.81], [-0.043, 0.53], [0.037, 0.703]);
  shape(
    BONE,
    PAINTED,
    [-0.098, 0.81],
    [0.098, 0.81],
    [0.171, 1.023],
    [0.105, 1.15],
    [-0.105, 1.15],
    [-0.171, 1.023],
  );
  for (const s of [-1, 1]) {
    shape(HOLLOW, PAINTED, [s * 0.012, 0.975], [s * 0.097, 0.917], [s * 0.138, 1.021]);
    shape(0, LIT, [s * 0.048, 0.973], [s * 0.09, 0.95], [s * 0.101, 0.992]);
  }
  shape(HOLLOW, PAINTED, [-0.07, 0.893], [0.07, 0.893], [0, 0.848]);
  // The pointed stone rises diagonally from the right wrist.
  shape(
    STONE,
    MOURNERS,
    [0.379, 0.338],
    [0.554, 0.227],
    [0.842, 0.66],
    [0.82, 0.819],
    [0.663, 0.77],
  );
  shape(SHROUD, MOURNERS, [0.49, 0.384], [0.772, 0.555], [0.752, 0.738], [0.664, 0.689]);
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
        if ( position.z == 1.0 || position.z == 3.0 ) vColor.rgb = wCard.rgb;`,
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
