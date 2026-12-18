// Meshes baked by scripts/orchard/duel.py. Geometry survives across casts.
import * as THREE from 'three';
import data from './duel.json';
import { readFigure } from './mesh';

type Shape = keyof typeof data.models;
const pool = new Map<Shape, THREE.BufferGeometry>();
export function figure(shape: Shape, tint = 0xffffff) {
  let geometry = pool.get(shape);
  if (!geometry) {
    geometry = readFigure(data.models[shape], data.palette, 0).geo;
    pool.set(shape, geometry);
  }
  const material = new THREE.MeshBasicMaterial({
    color: tint,
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = shape;
  mesh.userData.sharedGeo = true;
  mesh.userData.stretch = false;
  mesh.renderOrder = 5;
  mesh.rotation.order = 'YXZ';
  return mesh;
}
export type Figure = ReturnType<typeof figure>;

export function instances(name: Shape, capacity: number) {
  const source = figure(name);
  const batch = new THREE.InstancedMesh(source.geometry, source.material, capacity);
  batch.name = name;
  batch.count = 0;
  batch.frustumCulled = false;
  batch.userData.sharedGeo = true;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  batch.renderOrder = 6;
  return batch;
}
