// The Star Orchard's light rung (src/render/orchard/light_rung.ts): the
// ironwork and the trees drawn on fewer triangles once the dial turns the
// shadows off, on the files the game ships.

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IRON_SLACK,
  type LightRungHost,
  lightPieces,
  OrchardLightRung,
  TREE_SLACK,
} from '../src/render/orchard/light_rung';

async function shipped(file: string): Promise<THREE.Group> {
  const bytes = readFileSync(`src/render/orchard/${file}.glb`);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return (await loader.parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
}

const meshes = (root: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) found.push(o);
  });
  return found;
};

const triangles = (root: THREE.Object3D): number =>
  meshes(root).reduce(
    (n, m) => n + (m.geometry.index!.count / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1),
    0,
  );

// The page's turns, taken by hand; the clock says every slice is spent.
function byHand() {
  const turns: (() => void)[] = [];
  let clock = 0;
  const host: LightRungHost = {
    load: async () => {
      await MeshoptSimplifier.ready;
      return MeshoptSimplifier;
    },
    later: (run) => void turns.push(run),
    now: () => (clock += 1000),
  };
  const finish = async () => {
    await vi.waitFor(() => expect(turns.length).toBeGreaterThan(0));
    while (turns.length) turns.shift()!();
  };
  return { host, turns, finish };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the Star Orchard's light rung", () => {
  it.each([
    ['railings', IRON_SLACK, 0.55],
    ['cedars', TREE_SLACK, 0.6],
  ] as const)(
    'draws the %s on far fewer triangles, and gives the full ones back',
    async (file, slack, share) => {
      const root = await shipped(file);
      const full = meshes(root).map((m) => m.geometry);
      const before = triangles(root);
      const { host, finish } = byHand();
      const rung = new OrchardLightRung(lightPieces(root, slack), host);
      rung.set(true);
      await finish();
      expect(triangles(root)).toBeLessThan(before * share);
      for (const [i, mesh] of meshes(root).entries()) {
        // The same attributes, so the same program and the same buffers.
        expect(mesh.geometry.attributes).toEqual(full[i]!.attributes);
        for (const [name, attribute] of Object.entries(full[i]!.attributes)) {
          expect(mesh.geometry.getAttribute(name)).toBe(attribute);
        }
      }
      rung.set(false);
      expect(meshes(root).map((m) => m.geometry)).toEqual(full);
      expect(triangles(root)).toBe(before);
      // The light ones are kept: the next step down has them at once.
      rung.set(true);
      expect(triangles(root)).toBeLessThan(before * share);
    },
  );

  it('keeps every piece as large as it stood, and the glass of the lanterns', async () => {
    const root = await shipped('railings');
    const size = (m: THREE.Mesh) => {
      const box = new THREE.Box3();
      const p = m.geometry.getAttribute('position');
      const at = new THREE.Vector3();
      for (const i of m.geometry.index!.array) box.expandByPoint(at.fromBufferAttribute(p, i));
      return box;
    };
    const pieces = lightPieces(root, IRON_SLACK);
    const full = pieces.map((p) => p.mesh.geometry);
    const before = pieces.map((p) => size(p.mesh));
    const { host, finish } = byHand();
    new OrchardLightRung(pieces, host).set(true);
    await finish();
    expect(pieces.filter((p, i) => p.mesh.geometry !== full[i]).length).toBeGreaterThan(50);
    for (const [i, { mesh, slack }] of pieces.entries()) {
      // What is in view is told by the full piece's bounds.
      expect(mesh.geometry.boundingSphere).toEqual(full[i]!.boundingSphere);
      const now = size(mesh);
      expect(now.min.distanceTo(before[i]!.min), mesh.name).toBeLessThan(slack.shape * 3);
      expect(now.max.distanceTo(before[i]!.max), mesh.name).toBeLessThan(slack.shape * 3);
    }
    const lantern = root.getObjectByName('Balustrade_Fer_Lantern') as THREE.InstancedMesh;
    const paint = lantern.geometry.getAttribute('color');
    const lit = [...lantern.geometry.index!.array].filter(
      (i) => paint.getX(i) > 0.95 && paint.getZ(i) < 0.09,
    );
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.length).toBeLessThan(lantern.geometry.index!.count / 2);
  });

  it("never shows a wall's gilt panel through the cloth hung on it", async () => {
    // What the play camera sees of the walls' tiles, full and light: the blue
    // cloth hangs a few centimeters before a gilt panel.
    const root = await shipped('bastions');
    const tiles = lightPieces(root, IRON_SLACK).filter((p) => p.mesh.name.startsWith('Bastion_'));
    expect(tiles.length).toBeGreaterThan(20);
    root.updateMatrixWorld(true);
    const from = new THREE.Vector3(0, 40, 24).normalize();
    const ray = new THREE.Raycaster();
    const seen = () => {
      const paints: (string | null)[] = [];
      for (const { mesh } of tiles) {
        (mesh.material as THREE.Material).side = THREE.DoubleSide;
        const box = new THREE.Box3().setFromBufferAttribute(
          mesh.geometry.getAttribute('position') as THREE.BufferAttribute,
        );
        box.applyMatrix4(mesh.matrixWorld);
        const color = mesh.geometry.getAttribute('color');
        for (let i = 0; i < 100; i++) {
          const at = new THREE.Vector3(((i % 10) + 0.5) / 10, 0.5, (Math.floor(i / 10) + 0.5) / 10);
          at.multiply(box.getSize(new THREE.Vector3())).add(box.min);
          ray.set(at.addScaledVector(from, 60), from.clone().negate());
          const face = ray.intersectObject(mesh, false)[0]?.face;
          const warm = face && color.getX(face.a) > color.getZ(face.a) * 1.5;
          paints.push(face ? (warm ? 'warm' : 'cold') : null);
        }
      }
      return paints;
    };
    const full = tiles.map((p) => p.mesh.geometry);
    const before = seen();
    const { host, finish } = byHand();
    new OrchardLightRung(tiles, host).set(true);
    await finish();
    expect(tiles.filter((p, i) => p.mesh.geometry !== full[i]).length).toBeGreaterThan(20);
    const after = seen();
    const both = before.map((p, i) => [p, after[i]]).filter(([a, b]) => a && b);
    expect(both.length).toBeGreaterThan(500);
    const turned = both.filter(([a, b]) => a === 'cold' && b === 'warm').length;
    expect(turned / both.length).toBeLessThan(0.01);
  });

  it('works one piece a turn, stops when the dial steps back up and goes on after', async () => {
    const root = await shipped('cedars');
    const full = meshes(root).map((m) => m.geometry);
    const changed = () => meshes(root).filter((m, i) => m.geometry !== full[i]).length;
    const { host, turns, finish } = byHand();
    const rung = new OrchardLightRung(lightPieces(root, TREE_SLACK), host);
    rung.set(true);
    await vi.waitFor(() => expect(turns).toHaveLength(1));
    expect(changed()).toBe(1);
    rung.set(false);
    turns.shift()!();
    expect([changed(), turns.length]).toEqual([0, 0]);
    rung.set(true);
    expect(changed()).toBe(1);
    await finish();
    expect(changed()).toBeGreaterThan(5);
  });

  it('stops for good when the match ends in the middle of the work', async () => {
    const root = await shipped('cedars');
    const full = meshes(root).map((m) => m.geometry);
    const { host, turns } = byHand();
    const rung = new OrchardLightRung(lightPieces(root, TREE_SLACK), host);
    rung.set(true);
    await vi.waitFor(() => expect(turns).toHaveLength(1));
    rung.dispose();
    rung.set(true);
    turns.shift()!();
    expect(turns).toHaveLength(0);
    expect(meshes(root).map((m) => m.geometry)).toEqual(full);
  });

  it('keeps one piece full when it cannot be made lighter, and makes the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = await shipped('cedars');
    const full = meshes(root).map((m) => m.geometry);
    const { host, finish } = byHand();
    const load = async () => {
      const real = await host.load();
      const simplifyWithAttributes = vi
        .fn(real.simplifyWithAttributes)
        .mockImplementationOnce(() => {
          throw new Error('out of memory');
        });
      return { ...real, simplifyWithAttributes };
    };
    new OrchardLightRung(lightPieces(root, TREE_SLACK), { ...host, load }).set(true);
    await finish();
    expect(warn).toHaveBeenCalledOnce();
    const changed = meshes(root).filter((m, i) => m.geometry !== full[i]).length;
    expect(changed).toBeGreaterThan(4);
    expect(meshes(root)[0]!.geometry).toBe(full[0]);
  });

  it('keeps the full pieces when the simplifier does not load, and frees the light ones after a match', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = await shipped('cedars');
    const full = meshes(root).map((m) => m.geometry);
    const { host, turns, finish } = byHand();
    const load = vi.fn(host.load).mockRejectedValueOnce(new Error('offline'));
    const rung = new OrchardLightRung(lightPieces(root, TREE_SLACK), { ...host, load });
    rung.set(true);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    expect(meshes(root).map((m) => m.geometry)).toEqual(full);
    // Asked again at the next step down.
    rung.set(false);
    rung.set(true);
    await finish();
    const light = meshes(root).map((m) => m.geometry);
    const disposed = light
      .filter((g, i) => g !== full[i])
      .map((g) => {
        const spy = vi.fn();
        g.addEventListener('dispose', spy);
        return spy;
      });
    expect(disposed.length).toBeGreaterThan(5);
    rung.dispose();
    for (const spy of disposed) expect(spy).toHaveBeenCalledOnce();
    expect(meshes(root).map((m) => m.geometry)).toEqual(full);
    rung.set(true);
    expect(turns).toHaveLength(0);
  });
});
