// How the loader dresses Elowen: a face that is not seen through, cloth and
// hair that are, and a halo drawn from both sides.

import { readFileSync } from 'node:fs';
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

it('keeps both sides of the halo in the light body', () => {
  const file = readFileSync(`public${def.lite}`);
  const head = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + head));
  const part = json.meshes[0].primitives[0];
  const start = (accessor: { bufferView: number; byteOffset?: number }): number =>
    28 +
    head +
    (json.bufferViews[accessor.bufferView].byteOffset ?? 0) +
    (accessor.byteOffset ?? 0);
  const places = json.accessors[part.attributes.POSITION];
  const stride = json.bufferViews[places.bufferView].byteStride ?? 12;
  const faces = json.accessors[part.indices];
  const place = (i: number): string => {
    const at = start(places) + file.readUInt16LE(start(faces) + i * 2) * stride;
    return file.toString('hex', at, at + 12);
  };
  const wound = new Set<string>();
  for (let i = 0; i < faces.count; i += 3) {
    const [a, b, c] = [place(i), place(i + 1), place(i + 2)];
    for (const face of [`${a}${b}${c}`, `${b}${c}${a}`, `${c}${a}${b}`]) wound.add(face);
  }
  let turned = 0;
  for (let i = 0; i < faces.count; i += 3) {
    if (wound.has(`${place(i + 2)}${place(i + 1)}${place(i)}`)) turned++;
  }
  expect(faces.componentType).toBe(5123);
  expect(turned).toBeGreaterThan(400);
});
