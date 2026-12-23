// Loads an authored terrain model (the Star Orchard, docs/star-orchard.md)
// into the RenderTerrain the renderer draws instead of its procedural
// dressing: the static scenery batched by material, independent towers kept
// apart so each one can take damage and fall, a minimap painted from the
// walkability grid, and the ground height every unit and effect is lifted
// by. Presentation only; the sim never sees any of it.

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../sim/content/map';
import { courtOffset, nexusOffset, ORCHARD_MARGIN } from '../sim/content/orchard_courts';
import { STAR_ORCHARD_TOWERS } from '../sim/content/star_orchard';
import type { TerrainNavGrid } from '../sim/terrain_nav';
import type { TeamId } from '../sim/types';
import type { Unit } from '../sim/unit';
import { teamLook } from '../ui/team_look';
import { prepareFoliage } from './foliage';
import bastionsUrl from './orchard/bastions.glb?url';
import { dressCourts } from './orchard/courts';
import { dressGarden, loadGarden } from './orchard/garden';
import { addLandmarks } from './orchard/landmarks';
import { crystalBounce, finishDetails, refineOrchard } from './orchard/light';
import { IRON_SLACK, lightPieces, OrchardLightRung, TREE_SLACK } from './orchard/light_rung';
import { keepFittings, raisedTrim } from './orchard/paving';
import {
  finishRailings,
  loadRailings,
  recessMidFooting,
  replacedRailing,
} from './orchard/railings';
import { playerSight } from './orchard/sight';
import { moveCourts, replacedCamp, replacedCedar } from './orchard/surfaces';
import { buildCrescents, buildSentinels } from './orchard/towers';
import { sceneryVisibility } from './orchard/visibility';
import type { RenderTerrain } from './terrain';
import { bitmapDecoder, sourceSpans, TerrainImages } from './terrain_images';

// The export marks the attackable towers with this role in the node extras.
const TOWER_ROLE = 'defensive_tower';

const TEAM_RING_COLORS = [0x59bdff, 0xff7970] as const;

const SANCTUM_RING = { inner: 3.4, outer: 3.6 };
const TOWER_RING = { inner: 2.15, outer: 2.35 };

// A narrow inner line and eight compass points set a tower apart from
// the plain Sanctum ring. All pieces share a single transparent draw.
function towerCompass(): THREE.BufferGeometry {
  const { inner, outer } = TOWER_RING;
  const pieces: THREE.BufferGeometry[] = [
    new THREE.RingGeometry(inner + 0.06, outer, 64),
    new THREE.RingGeometry(inner - 0.15, inner - 0.1, 64),
  ];
  for (let i = 0; i < 8; i++) {
    const point = new THREE.CircleGeometry(1, 4)
      .scale(0.13, i % 2 ? 0.18 : 0.29, 1)
      .translate(0, outer + 0.04, 0)
      .rotateZ((i * Math.PI) / 4);
    pieces.push(point);
  }
  const compass = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!compass) throw new Error('incompatible tower ring geometry');
  return compass;
}

