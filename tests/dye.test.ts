import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { spellColorsOf } from '../src/render/ability_vfx';
import { paintOf } from '../src/render/dye';
import { dyeBodyMesh, dyeEffect } from '../src/render/dye_object';
import { asSignal, flatRing, telegraphZone, zoneBorder } from '../src/render/vfx/shapes';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { earnedSkinIndex } from '../src/sim/content/skins';
import type { IWorld } from '../src/world_api';

const ORANGE = 0xff7a1a;
const blue = paintOf('dain', earnedSkinIndex('dain'))!;
const colorOf = (mesh: THREE.Object3D): number =>
  ((mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex();
const ball = (color: number): THREE.Mesh =>
  new THREE.Mesh(new THREE.IcosahedronGeometry(1), new THREE.MeshBasicMaterial({ color }));

describe('an earned skin repaints', () => {
  it('every released champion, and no other skin', () => {
    for (const c of CHAMPION_LIST) {
      const index = earnedSkinIndex(c.id);
      expect(paintOf(c.id, index), c.id).not.toBeNull();
      for (let skin = 0; skin < index; skin++) expect(paintOf(c.id, skin), c.id).toBeNull();
    }
  });

  it("a spell's saturated colours, keeping white and grey", () => {
    const [r, , b] = new THREE.Color(blue.hex(ORANGE)).toArray();
    expect(b).toBeGreaterThan(r!);
    expect(blue.hex(0xffffff)).toBe(0xffffff);
    expect(blue.hex(0x808080)).toBe(0x808080);
  });
});

describe('friend and foe read as before', () => {
  it('never repaints a warning ring or a team mark, and paints what hangs beside it', () => {
    const zone = telegraphZone(3, 0xffa030, 0xff3010);
    const own = ball(ORANGE);
    zone.add(own);
    const border = zoneBorder(3, true, 0x4a7dd6);
    const mark = asSignal(new THREE.Group());
    mark.add(flatRing(0.8, 1, 0xff4040, 1, 0));
    const root = new THREE.Group();
    root.add(zone, border, mark);
    const rim = zone.userData.rim as THREE.Mesh;
    const sweep = zone.userData.sweep as THREE.Mesh;
    const before = Array.from(border.geometry.getAttribute('color').array);
    dyeEffect(root, blue);
    expect(colorOf(rim)).toBe(0xffa030);
    expect(colorOf(sweep)).toBe(0xff3010);
    expect(colorOf(mark.children[0]!)).toBe(0xff4040);
    expect(Array.from(border.geometry.getAttribute('color').array)).toEqual(before);
    expect(colorOf(own)).not.toBe(ORANGE);
  });

  it('keeps a third of the team in a painted attack, so both sides differ', () => {
    const world = {} as IWorld;
    const mine = spellColorsOf(null, world, 0x4a7dd6, undefined, blue);
    const theirs = spellColorsOf(null, world, 0xd64a4a, undefined, blue);
    expect(mine.main).not.toBe(theirs.main);
    expect(spellColorsOf(null, world, 0xd64a4a).main).toBe(0xd64a4a);
  });
});

describe("a champion's own skin that is not a human one", () => {
  const kept = (id: string, hex: number): number => {
    const paint = paintOf(id, earnedSkinIndex(id))!;
    const own = new THREE.Color(hex).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
    const out = paint.body(own.r, own.g, own.b);
    return Math.max(Math.abs(out[0] - own.r), Math.abs(out[1] - own.g), Math.abs(out[2] - own.b));
  };

  it('stays as it is, while the dark cloth of the same green is repainted', () => {
    // Nisk's skin and its light stripes, then his dark cloth.
    expect(kept('nisk', 0x5e7e36)).toBeLessThan(0.02);
    expect(kept('nisk', 0x9daf44)).toBeLessThan(0.02);
    expect(kept('nisk', 0x304327)).toBeGreaterThan(0.08);
  });
});

describe('a body painted by its vertices', () => {
  it('is painted once: the white material over them stays white', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const own = new THREE.Color(0x5e7e36);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) own.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geometry, material);
    dyeBodyMesh(mesh, paintOf('nisk', earnedSkinIndex('nisk'))!, true);
    expect(material.color.getHex()).toBe(0xffffff);
    const painted = mesh.geometry.getAttribute('color');
    expect(painted.getY(0)).toBeCloseTo(own.g, 2);
  });
});
