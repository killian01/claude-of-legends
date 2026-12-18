// Blender-authored camp markers and exposed banks. The asset uses the
// unshifted frame of the scenery. Camp positions come from the match.
import * as THREE from 'three';
import type { CampSpot } from '../../sim/content/map';
import { ORCHARD_MARGIN } from '../../sim/content/orchard_courts';
import landmarks from '../figures/landmarks.json';
import { readFigure } from '../figures/mesh';
import type { GroundHeight } from '../terrain';
import { bankTransform } from './surfaces';

export function addLandmarks(
  scenery: THREE.Group,
  camps: readonly CampSpot[],
  heightAt: GroundHeight,
) {
  function batch(name: keyof typeof landmarks.models, count: number, material: THREE.Material) {
    const { geo } = readFigure(landmarks.models[name], landmarks.palette, 0);
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.name = name;
    mesh.receiveShadow = true;
    scenery.add(mesh);
    return mesh;
  }
  const matrix = new THREE.Matrix4();
  const rock = new THREE.MeshStandardMaterial({
    name: 'Hanging shale',
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const banks = ['bank0', 'bank1', 'bank2'] as const;
  for (const [index, name] of banks.entries()) {
    const sites = landmarks.banks.filter((_, i) => i % banks.length === index);
    const mesh = batch(name, sites.length, rock);
    for (const [i, site] of sites.entries()) {
      mesh.setMatrixAt(i, bankTransform(matrix, site));
    }
  }
  const bronze = new THREE.MeshStandardMaterial({
    name: 'Camp seals',
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  for (const kind of new Set(camps.map((camp) => camp.kind))) {
    const sites = camps.filter((camp) => camp.kind === kind);
    const mesh = batch(kind, sites.length, bronze);
    for (const [i, { x, z }] of sites.entries()) {
      matrix.makeRotationY(kind === 'brackenlings' ? 0.32 : kind === 'spinecrest' ? -0.7 : 0);
      mesh.setMatrixAt(
        i,
        matrix.setPosition(x - ORCHARD_MARGIN, heightAt(x, z), ORCHARD_MARGIN - z),
      );
    }
  }
}
