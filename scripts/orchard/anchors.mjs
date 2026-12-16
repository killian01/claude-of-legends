// Take measurements from revision 123 in metres, Blender X/Y with Z up.
// No faces or UVs from the export are used in the replacement railings.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { pavingEdges, terrain } from './geometry.mjs';

const scene = await terrain('public/map/star-orchard');
const groups = {};
const edges = [];
const trees = [];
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
  const { name } = part.material;
  const id = Number(name.match(/web_floor_(\d+)/)?.[1]);
  if (id === 59 && name.includes('ecorce striee des cypres')) {
    for (const { center, low, high } of measure(part)) trees.push([...center, low, high]);
  }
  if (!sources.has(id) || !name.includes('FortressFace')) return;
  groups[id] = measure(part);
});
if (Object.keys(groups).length !== sources.size || trees.length !== 458)
  throw new Error('Review the Orchard export before tracing new railings');
mkdirSync('art_src/star-orchard', { recursive: true });
writeFileSync('art_src/star-orchard/anchors.json', JSON.stringify({ ...groups, edges, trees }));
