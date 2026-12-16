// Bake the Orchard's static surfaces from the shipped geometry. No images
// or Blender source files from the original terrain are needed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { fitCourt, replacedCedar, replacedRailing } from '../../src/render/orchard/surfaces.ts';
import { COURT_RADIUS } from '../../src/sim/content/orchard_courts.ts';
import { decode, pavingEdges, terrain } from './geometry.mjs';

const source = 'public/map/star-orchard';
const out = 'src/render/orchard';
const work = 'art_src/star-orchard';
mkdirSync(work, { recursive: true });
const manifest = JSON.parse(readFileSync(`${source}/manifest.json`, 'utf8'));
const nav = readFileSync(`${source}/navigation.bin`);
const { cells, cellSize, blockedValue, heightScale } = manifest;
const size = 1024;
const span = cells * cellSize;
const scale = size / span;
const left = manifest.origin.x;
const bottom = -manifest.origin.z - span;

const field = () => new Float32Array(size * size);
const ground = field(),
  cover = field(),
  lane = field(),
  shade = field(),
  path = field();
const scene = await terrain(source);

// The distance to the edge of a road, in metres. Only count edges used by
// one triangle of the paving. In particular, never trace UV seams as kerbs.
const marginToEdge = field().fill(1.25);
function border(part) {
  for (const [[x, z], [u, v]] of pavingEdges(part)) {
    const dx = u - x,
      dz = v - z,
      l2 = dx * dx + dz * dz;
    if (l2 < 1e-8) continue;
    const minX = Math.max(0, Math.floor((Math.min(x, u) - left - 1.25) * scale));
    const maxX = Math.min(size - 1, Math.ceil((Math.max(x, u) - left + 1.25) * scale));
    const minZ = Math.max(0, Math.floor((Math.min(z, v) - bottom - 1.25) * scale));
    const maxZ = Math.min(size - 1, Math.ceil((Math.max(z, v) - bottom + 1.25) * scale));
    for (let j = minZ; j <= maxZ; j++)
      for (let i = minX; i <= maxX; i++) {
        const [px, pz] = world(i, j);
        const t = Math.max(0, Math.min(1, ((px - x) * dx + (pz - z) * dz) / l2));
        const d = Math.hypot(px - x - dx * t, pz - z - dz * t);
        const at = j * size + i;
        marginToEdge[at] = Math.min(marginToEdge[at], d);
      }
  }
}

for (const tower of scene.children.filter((o) => o.userData.role === 'defensive_tower')) {
  tower.removeFromParent();
}
const a = new THREE.Vector3(),
  b = a.clone(),
  c = a.clone();
// Keep the distribution of low plants stable across revisions of the
// architecture. Only the lighting pass uses the finished models.
function draw(part, matrix, lighting, replacement = false) {
  if (!part.isMesh) return;
  const tag = part.material.name;
  if (lighting && !replacement && (replacedRailing(tag) || replacedCedar(tag))) return;
  const name = tag.split(' | ').at(-1).split('.')[0];
  const floor = name.startsWith('terre mousse');
  const stone = /Limestone|Obsidian|Pierre grise|gradins concentriques/.test(name);
  const solid =
    replacement ||
    /schiste feuillete|ecorce|bosquet|mousse au pied|Fortress|nervures du sous-bois|bannieres|pointes lunaires/.test(
      name,
    );
  if (!floor && !stone && !solid) return;
  const src = part.geometry;
  let pos = src.getAttribute('position');
  if (lighting && /web_floor_(14|16) /.test(tag)) {
    const geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3),
    );
    const dst = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) dst.setXYZ(i, pos.getX(i), pos.getY(i), pos.getZ(i));
    geometry.applyMatrix4(matrix);
    fitCourt(tag, geometry, COURT_RADIUS);
    pos = dst;
    matrix = new THREE.Matrix4();
  }
  const indices = src.index;
  const vertex = (v, i) => {
    v.fromBufferAttribute(pos, indices ? indices.getX(i) : i).applyMatrix4(matrix);
    v.x = (v.x - left) * scale - 0.5;
    v.z = (-v.z - bottom) * scale - 0.5;
  };
  if (!lighting) border(part);
  for (let i = 0; i < (indices?.count ?? pos.count); i += 3) {
    vertex(a, i);
    vertex(b, i + 1);
    vertex(c, i + 2);
    if (floor) raster(ground);
    if (stone && lighting) raster(lane);
    if (solid || stone) raster(cover);
    if (!lighting || (!solid && !stone)) continue;
    for (const v of [a, b, c]) {
      v.x -= (Math.max(0, v.y - 0.08) * scale * 84) / 108;
      v.z -= (Math.max(0, v.y - 0.08) * scale * 52) / 108;
    }
    raster(shade);
    if (solid && Math.max(a.y, b.y, c.y) > 1.75) {
      // Project onto the raised stone as well as the forest floor.
      for (const v of [a, b, c]) {
        v.x += (1.46 * scale * 84) / 108;
        v.z += (1.46 * scale * 52) / 108;
      }
      raster(deckShade);
    }
  }
}
scene.traverse((part) => draw(part, part.matrixWorld, false));

