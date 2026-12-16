// Loads an authored terrain model (the Star Orchard, docs/star-orchard.md)
// into the RenderTerrain the renderer draws instead of its procedural
// dressing: the static scenery batched by material, the painted towers kept
// apart so each one can take damage and fall, a minimap painted from the
// walkability grid, and the ground height every unit and effect is lifted
// by. Presentation only; the sim never sees any of it.

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../sim/content/map';
import { COURT_RADIUS } from '../sim/content/orchard_courts';
import { STAR_ORCHARD_TOWERS } from '../sim/content/star_orchard';
import type { TerrainNavGrid } from '../sim/terrain_nav';
import type { TeamId } from '../sim/types';
import type { Unit } from '../sim/unit';
import { prepareFoliage } from './foliage';
import { dressGarden, loadGarden } from './orchard/garden';
import { crystalBounce, finishDetails, refineOrchard } from './orchard/light';
import { keepFittings, raisedTrim } from './orchard/paving';
import {
  finishRailings,
  loadRailings,
  recessMidFooting,
  replacedRailing,
} from './orchard/railings';
import { fitCourt, replacedCedar } from './orchard/surfaces';
import { plantVisibility } from './orchard/visibility';
import type { RenderTerrain } from './terrain';
import { bitmapDecoder, sourceSpans, TerrainImages } from './terrain_images';

// The export marks the attackable towers with this role in the node extras.
const TOWER_ROLE = 'defensive_tower';

const TEAM_RING_COLORS = [0x59bdff, 0xff7970];

