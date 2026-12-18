// Take measurements from revision 123 in metres, Blender X/Y with Z up.
// No faces or UVs from the export are used in the replacement railings.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import {
  COURT_RADIUS,
  courtOffset,
  FLARE,
  FLARE_RUN,
} from '../../src/sim/content/orchard_courts.ts';
import { boundaryEdges, pavingEdges, terrain } from './geometry.mjs';

const scene = await terrain('public/map/star-orchard');
const nav = readFileSync('public/map/star-orchard/navigation.bin');
const { origin, cells, cellSize, blockedValue } = JSON.parse(
  readFileSync('public/map/star-orchard/manifest.json', 'utf8'),
);
function offPath([x, y]) {
  const column = Math.floor((x - origin.x) / cellSize);
  const row = Math.floor((-y - origin.z) / cellSize);
  return nav.readInt16LE(2 * (row * cells + column)) === blockedValue;
}
// Check every cell touched by a 1.65 m ledge, including partial cells.
function roomForLedge([[x, y]]) {
  const radius = 1.65;
  const extent = Math.ceil(radius / cellSize);
  for (let i = -extent; i <= extent; i++) {
    for (let j = -extent; j <= extent; j++) {
      if (Math.hypot(i, j) * cellSize > radius + Math.SQRT2 * cellSize) continue;
      if (!offPath([x + i * cellSize, y + j * cellSize])) return false;
    }
  }
  return true;
}
const { bases: homes } = JSON.parse(readFileSync('public/map/star-orchard/gameplay.json', 'utf8'));
const bases = homes.map(({ x, z }) => [x, z]);
const groups = {};
const edges = [];
const trees = [];
const ridges = [];
const banks = [];
const riverPiers = [];
const standards = [];
const sources = new Set([49, 65, 66, 67, 68, 73, 74, 75, 209, 211, 214, 216, 250, 251, 254, 257]);

// Weld the coincident vertices at hard normals and UV seams for measuring
// connected components. Each base course provides one centre line.
function measure(part) {
  const pos = part.geometry.getAttribute('position');
  const indices = part.geometry.getIndex().array;
  const vertices = [];
  const owners = new Map();
  const parent = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld);
    const key = v
      .toArray()
      .map((n) => n.toFixed(5))
      .join(',');
    if (!owners.has(key)) owners.set(key, i);
    parent.push(owners.get(key));
    vertices.push([v.x, -v.z, v.y]);
  }
  function root(i) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i]);
    parent[root(indices[i + 1])] = a;
    parent[root(indices[i + 2])] = a;
  }
  const components = new Map();
  for (const i of owners.values()) {
    const k = root(i);
    if (!components.has(k)) components.set(k, []);
    components.get(k).push(vertices[i]);
  }
  return [...components.values()].map((points) => {
    const [x, y, z] = [0, 1, 2].map((j) => points.map((p) => p[j]));
    const average = (v) => v.reduce((sum, n) => sum + n, 0) / v.length;
    const middle = (v) => (Math.min(...v) + Math.max(...v)) * 0.5;
    const cx = average(x),
      cy = average(y);
    let cross = 0,
      difference = 0;
    for (const [u, v] of points) {
      cross += 2 * (u - cx) * (v - cy);
      difference += (u - cx) ** 2 - (v - cy) ** 2;
    }
    const angle = Math.atan2(cross, difference) * 0.5;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    const t = points.map(([u, v]) => dx * u + dy * v);
    const half = (Math.max(...t) - Math.min(...t)) * 0.5;
    const mx = middle(x),
      my = middle(y);
    return {
      start: [mx - dx * half, my - dy * half],
      end: [mx + dx * half, my + dy * half],
      center: [mx, my],
      length: half * 2,
      low: Math.min(...z),
      high: Math.max(...z),
    };
  });
}
scene.traverse((part) => {
  if (!part.isMesh) return;
  const box = new Box3().setFromObject(part);
  if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite))
    throw new Error(`Invalid bounds for ${part.name}`);
  edges.push(...pavingEdges(part));
  // The moss floor is wound anticlockwise in Blender XY. Its right normal
  // faces the drop. Keep the two stone bridge approaches and stairs clear.
  if (part.material.name.includes('terre mousse')) {
    for (const [[x, y], [u, v]] of boundaryEdges(part)) {
      const length = Math.hypot(u - x, v - y);
      if (length < 0.8) continue;
      const dx = (u - x) / length,
        dy = (v - y) / length;
      const count = Math.ceil(length / 2.45);
      for (let i = 0; i < count; i++) {
        const px = x + (u - x) * ((i + 0.5) / count);
        const py = y + (v - y) * ((i + 0.5) / count);
        if (px < 42 || px > 109 || py < 22 || py > 132) continue;
        if (![0.76, 1.6, 2.4].every((r) => offPath([px + dy * r, py - dx * r]))) continue;
        banks.push([px, py, Math.atan2(dy, dx), length / count]);
      }
    }
  }
  // Only the schist formations that separate paths. Measure their high
  // points in world space, without changing the rocks or the walk mesh.
  if (part.name.startsWith('MASSIF_|_schiste_entre_sentiers_')) {
    const pos = part.geometry.getAttribute('position');
    const peaks = Array.from({ length: pos.count }, (_, i) =>
      new Vector3().fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld),
    ).sort((a, b) => b.y - a.y);
    const ridge = [];
    for (const p of peaks) {
      if (ridge.length === 3) break;
      if (ridge.every(([x, y]) => Math.hypot(p.x - x, p.z + y) > 0.62)) {
        ridge.push([p.x, -p.z, p.y]);
      }
    }
    ridges.push(ridge);
  }
  const { name } = part.material;
  const id = Number(name.match(/web_floor_(\d+)/)?.[1]);
  // The river bed and the piers share a stone material. Only measure
  // the exposed posts, not the submerged buttresses or the channel.
  if (id === 9 && name.endsWith('FortressFace')) {
    riverPiers.push(...measure(part).filter(({ high }) => high > 0));
  }
  if (id === 71 && name.includes('tissu bleu nuit')) {
    standards.push(...measure(part).map(({ center }) => center));
  }
  if (id === 59 && name.includes('ecorce striee des cypres')) {
    for (const { center, low, high } of measure(part)) trees.push([...center, low, high]);
  }
  if (!sources.has(id) || !name.includes('FortressFace')) return;
  groups[id] = measure(part);
});
if (
  Object.keys(groups).length !== sources.size ||
  trees.length !== 458 ||
  riverPiers.length !== 18 ||
  standards.length !== 32 ||
  ridges.length !== 122 ||
  ridges.some((ridge) => ridge.length < 2)
)
  throw new Error('Review the Orchard export before tracing new railings');
mkdirSync('art_src/star-orchard', { recursive: true });
writeFileSync(
  'art_src/star-orchard/anchors.json',
  JSON.stringify({
    ...groups,
    banks,
    edges,
    trees,
    riverPiers,
    standards,
    // One outcrop sits under the walkable steps of the south-east arena.
    // A long spear here would break through the paving.
    ridges: ridges.filter((ridge) => ridge.every(offPath)),
    ledges: ridges.filter((ridge) => ridge.every(offPath) && roomForLedge(ridge)),
    bases,
    radius: COURT_RADIUS,
    flare: FLARE,
    run: FLARE_RUN,
    courts: [courtOffset(0), courtOffset(1)],
  }),
);