function raster(buffer) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    ex = c.x - a.x,
    ez = c.z - a.z;
  const area = dx * ez - ex * dz;
  if (Math.abs(area) < 1e-6) return;
  const loX = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
    hiX = Math.min(size - 1, Math.floor(Math.max(a.x, b.x, c.x)));
  const loZ = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z))),
    hiZ = Math.min(size - 1, Math.floor(Math.max(a.z, b.z, c.z)));
  for (let z = loZ; z <= hiZ; z++)
    for (let x = loX; x <= hiX; x++) {
      const u = ((x - a.x) * ez - (z - a.z) * ex) / area,
        v = ((z - a.z) * dx - (x - a.x) * dz) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const h = a.y + (b.y - a.y) * u + (c.y - a.y) * v;
      const p = z * size + x;
      buffer[p] = Math.max(buffer[p], h);
    }
}
// Separable box filters approximate soft skylight without touching the model.
function blur(input, radius) {
  function pass(src) {
    const dst = field();
    for (let row = 0; row < size; row++) {
      const i = row * size;
      let sum = 0;
      for (let x = -radius; x < size; x++) {
        if (x + radius < size) sum += src[i + x + radius];
        if (x - radius > 0) sum -= src[i + x - radius - 1];
        if (x >= 0) dst[x * size + row] = sum / (2 * radius + 1);
      }
    }
    return dst;
  }
  return pass(pass(input));
}

function world(x, z) {
  return [left + (x + 0.5) / scale, bottom + (z + 0.5) / scale];
}
const walk = field();
const forPixel = (fn) => {
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) fn(x, z, z * size + x);
};
forPixel((x, z, i) => {
  const cell =
    (cells - 1 - Math.floor(((z + 0.5) * cells) / size)) * cells +
    Math.floor(((x + 0.5) * cells) / size);
  const h = nav.readInt16LE(2 * cell);
  if (h !== blockedValue && h * heightScale < 0.24) walk[i] = 1;
});
const access = blur(blur(walk, 6), 4);
const wide = blur(access, 14);
const contact = cover.map((h) => (h > 0.24 ? 1 : 0));
const planted = field();
let seed = 271828;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}

// Sample only the flat, mossy forest floor. The nearest rocks and the
// depth into a thicket decide the height of the planting at its edge.
const plants = [];
const near = blur(contact, 6);
const margin = blur(
  ground.map((v) => (v > 0 ? 1 : 0)),
  4,
);
const occupied = field();
for (let k = 0; k < 20000; k++) {
  const x = Math.floor(random() * size),
    z = Math.floor(random() * size),
    i = x + z * size;
  if (margin[i] < 0.96 || cover[i] > 0.2 || occupied[i] || access[i] > 0.955) continue;
  const r = random();
  let kind, radius;
  if (!walk[i] && access[i] < 0.16 && r < 0.56) {
    kind = random() < 0.48 ? 'laurel' : 'myrtle';
    radius = 0.85 + random() * 0.72;
  } else if (access[i] < 0.57 && r < 0.67) {
    kind = random() < 0.8 ? 'fern' : 'bloom';
    radius = 0.5 + random() * 0.44;
  } else if (near[i] > 0.09 || r < 0.36) {
    kind = random() < 0.14 ? 'bloom' : 'grass';
    radius = 0.35 + random() * 0.42;
  } else continue;
  const [px, pz] = world(x, z);
  plants.push([kind, px, pz, radius, random() * 2 * Math.PI]);
  const reach = radius * scale;
  for (let dz = -Math.ceil(reach); dz <= reach; dz++)
    for (let dx = -Math.ceil(reach); dx <= reach; dx++) {
      const index = i + dx + dz * size;
      const d = (dx * dx + dz * dz) / (reach * reach);
      if (d < 1) {
        occupied[index] = 1;
        planted[index] = Math.max(planted[index], (1 - d) * Math.min(radius * 1.35, 1));
      }
    }
}
writeFileSync(`${work}/planting.json`, JSON.stringify(plants));
console.log('Plant groups', plants.length);
const deckShade = field();
cover.fill(0);
scene.traverse((part) => draw(part, part.matrixWorld, true));
for (const name of ['cedars', 'railings']) {
  const model = await decode(readFileSync(`${out}/${name}.glb`));
  model.traverse((part) => {
    if (!part.isMesh) return;
    if (!part.isInstancedMesh) return draw(part, part.matrixWorld, true, true);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < part.count; i++) {
      part.getMatrixAt(i, matrix);
      draw(part, matrix.premultiply(part.matrixWorld), true, true);
    }
  });
}
const overStone = blur(
  blur(
    deckShade.map((y, i) => (y > lane[i] + 0.28 ? 1 : 0)),
    1,
  ),
  1,
);
const occluders = cover.map((h, i) => Math.max(h > 0.24 ? 1 : 0, planted[i]));
const feet = blur(occluders, 2),
  canopy = blur(blur(occluders, 5), 4);