// The bright ring under a team's structure, on the authored ground.
function teamRing(slot: 0 | 1, size: { inner: number; outer: number }): THREE.Mesh {
  const ring = new THREE.Mesh(
    size === TOWER_RING ? towerCompass() : new THREE.RingGeometry(size.inner, size.outer, 48),
    new THREE.MeshBasicMaterial({
      color: TEAM_RING_COLORS[slot],
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  return ring;
}

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

// The shipped model is quantized (KHR_mesh_quantization under meshopt):
// positions and normals arrive as normalized integers that only make sense
// through their node's transform. A float copy, read through the
// attribute's own denormalization, is what a world-space merge can work
// on; writing transformed meters back into an int16 array is not.
function floatAttribute(attribute: Attribute, itemSize: number): THREE.BufferAttribute {
  const out = new Float32Array(attribute.count * itemSize);
  for (let i = 0; i < attribute.count; i++) {
    out[i * itemSize] = attribute.getX(i);
    if (itemSize > 1) out[i * itemSize + 1] = attribute.getY(i);
    if (itemSize > 2) out[i * itemSize + 2] = attribute.getZ(i);
  }
  return new THREE.BufferAttribute(out, itemSize);
}

// Preserve indexed normals and UV seams. Only expand when trimming left
// many unused vertices or indexing would cost more than the saved vertices.
// All four attributes together take 11 floats per vertex.
export function mergeScenery(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const vertices = parts.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const corners = parts.reduce((n, g) => n + (g.index?.count ?? 0), 0);
  const bytes = vertices >= 65535 ? 4 : 2;
  const indexed =
    parts.every((g) => g.index !== null) && (corners - vertices) * 44 > corners * bytes;
  const ready = indexed ? parts : parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = ready.length === 1 ? ready[0] : mergeGeometries(ready, false);
  if (!merged) throw new Error('terrain batch could not be merged');
  return merged;
}

// One mesh per material. Every geometry is flattened into world space first (the export
// nests nothing the renderer needs to keep), and only the attributes the
// materials read survive the merge: position, normal, the uv channel the
// color map reads, and a vertex color (white where the export has none).
function batchByMaterial(
  source: THREE.Group,
  replaceRails: boolean,
  paving: boolean,
  cedars: boolean,
): THREE.Group {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  source.updateMatrixWorld(true);
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (Array.isArray(object.material)) throw new Error('multi-material terrain mesh');
    const material = object.material as THREE.MeshStandardMaterial;
    if (replacedCamp(object.name)) return;
    if (cedars && replacedCedar(material.name)) return;
    if (paving && raisedTrim(material.name)) return;
    if (replaceRails && replacedRailing(material.name)) return;
    const src = object.geometry as THREE.BufferGeometry;
    const count = src.getAttribute('position').count;
    const flat = new THREE.BufferGeometry();
    if (src.index) flat.setIndex(src.index);
    flat.setAttribute('position', floatAttribute(src.getAttribute('position'), 3));
    const normal = src.getAttribute('normal');
    if (normal) flat.setAttribute('normal', floatAttribute(normal, 3));
    const uv = src.getAttribute(material.map?.channel ? `uv${material.map.channel}` : 'uv');
    flat.setAttribute(
      'uv',
      uv ? floatAttribute(uv, 2) : new THREE.BufferAttribute(new Float32Array(count * 2), 2),
    );
    const color = src.getAttribute('color');
    flat.setAttribute(
      'color',
      color
        ? floatAttribute(color, 3)
        : new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3),
    );
    flat.applyMatrix4(object.matrixWorld);
    if (replaceRails && /web_floor_03 .*\| FortressFace$/.test(material.name))
      recessMidFooting(flat);
    if (paving) keepFittings(material.name, flat);
    if (!normal) flat.computeVertexNormals();
    const batch = batches.get(material) ?? [];
    batch.push(flat);
    batches.set(material, batch);
  });
  const result = new THREE.Group();
  for (const [material, geometries] of batches) {
    const batched = material.clone();
    if (batched instanceof THREE.MeshStandardMaterial) {
      // Cool the baked ochre on the lanes and lift the shaded canopy.
      if (batched.name.includes('Limestone')) batched.color.setRGB(0.65, 0.8, 0.94);
      if (
        batched.name.includes('nuances du bosquet') ||
        batched.name.includes('nervures du sous-bois')
      )
        batched.color.setRGB(1.1, 2.3, 2.6);
      if (batched.name.includes('terre mousse')) batched.color.setRGB(0.68, 1.24, 1.05);
    }
    // The merged geometry carries its coordinates as uv channel 0.
    for (const [key, value] of Object.entries(batched)) {
      if (!(value instanceof THREE.Texture) || value.channel === 0) continue;
      const texture = value.clone();
      texture.channel = 0;
      Object.assign(batched, { [key]: texture });
    }
    if (
      batched instanceof THREE.MeshStandardMaterial &&
      batched.map &&
      !batched.normalMap &&
      /Limestone|schiste feuillete|Pierre grise/.test(batched.name)
    ) {
      batched.bumpMap = batched.map;
      batched.bumpScale = batched.name.includes('Limestone') ? 1.25 : 2;
    }
    const merged = mergeScenery(geometries);
    prepareFoliage(merged, batched.name);
    const mesh = new THREE.Mesh(merged, batched);
    mesh.receiveShadow = true;
    result.add(mesh);
  }
  return result;
}

// The minimap background: walkable cells in two tones (stone above the
// forest floor, grass on it) over the void.
function paintMinimap(nav: TerrainNavGrid, map: GameMap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 400;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('minimap canvas 2d context unavailable');
  g.fillStyle = '#102434';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / map.size;
  const cell = nav.cellSize * scale + 0.5;
  for (let cz = 0; cz < nav.cells; cz++) {
    for (let cx = 0; cx < nav.cells; cx++) {
      if (!nav.isWalkableCell(cx, cz)) continue;
      const p = nav.cellToWorld(cx, cz);
      g.fillStyle = nav.heightAt(p.x, p.z) > 1 ? '#b5aa92' : '#657753';
      g.fillRect(p.x * scale, (map.size - p.z) * scale, cell, cell);
    }
  }
  return canvas;
}