// The export's astral Sanctum is modeled whole: a dais with a cup at its
// heart, a spike rising from the cup and four spikes leaning in over it,
// their tips 5.3 m above the ground. The renderer's own Sanctum, a plinth
// under a crystal, used to be drawn through it as a second object inside
// the first; a Sanctum unit now wears only the team ring around the dais,
// and its bar above the crown.
const SANCTUM_RING = { inner: 3.4, outer: 3.6 };
const SANCTUM_BAR_Y = 6;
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
function teamRing(team: TeamId, size: { inner: number; outer: number }): THREE.Mesh {
  const ring = new THREE.Mesh(
    size === TOWER_RING ? towerCompass() : new THREE.RingGeometry(size.inner, size.outer, 48),
    new THREE.MeshBasicMaterial({
      color: TEAM_RING_COLORS[team] ?? 0xffffff,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  return ring;
}

function sanctumFigure(team: TeamId): { holder: THREE.Group; barY: number } {
  const holder = new THREE.Group();
  holder.userData.authoredTerrain = true;
  holder.add(teamRing(team, SANCTUM_RING));
  return { holder, barY: SANCTUM_BAR_Y };
}

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

// The shipped model is quantized (KHR_mesh_quantization under meshopt):
// positions and normals arrive as normalized integers that only make sense
// through their node's transform. A float copy, read through the
// attribute's own denormalization, is what a world-space merge can work
// on; writing transformed meters back into an int16 array is not.
function floatAttribute(attribute: Attribute, itemSize: number): THREE.Float32BufferAttribute {
  const out = new Float32Array(attribute.count * itemSize);
  for (let i = 0; i < attribute.count; i++) {
    out[i * itemSize] = attribute.getX(i);
    if (itemSize > 1) out[i * itemSize + 1] = attribute.getY(i);
    if (itemSize > 2) out[i * itemSize + 2] = attribute.getZ(i);
  }
  return new THREE.Float32BufferAttribute(out, itemSize);
}

// One mesh per material: 259 authored objects become a few dozen draw
// calls. Every geometry is flattened into world space first (the export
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
    if (cedars && replacedCedar(material.name)) return;
    if (paving && raisedTrim(material.name)) return;
    if (replaceRails && replacedRailing(material.name)) return;
    const src = object.geometry as THREE.BufferGeometry;
    const count = src.getAttribute('position').count;
    const flat = new THREE.BufferGeometry();
    if (src.index) flat.setIndex(src.index.clone());
    flat.setAttribute('position', floatAttribute(src.getAttribute('position'), 3));
    const normal = src.getAttribute('normal');
    if (normal) flat.setAttribute('normal', floatAttribute(normal, 3));
    const uv = src.getAttribute(material.map?.channel ? `uv${material.map.channel}` : 'uv');
    flat.setAttribute(
      'uv',
      uv ? floatAttribute(uv, 2) : new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
    );
    const color = src.getAttribute('color');
    flat.setAttribute(
      'color',
      color
        ? floatAttribute(color, 3)
        : new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3),
    );
    flat.applyMatrix4(object.matrixWorld);
    if (replaceRails && /web_floor_03 .*\| FortressFace$/.test(material.name))
      recessMidFooting(flat);
    // Resize just the outer platform in the render copy. The middle
    // disc, upper spawn terrace and stair sockets keep their own radii.
    fitCourt(material.name, flat, COURT_RADIUS);
    if (paving) keepFittings(material.name, flat);
    if (!normal) flat.computeVertexNormals();
    const geometry = flat.index ? flat.toNonIndexed() : flat;
    if (geometry !== flat) flat.dispose();
    const batch = batches.get(material) ?? [];
    batch.push(geometry);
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
    const merged = mergeGeometries(geometries, false);
    if (!merged) throw new Error('terrain batch could not be merged');
    prepareFoliage(merged, batched.name);
    const mesh = new THREE.Mesh(merged, batched);
    mesh.receiveShadow = true;
    result.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
  // The export is glTF Y-up with the sim's z negated.
  result.scale.z = -1;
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
): Promise<RenderTerrain> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const preview =
    import.meta.env.DEV && typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const previous = preview?.get('orchard') === 'light';
  const [asset, garden, rails] = await Promise.all([
    loader.parseAsync(model, ''),
    previous ? null : loadGarden().catch(() => null),
    previous || preview?.get('rails') === 'legacy' ? null : loadRailings(loader).catch(() => null),
  ]);
  const towers: THREE.Object3D[] = [];
  asset.scene.traverse((object) => {
    if (object.userData.role === TOWER_ROLE) towers.push(object);
  });
  if (towers.length !== STAR_ORCHARD_TOWERS) {
    throw new Error(`terrain model holds ${towers.length} towers, expected ${STAR_ORCHARD_TOWERS}`);
  }
  // Bind the four courtyard models to the slots used by the simulation.
  // Never rely on the order of the nodes in either compression variant.
  for (const site of map.towers) {
    if (site.lane !== 'sanctum') continue;
    const source = towers.find(
      (o) => Math.hypot(o.position.x - site.x, -o.position.z - site.z) < 3.25,
    );
    if (!source) throw new Error('Missing courtyard tower');
    source.position.x = site.x;
    source.position.z = -site.z;
  }
  for (const tower of towers) {
    tower.removeFromParent();
    tower.traverse((object) => {
      if (object instanceof THREE.Mesh && !Array.isArray(object.material)) {
        object.material = object.material.clone();
      }
    });
  }
  const paving = garden !== null && preview?.get('paving') !== 'legacy';
  const root = batchByMaterial(asset.scene, rails !== null, paving, !!garden?.cedars);
  refineOrchard(root);
  for (const tower of towers) refineOrchard(tower);
  let lightRings: RenderTerrain['lightRings'];
  if (garden) {
    finishDetails(root);
    crystalBounce(root);
    for (const tower of towers) crystalBounce(tower);
    lightRings = dressGarden(root, garden, paving);
    if (rails) finishRailings(rails, garden.atlas);
  }
  if (rails) root.add(rails);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  // What is drawn: the batches and the towers. The parsed scene is not
  // kept past this point, since nothing of it reaches the GPU: its
  // geometries were copied into the batches, and its textures are the
  // batches' own or share their pictures with them.
  for (const source of [root, ...towers]) {
    source.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    });
  }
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
    lightRings,
    prepareView: garden ? plantVisibility(garden.plants) : undefined,
    minimap: paintMinimap(nav, map),
    heightAt: (x, z) => nav.heightAt(x, z),
    releaseImages: (upload) => images.release(upload),
    restoreImages: () => images.restore(),
    dispose: () => {
      images.dispose();
      garden?.atlas.dispose();
      garden?.plants.traverse((part) => {
        if (part instanceof THREE.InstancedMesh) part.dispose();
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      const bitmaps = new Set<ImageBitmap>();
      for (const texture of textures) {
        if (texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
        texture.dispose();
      }
      for (const bitmap of bitmaps) bitmap.close();
    },
    // A tower unit wears the painted tower standing at its spot, a Sanctum
    // is its authored dais already standing there; any other unit keeps the
    // renderer's own figure.
    structure: (unit: Readonly<Unit>) => {
      if (unit.kind === 'sanctum') return sanctumFigure(unit.team);
      if (unit.kind !== 'tower') return null;
      const tower = towers.find(
        (o) => Math.hypot(o.position.x - unit.pos.x, -o.position.z - unit.pos.z) < 0.05,
      );
      if (!tower) throw new Error(`no painted tower at ${unit.pos.x},${unit.pos.z}`);
      const holder = new THREE.Group();
      holder.userData.authoredTerrain = true;
      // Each tower owns its materials. Carry the team's color up to
      // the crystal while keeping the amber charge visible at launch.
      tower.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const mat = part.material;
        if (!(mat instanceof THREE.MeshStandardMaterial)) return;
        if (mat.name.endsWith('Limestone')) mat.color.setRGB(0.72, 0.86, 1);
        if (mat.name.includes('cristal ambre')) {
          mat.emissive.setHex(TEAM_RING_COLORS[unit.team] ?? 0xffffff);
          mat.emissiveMap = null;
          mat.emissiveIntensity = 0.85;
          mat.color.setScalar(0.38);
        }
      });
      const reflected = new THREE.Group();
      reflected.scale.z = -1;
      reflected.position.set(-unit.pos.x, -nav.heightAt(unit.pos.x, unit.pos.z), -unit.pos.z);
      reflected.add(tower);
      holder.add(reflected, teamRing(unit.team, TOWER_RING));
      const bounds = new THREE.Box3().setFromObject(holder);
      // The tower's height above its ground: where its bolt is born and
      // its firing flash lands (src/render/structure_fire.ts).
      holder.userData.topY = bounds.max.y;
      return { holder, barY: bounds.max.y + 0.65 };
    },
  };
}
