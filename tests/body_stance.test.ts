// The stance of the made bodies, read from the shipped files: the pose a
// body stands in on its idle's first frame, and the fists of a body whose
// generated rig ended at the wrist (scripts/own_body.py `fists`, `settle`;
// docs/dain-model.md). A body that stands with its hands hanging open, or
// whose fingers a clip holds straight, fails here before anyone sees it.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { SABRAN_VISUAL } from '../src/render/champions/sabran';

interface Node {
  name?: string;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface Gltf {
  nodes: Node[];
  scenes: { nodes: number[] }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  animations: {
    name: string;
    channels: { sampler: number; target: { node: number; path: string } }[];
    samplers: { input: number; output: number }[];
  }[];
}

const SIZE: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

function load(url: string): { g: Gltf; bin: Buffer } {
  const buf = readFileSync(fileURLToPath(new URL(`../public${url}`, import.meta.url)));
  const len = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf;
  const binStart = 20 + len + 8;
  return { g, bin: buf.subarray(binStart) };
}

// The first value an accessor holds (float components).
function first(g: Gltf, bin: Buffer, index: number): number[] {
  const acc = g.accessors[index]!;
  const view = g.bufferViews[acc.bufferView]!;
  const at = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const n = SIZE[acc.type]!;
  return Array.from({ length: n }, (_, i) => bin.readFloatLE(at + i * 4));
}

// Every node's world position on a clip's first frame.
function poseOnFirstFrame(g: Gltf, bin: Buffer, clip: string): Map<string, THREE.Vector3> {
  const anim = g.animations.find((a) => a.name === clip);
  if (!anim) throw new Error(`no clip ${clip}`);
  const local = g.nodes.map((n) => ({
    t: new THREE.Vector3(...((n.translation ?? [0, 0, 0]) as [number, number, number])),
    r: new THREE.Quaternion(...((n.rotation ?? [0, 0, 0, 1]) as [number, number, number, number])),
    s: new THREE.Vector3(...((n.scale ?? [1, 1, 1]) as [number, number, number])),
  }));
  for (const ch of anim.channels) {
    const v = first(g, bin, anim.samplers[ch.sampler]!.output);
    const l = local[ch.target.node]!;
    if (ch.target.path === 'translation') l.t.set(v[0]!, v[1]!, v[2]!);
    if (ch.target.path === 'rotation') l.r.set(v[0]!, v[1]!, v[2]!, v[3]!);
    if (ch.target.path === 'scale') l.s.set(v[0]!, v[1]!, v[2]!);
  }
  const out = new Map<string, THREE.Vector3>();
  const walk = (i: number, parent: THREE.Matrix4) => {
    const l = local[i]!;
    const m = parent.clone().multiply(new THREE.Matrix4().compose(l.t, l.r, l.s));
    out.set(g.nodes[i]!.name ?? `${i}`, new THREE.Vector3().setFromMatrixPosition(m));
    for (const c of g.nodes[i]!.children ?? []) walk(c, m);
  };
  for (const root of g.scenes[0]!.nodes) walk(root, new THREE.Matrix4());
  return out;
}

const dain = ALL_CHAMPION_VISUALS.dain!;
const FINGERS = ['R_Hand_Finger1', 'R_Hand_Finger2', 'L_Hand_Finger1', 'L_Hand_Finger2'];

describe("Dain's stance", () => {
  const { g, bin } = load(dain.url);

  it('stands in a guard: both fists above the elbows, in front of the chest', () => {
    const p = poseOnFirstFrame(g, bin, 'Idle');
    const head = p.get('Head')!;
    const hip = p.get('Hip')!;
    for (const side of ['R', 'L']) {
      const hand = p.get(`${side}_Hand`)!;
      const elbow = p.get(`${side}_Forearm`)!;
      // Up: the fist is raised above its elbow, at the chest or higher
      // (the slack idle hung them below the hips' line plus a little).
      expect(hand.y, `${side} hand over elbow`).toBeGreaterThan(elbow.y);
      expect(hand.y, `${side} hand at the chest`).toBeGreaterThan(hip.y + (head.y - hip.y) * 0.45);
      // Forward: a body made for the game faces +Z in glTF.
      expect(hand.z, `${side} hand in front of the chest`).toBeGreaterThan(hip.z);
    }
  });

  it('carries the guard on the stride: the fists stay above the elbows', () => {
    const p = poseOnFirstFrame(g, bin, 'Walk');
    for (const side of ['R', 'L']) {
      expect(p.get(`${side}_Hand`)!.y, side).toBeGreaterThan(p.get(`${side}_Forearm`)!.y);
    }
  });

  it('closes both fists in every clip', () => {
    const names = new Map(g.nodes.map((n, i) => [n.name, i]));
    for (const f of FINGERS) expect(names.has(f), f).toBe(true);
    for (const anim of g.animations) {
      for (const f of FINGERS) {
        const ch = anim.channels.find(
          (c) => c.target.node === names.get(f) && c.target.path === 'rotation',
        );
        expect(ch, `${anim.name} keys ${f}`).toBeDefined();
        const q = first(g, bin, anim.samplers[ch!.sampler]!.output);
        // A curl of each joint past sixty degrees: w = cos(a/2).
        const angle = 2 * Math.acos(Math.min(1, Math.abs(q[3]!)));
        expect(angle, `${anim.name} ${f}`).toBeGreaterThan(Math.PI / 3);
      }
    }
  });
});

it('Sabran leans on the rod, fingers curled through every action', () => {
  const { g, bin } = load(SABRAN_VISUAL.url);
  const p = poseOnFirstFrame(g, bin, 'Idle');
  expect(p.get('Head')!.z).toBeGreaterThan(p.get('Pelvis')!.z);
  expect(p.get('Rod')!.z).toBeGreaterThan(p.get('Head')!.z);
  expect(p.get('GraveGlass')!.y).toBeGreaterThan(p.get('Head')!.y);
  for (const anim of g.animations) {
    for (let digit = 0; digit < 5; digit++) {
      const node = g.nodes.findIndex((n) => n.name === `R_Tip${digit}`);
      const ch = anim.channels.find((c) => c.target.node === node && c.target.path === 'rotation')!;
      const q = first(g, bin, anim.samplers[ch.sampler]!.output);
      expect(Math.abs(q[3]!), anim.name).toBeLessThan(0.99);
    }
  }
});
