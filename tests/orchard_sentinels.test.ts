import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { starOrchard } from '../server/star_orchard';
import { orchardSim } from '../src/net/replay';
import { engrave } from '../src/render/orchard/paving';
import { moveCourts } from '../src/render/orchard/surfaces';
import { buildSentinels } from '../src/render/orchard/towers';
import { crownHeight } from '../src/render/structure_fire';
import { courtOffset, nexusOffset, ORCHARD_MARGIN } from '../src/sim/content/orchard_courts';

function models(viewerTeam = 0) {
  const sim = orchardSim(starOrchard(), 7);
  const terrain = new THREE.Group();
  const figures = buildSentinels(sim.map.towers, terrain, () => 1.63, viewerTeam);
  const draw = (kind: 'tower' | 'sanctum') =>
    [...sim.units.values()]
      .filter((unit) => unit.kind === kind)
      .map((unit) => {
        const { holder, barY } = figures.structure(unit, new THREE.Mesh());
        const body = holder.children[0] as THREE.Mesh;
        const gem = holder.children[1] as THREE.Mesh;
        return { unit, holder, body, gem, barY };
      });
  return { draw, terrain, figures };
}

describe('Orchard defences and spawn terrace', () => {
  it('swaps crystal colors by allegiance without moving either base', () => {
    const home = models(0);
    const away = models(1);
    for (const kind of ['tower', 'sanctum'] as const) {
      const original = home.draw(kind);
      const other = away.draw(kind);
      const colors = (gem: THREE.Mesh) => gem.geometry.getAttribute('color').array;
      for (const team of [0, 1]) {
        const first = original.find((t) => t.unit.team === team)!;
        const opposite = original.find(
          (t) => t.unit.team !== team && t.body.name === first.body.name,
        )!;
        const next = other.find((t) => t.unit.id === first.unit.id)!;
        expect(next.unit.pos).toEqual(first.unit.pos);
        expect(colors(next.gem)).toEqual(colors(opposite.gem));
        expect(colors(next.gem)).not.toEqual(colors(first.gem));
      }
    }
  });

  it('mates 22 permanent plinths to their live towers and fires from inside each crown', () => {
    const { draw, terrain, figures } = models();
    const towers = draw('tower');
    expect(towers).toHaveLength(22);
    expect(terrain.children).toHaveLength(22);
    for (const [design, count] of [
      ['spire', 12],
      ['astrolabe', 6],
      ['portico', 4],
    ] as const) {
      const sites = towers.filter((t) => t.body.name === design);
      expect(sites).toHaveLength(count);
      const a = sites[0]!;
      const b = sites.find((t) => t !== a && a.unit.team === t.unit.team)!;
      expect(a.body.geometry).toBe(b.body.geometry);
      expect(a.body.material).not.toBe(b.body.material);
      expect(a.body.userData.sharedGeo).toBe(true);
    }
    for (const { unit, holder, body, gem, barY } of towers) {
      const site = terrain.children.find(
        (p) => p.position.x === unit.pos.x && p.position.z === -unit.pos.z,
      );
      expect(site?.name).toBe(`${body.name}Base`);
      expect(site?.position.y).toBe(1.63);
      expect(body.name === 'portico').toBe(unit.structure?.lane === 'sanctum');
      const tip = holder.userData.topY;
      expect(tip).toBeCloseTo(10.327, 3);
      expect(barY).toBeGreaterThan(tip);
      const crystal = new THREE.Box3().setFromObject(gem);
      expect(crystal.containsPoint(new THREE.Vector3(0, crownHeight(tip), 0))).toBe(true);
    }
    const disposed = vi.fn();
    towers[0]!.body.geometry.addEventListener('dispose', disposed);
    figures.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it('turns only the team crystal and gives neither Sanctum a weapon', () => {
    const { draw, figures } = models();
    const homes = draw('sanctum');
    expect(homes).toHaveLength(2);
    for (const { holder, gem, barY } of homes) {
      expect(holder.userData.topY).toBeUndefined();
      expect(holder.userData.spinners).toHaveLength(1);
      expect(holder.userData.spinners[0]).toBe(gem);
      const box = new THREE.Box3().setFromObject(gem);
      expect(box.max.y).toBeGreaterThan(6);
      expect(barY).toBeGreaterThan(box.max.y);
    }
    const colors = homes.map((h) => h.gem.geometry.getAttribute('color').array);
    expect(colors[0]).not.toEqual(colors[1]);
    figures.dispose();
  });

  it('matches the two Blender decks and spawn engravings to their navigation grid', async () => {
    const { map } = starOrchard();
    const file = readFileSync('src/render/orchard/bastions.glb');
    const { scene } = await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(Uint8Array.from(file).buffer, '');
    scene.updateMatrixWorld(true);
    for (const home of map.sanctums) {
      const team = home.team;
      const d = courtOffset(team),
        n = nexusOffset(team);
      const front = new THREE.Vector3(
        home.x - n.x - ORCHARD_MARGIN,
        1.63,
        -home.z + n.z + ORCHARD_MARGIN,
      );
      const group = new THREE.Group(),
        shell = new THREE.Group(),
        shrine = new THREE.Group();
      shell.name = `09_|_SANCTUM_|_croissant_${team + 1}`;
      shell.position.copy(front);
      shrine.name = 'SANCTUM_ASTRAL_1';
      group.add(shell, shrine);
      moveCourts(group, courtOffset, nexusOffset);
      expect(group.children).toHaveLength(1);
      expect(shell.position.x + ORCHARD_MARGIN).toBeCloseTo(home.x);
      expect(-shell.position.z + ORCHARD_MARGIN).toBeCloseTo(home.z);
      // The water shader folds eight evenly spaced streams around the
      // local origin. Mesh compression must preserve it and both lips.
      const water = scene.getObjectByName(`Spring_${team}`) as THREE.Mesh;
      const centre = water.getWorldPosition(new THREE.Vector3());
      expect(centre.x).toBeCloseTo(front.x + d.x, 3);
      expect(centre.z).toBeCloseTo(front.z - d.z, 3);
      const streams = water.geometry.getAttribute('position');
      const aboveLip = new Set<number>();
      for (let i = 0; i < streams.count; i++) {
        const v = new THREE.Vector3()
          .fromBufferAttribute(streams, i)
          .applyMatrix4(water.matrixWorld);
        const x = v.x - centre.x,
          z = v.z - centre.z;
        const r = Math.hypot(x, z);
        if (r < 1.24 || r > 1.43) continue;
        if (v.y <= 3.81) throw Error('A stream intersects the upper bowl');
        aboveLip.add(Math.floor((Math.atan2(z, x) * 4) / Math.PI));
      }
      expect(aboveLip.size).toBe(8);
      const deck = scene.getObjectByName(`Esplanade_${team}`) as THREE.Mesh;
      const p = deck.geometry.getAttribute('position');
      const vertices = Array.from({ length: p.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(deck.matrixWorld),
      );
      const axis = new THREE.Vector3(d.x, 0, -d.z).normalize();
      const depth = vertices.map((v) => v.clone().sub(front).dot(axis));
      const width = vertices.map((v) =>
        v
          .clone()
          .sub(front)
          .dot(new THREE.Vector3(-axis.z, 0, axis.x)),
      );
      expect(Math.min(...depth)).toBeCloseTo(-17.8, 2);
      expect(Math.max(...depth) - Math.min(...depth)).toBeGreaterThan(2 * 39.29);
      expect(Math.max(...width) - Math.min(...width)).toBeCloseTo(51.6, 2);
      expect(vertices.every((v) => Math.abs(v.y - 1.63) < 0.001)).toBe(true);
      const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
      const spawns = map.spawns?.map((s) => ({
        ...s,
        x: s.x - ORCHARD_MARGIN,
        z: s.z - ORCHARD_MARGIN,
      }));
      for (const viewer of [0, 1]) {
        const slot = team === viewer ? 0 : 1;
        const pattern = engrave(geometry, `Limestone Esplanade_${team}`, spawns, viewer);
        expect(pattern?.shape).toBe('court');
        expect(pattern?.courtSide).toBe(slot);
        expect(pattern?.dial?.x).toBeCloseTo(front.x + d.x / 2, 2);
        const seats = engrave(
          geometry,
          `web_floor_${team ? 213 : 208} gradins concentriques`,
          spawns,
          viewer,
        )?.seats;
        expect(seats?.map((v) => v.toArray())).toEqual(
          spawns?.filter((s) => s.team === team).map((s) => [s.x, s.z, slot]),
        );
      }
    }
  });
});