// Parses a downloaded model into the terrain of one match. The caller owns
// the bytes (they are cached across matches, and the pictures are decoded
// from them again after a lost context, terrain_images.ts); the parsed
// scene, its geometries and textures belong to the returned terrain and go
// with its dispose().
export async function loadTerrain(
  model: ArrayBuffer,
  nav: TerrainNavGrid,
  map: GameMap,
  viewerTeam: TeamId = 0,
): Promise<RenderTerrain> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const preview =
    import.meta.env.DEV && typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const previous = preview?.get('orchard') === 'light';
  const [asset, garden, rails, bastions] = await Promise.all([
    loader.parseAsync(model, ''),
    previous ? null : loadGarden().catch(() => null),
    previous || preview?.get('rails') === 'legacy' ? null : loadRailings(loader).catch(() => null),
    loader.loadAsync(bastionsUrl),
  ]);
  const towers: THREE.Object3D[] = [];
  asset.scene.traverse((object) => {
    if (object.userData.role === TOWER_ROLE) towers.push(object);
  });
  if (towers.length !== STAR_ORCHARD_TOWERS) {
    throw new Error(`terrain model holds ${towers.length} towers, expected ${STAR_ORCHARD_TOWERS}`);
  }
  // Keep the shipped library model intact. Only the render copy swaps
  // the old tower nodes for the Blender structures at the simulation sites.
  for (const tower of towers) tower.removeFromParent();
  moveCourts(asset.scene, courtOffset, nexusOffset);
  const paving = garden !== null && preview?.get('paving') !== 'legacy';
  const scenery = batchByMaterial(asset.scene, rails !== null, paving, !!garden?.cedars);
  refineOrchard(scenery);
  addLandmarks(scenery, map.camps, (x, z) => nav.heightAt(x, z));
  // Position the static scenery in the enlarged map. Structure sites
  // already use simulation coordinates and stay on the unshifted root.
  scenery.position.set(ORCHARD_MARGIN, 0, -ORCHARD_MARGIN);
  const root = new THREE.Group();
  root.scale.z = -1;
  root.add(scenery);
  const walls = bastions.scene;
  for (const part of [...walls.children]) {
    if (!(part instanceof THREE.Mesh)) throw new Error('Bad bastion tile');
    part.receiveShadow = true;
    if (part.name.startsWith('Esplanade_')) {
      // Expand the two quantized caps into the space used by the
      // limestone shader. The rest of the fortifications stay compressed.
      const geo = part.geometry;
      geo.setAttribute('position', floatAttribute(geo.getAttribute('position'), 3));
      part.updateMatrix();
      geo.applyMatrix4(part.matrix);
      geo.computeVertexNormals();
      part.position.set(0, 0, 0);
      part.scale.setScalar(1);
      part.quaternion.identity();
      part.material = new THREE.MeshStandardMaterial({
        name: `Limestone ${part.name}`,
        color: 0xb8b4a2,
        roughness: 0.8,
      });
      scenery.add(part);
    } else if (part instanceof THREE.InstancedMesh) {
      part.material = part.material.clone();
      if (garden?.cedars) garden.cedars.add(part);
      else scenery.add(part);
    } else {
      part.material.metalness = 0.39;
      part.material.roughness = 0.37;
    }
  }
  let lightRings: RenderTerrain['lightRings'];
  if (garden) {
    finishDetails(scenery);
    crystalBounce(scenery);
    lightRings = dressGarden(
      scenery,
      garden,
      paving,
      map.spawns?.map((s) => ({ ...s, x: s.x - ORCHARD_MARGIN, z: s.z - ORCHARD_MARGIN })),
      viewerTeam,
    );
    finishRailings(walls, garden.atlas);
    if (rails) finishRailings(rails, garden.atlas);
  }
  // The caps moved to the scenery are flat already and stay as they are.
  const lightRung = new OrchardLightRung([
    ...(rails ? lightPieces(rails, IRON_SLACK) : []),
    ...lightPieces(walls, IRON_SLACK),
    ...(garden?.cedars ? lightPieces(garden.cedars, TREE_SLACK) : []),
  ]);
  if (rails) scenery.add(rails);
  scenery.add(walls);
  const updateCourts = dressCourts(scenery, map.fountains);
  buildCrescents(map.fountains, root, viewerTeam);
  const sentinels = buildSentinels(map.towers, root, (x, z) => nav.heightAt(x, z), viewerTeam);
  const sight = playerSight(map.size);
  sight.dress(root);
  const instances = new Set<THREE.InstancedMesh>();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  // Static batches include the plinths. Each live tower owns its materials.
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh) instances.add(object);
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  // The pictures, closed once the renderer has them on the GPU and decoded
  // again from these bytes after a lost context.
  const images = new TerrainImages(
    model,
    [...textures],
    sourceSpans(asset.parser, model),
    bitmapDecoder(asset.parser.textureLoader),
  );
  return {
    root,
    updateCourts,
    updateTowers: sentinels.updateTowers,
    lightRings,
    prepareView: sceneryVisibility(scenery),
    setLight: (on) => lightRung.set(on),
    trackPlayer: sight.track,
    minimap: paintMinimap(nav, map),
    heightAt: (x, z) => nav.heightAt(x, z),
    releaseImages: (upload) => images.release(upload),
    restoreImages: () => images.restore(),
    dispose: () => {
      lightRung.dispose();
      images.dispose();
      sentinels.dispose();
      garden?.atlas.dispose();
      for (const mesh of instances) mesh.dispose();
      for (const material of materials) material.dispose();
      const bitmaps = new Set<ImageBitmap>();
      for (const texture of textures) {
        if (texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
        texture.dispose();
      }
      for (const bitmap of bitmaps) bitmap.close();
    },
    structure: (unit: Readonly<Unit>) => {
      if (unit.kind !== 'tower' && unit.kind !== 'sanctum') return null;
      const structure = sentinels.structure(
        unit,
        teamRing(
          teamLook(unit.team, viewerTeam),
          unit.kind === 'tower' ? TOWER_RING : SANCTUM_RING,
        ),
      );
      sight.dress(structure.holder);
      return structure;
    },
  };
}
