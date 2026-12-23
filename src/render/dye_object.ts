// An earned skin's paint laid on three.js objects: an effect's materials,
// vertex colours, textures and shader uniforms (dyeEffect), and a champion's
// body (dyeBodyMesh). Nothing shared is changed in place: a texture and a
// shared geometry get a painted copy, kept per paint. No shader program is
// added, since a copy differs only in its values.
//
// A mesh marked `userData.signal` is left alone with all it holds: danger
// rings and team colours are read by colour and never repainted.

import * as THREE from 'three';
import type { Paint, Rgb } from './dye';

type Kind = 'spell' | 'body';

const painted = new WeakMap<THREE.Material, Paint>();
const textures = new WeakMap<THREE.Texture, Map<string, THREE.Texture>>();
const geometries = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();

// The paint a material was given: what writes its colour every frame runs
// the new value through it (`redye`).
export function redye(material: THREE.Material, color: THREE.Color): void {
  painted.get(material)?.color(color);
}

const paintColor = (paint: Paint, kind: Kind, c: THREE.Color): THREE.Color =>
  kind === 'spell' ? paint.color(c) : paint.bodyColor(c);

const paintRgb = (paint: Paint, kind: Kind, r: number, g: number, b: number): Rgb =>
  kind === 'spell' ? paint.srgb(r, g, b) : paint.body(r, g, b);

// Texture pixels through a table of the colours met, five bits a channel.
function paintPixels(data: Uint8ClampedArray, paint: Paint, kind: Kind): void {
  const table = new Int32Array(32768).fill(-1);
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i]! >> 3) << 10) | ((data[i + 1]! >> 3) << 5) | (data[i + 2]! >> 3);
    let out = table[key]!;
    if (out < 0) {
      const mid = (v: number): number => ((v >> 3) * 8 + 4) / 255;
      const [r, g, b] = paintRgb(paint, kind, mid(data[i]!), mid(data[i + 1]!), mid(data[i + 2]!));
      out = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
      table[key] = out;
    }
    data[i] = out >> 16;
    data[i + 1] = (out >> 8) & 255;
    data[i + 2] = out & 255;
  }
}

function paintedTexture(source: THREE.Texture, paint: Paint, kind: Kind): THREE.Texture {
  const image = source.image as (CanvasImageSource & { width: number; height: number }) | null;
  if (typeof document === 'undefined' || !image?.width) return source;
  const key = `${kind}|${paint.key}`;
  let byPaint = textures.get(source);
  if (!byPaint) {
    byPaint = new Map();
    textures.set(source, byPaint);
  }
  let out = byPaint.get(key);
  if (out) return out;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  paintPixels(pixels.data, paint, kind);
  ctx.putImageData(pixels, 0, 0);
  out = source.clone();
  // A new source of its own: the clone shares the original's otherwise.
  out.source = new THREE.Source(canvas);
  out.needsUpdate = true;
  byPaint.set(key, out);
  return out;
}

function paintAttribute(geometry: THREE.BufferGeometry, paint: Paint, kind: Kind): void {
  const color = geometry.getAttribute('color');
  if (!color) return;
  const c = new THREE.Color();
  for (let i = 0; i < color.count; i++) {
    c.setRGB(color.getX(i), color.getY(i), color.getZ(i));
    paintColor(paint, kind, c);
    color.setXYZ(i, c.r, c.g, c.b);
  }
  color.needsUpdate = true;
}

// A mesh's own vertex colours painted: in place when the geometry is its
// own, else on a copy every mesh of this paint shares.
function paintVertices(mesh: THREE.Mesh, paint: Paint, kind: Kind): void {
  const geometry = mesh.geometry;
  const key = `${kind}|${paint.key}`;
  if (!geometry?.getAttribute('color') || geometry.userData.dyed === key) return;
  if (!mesh.userData.sharedGeo) {
    paintAttribute(geometry, paint, kind);
    geometry.userData = { ...geometry.userData, dyed: key };
    return;
  }
  let byPaint = geometries.get(geometry);
  if (!byPaint) {
    byPaint = new Map();
    geometries.set(geometry, byPaint);
  }
  let copy = byPaint.get(key);
  if (!copy) {
    copy = geometry.clone();
    copy.userData = { ...geometry.userData, dyed: key };
    paintAttribute(copy, paint, kind);
    byPaint.set(key, copy);
  }
  mesh.geometry = copy;
}

interface Painted extends THREE.Material {
  color?: THREE.Color;
  emissive?: THREE.Color;
  map?: THREE.Texture | null;
  uniforms?: Record<string, { value: unknown }>;
}

// The material is this object's own: every effect builds or clones its
// materials per instance, so a paint never reaches another caster's.
function paintMaterial(material: Painted, paint: Paint, kind: Kind): void {
  if (material.userData.dyed === paint.key) return;
  material.userData.dyed = paint.key;
  painted.set(material, paint);
  if (material.color) paintColor(paint, kind, material.color);
  if (material.emissive) paintColor(paint, kind, material.emissive);
  if (material.map) material.map = paintedTexture(material.map, paint, kind);
  for (const uniform of Object.values(material.uniforms ?? {})) {
    if (uniform.value instanceof THREE.Color) {
      uniform.value = paintColor(paint, kind, uniform.value.clone());
    }
  }
}

type Drawn = THREE.Object3D & {
  material?: Painted | Painted[];
  geometry?: THREE.BufferGeometry;
};

// An effect's whole object. Safe to call again on the same object: only what
// arrived since is painted.
export function dyeEffect(root: THREE.Object3D, paint: Paint): void {
  if (root.userData.signal) return;
  const drawn = root as Drawn;
  if (drawn.material) {
    const materials = Array.isArray(drawn.material) ? drawn.material : [drawn.material];
    if (materials.some((m) => (m as { vertexColors?: boolean }).vertexColors)) {
      paintVertices(drawn as unknown as THREE.Mesh, paint, 'spell');
    }
    for (const material of materials) paintMaterial(material, paint, 'spell');
  }
  for (const child of root.children) dyeEffect(child, paint);
}

// A white material over vertex colours is no colour of its own: painting it
// would paint the body a second time, the champion's own skin with it.
function multipliesOnly(material: Painted): boolean {
  return (
    (material as { vertexColors?: boolean }).vertexColors === true &&
    material.color?.getHex() === 0xffffff
  );
}

// One mesh of a champion's body, its materials already its own: the costume
// takes the cloth ramp, what glows the spell's.
export function dyeBodyMesh(mesh: THREE.Mesh, paint: Paint, tint: boolean): void {
  const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Painted[];
  if (materials.some((m) => (m as { vertexColors?: boolean }).vertexColors)) {
    paintVertices(mesh, paint, 'body');
  }
  for (const material of materials) {
    if (material.map) material.map = paintedTexture(material.map, paint, 'body');
    else if (tint && material.color && !multipliesOnly(material)) paint.bodyColor(material.color);
  }
}