const shadow = blur(
  blur(
    shade.map((h) => (h > 0.22 ? 1 : 0)),
    2,
  ),
  1,
);
const deck = lane.map((v) => (v > 0 ? 1 : 0));
const deckNear = blur(deck, 3),
  deckWide = blur(blur(deck, 10), 7);
const lighting = field();

forPixel((_x, _z, i) => {
  if (ground[i] > 0 && lane[i] === 0) {
    lighting[i] = Math.max(0.28, 1 - 0.32 * feet[i] - 0.29 * canopy[i] - 0.32 * shadow[i]);
    path[i] = 0.55 * access[i] + 0.45 * wide[i];
  } else if (lane[i] > 0) {
    lighting[i] = (0.58 + 0.23 * deckNear[i] + 0.19 * deckWide[i]) * (1 - 0.38 * overStone[i]);
    path[i] = deckWide[i];
  } else {
    lighting[i] = 1;
  }
});

// One repeatable channel of broken colour at a different scale from the
// light atlas. The diagonal strokes help break the straight trail edges.
const grain = field();
for (const [n, weight] of [
  [12, 0.42],
  [32, 0.32],
  [78, 0.24],
  [160, 0.16],
  [360, 0.09],
  [718, 0.055],
]) {
  const grid = Float32Array.from({ length: n * n }, () => random() - 0.5);
  const at = (x, z) => grid[((x + n) % n) + ((z + 2 * n) % n) * n];
  forPixel((x, z, i) => {
    const u = ((x + z) * n) / size,
      v = ((z - x) * 2 * n) / size;
    const a = Math.floor(u),
      b = Math.floor(v);
    const fx = u - a,
      fz = v - b;
    grain[i] +=
      weight *
      ((at(a, b) * (1 - fx) + at(a + 1, b) * fx) * (1 - fz) +
        (at(a, b + 1) * (1 - fx) + at(a + 1, b + 1) * fx) * fz);
  });
}

// Keep the distance channel above half alpha to preserve colour precision
// on browsers that decode the PNG through premultiplied RGBA.
function chunk(type, bytes) {
  const part = Buffer.alloc(bytes.length + 12);
  part.writeUInt32BE(bytes.length);
  part.write(type, 4);
  bytes.copy(part, 8);
  part.writeUInt32BE(crc32(part.subarray(4, -4)), part.length - 4);
  return part;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0);
header.writeUInt32BE(size, 4);
header[8] = 8;
header[9] = 6;
const rgb = Buffer.alloc(size * (size * 4 + 1));
forPixel((_x, z, i) => {
  const pixel = 4 * i + z + 1;
  rgb[pixel + 3] = 130 + Math.round(100 * marginToEdge[i]);
  rgb[pixel] = Math.round(255 * lighting[i]);
  rgb[pixel + 1] = Math.round(255 * Math.min(1, path[i]));
  rgb[pixel + 2] = Math.min(255, Math.max(0, Math.round((0.5 + grain[i]) * 31) * 8));
});
writeFileSync(
  `${out}/ground.png`,
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rgb, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
