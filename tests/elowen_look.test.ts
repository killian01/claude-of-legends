// How the loader dresses Elowen: a face that is not seen through, cloth and
// hair that are, and a halo drawn from both sides.

import * as THREE from 'three';
import { expect, it } from 'vitest';
import { drawBothSides, toLambert } from '../src/render/champions/assets';
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';

const def = ALL_CHAMPION_VISUALS.elowen!;

function mesh(name: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial());
  m.name = name;
  return m;
}

it('draws her body whole and her hair and cloth as mist, all in one pass', () => {
  const scene = new THREE.Group().add(
    mesh('Elowen_Body'),
    mesh('Elowen_Hair'),
    mesh('Elowen_Skirt'),
  );
  toLambert(scene, def);
  const [body, hair, skirt] = scene.children.map(
    (c) => (c as THREE.Mesh).material as THREE.Material,
  );
  expect(body!.opacity).toBe(1);
  expect(hair!.opacity).toBe(0.8);
  expect(skirt!.opacity).toBe(0.8);
  // The same pass, so a hidden Elowen links no other shader.
  expect(body!.transparent).toBe(true);
});

it('draws every face of the halo from both sides', () => {
  const halo = mesh('Elowen_Halo');
  const front = Array.from(halo.geometry.getIndex()!.array);
  drawBothSides(new THREE.Group().add(halo), def.twoSidedMeshes!);
  const all = Array.from(halo.geometry.getIndex()!.array);
  expect(all).toHaveLength(front.length * 2);
  expect(all.slice(0, front.length)).toEqual(front);
  expect(all.slice(front.length, front.length + 3)).toEqual([front[2], front[1], front[0]]);
});
