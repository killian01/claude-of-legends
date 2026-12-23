import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  clipMs,
  gone,
  poseOf,
  readAnim,
  shardLight,
  strikeFrame,
  WALK_CYCLE_M,
  type WightAnim,
  type WightDoing,
} from '../src/render/siltwight_clips';
import { flatGeometry, markWhole, WHOLE_NEAREST } from '../src/render/siltwight_flat';
import {
  DEAD_LIGHT,
  MOURNER_SIZE,
  PLAIN_SIZE,
  SiltwightField,
  type WightModel,
  type WightShown,
} from '../src/render/siltwights';
import type { VfxSystem } from '../src/render/vfx/system';
import { FRESH_S, WightLayer } from '../src/render/wight_layer';

// The shipped file's JSON chunk and binary chunk.
function glb(path: string) {
  const bytes = readFileSync(path);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
  return { json, bin: bytes.subarray(20 + length + 8), size: bytes.length };
}

const file = glb('public/models/creatures/siltwight.glb');
const anim: WightAnim = readAnim(file.json.nodes[0].extras.siltwight);

function floats(accessor: number): number[] {
  const a = file.json.accessors[accessor];
  const view = file.json.bufferViews[a.bufferView];
  const width = a.type === 'VEC3' ? 3 : 1;
  const from = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count * width }, (_, i) => file.bin.readFloatLE(from + i * 4));
}

// One part's matrix at one frame of the whole table.
function matrix(frame: number, part: string): number[] {
  const at = (frame * anim.parts.length + anim.parts.indexOf(part)) * 12;
  return [...anim.matrices.subarray(at, at + 12)];
}

describe('the Siltwight file', () => {
  it('is one small body twice, one small picture, and every part a vertex can name', () => {
    // The rungs now share vertices across triangles. Count index triples,
    // including the earth and every part hidden on a plain instance.
    expect(file.json.meshes).toHaveLength(2);
    const faces: number[] = [];
    for (const mesh of file.json.meshes) {
      expect(mesh.primitives).toHaveLength(1);
      const prim = mesh.primitives[0];
      const index = file.json.accessors[prim.indices];
      expect(index.componentType).toBe(5123);
      const view = file.json.bufferViews[index.bufferView];
      const offset = (view.byteOffset ?? 0) + (index.byteOffset ?? 0);
      faces.push(index.count / 3);
      const info = floats(prim.attributes._WIGHT);
      const parts = new Set<number>();
      const glows = new Set<number>();
      let mourner = 0;
      let plain = 0;
      for (let i = 0; i < index.count; i += 3) {
        const owner = (k: number) => 3 * file.bin.readUInt16LE(offset + (i + k) * 2);
        const first = owner(0);
        const part = info[first]!;
        parts.add(part);
        glows.add(info[first + 1]!);
        if (info[first + 2] === 1) mourner++;
        else if (anim.parts[part] !== 'mound') plain++;
        for (const k of [1, 2]) {
          const corner = owner(k);
          expect(info.slice(corner, corner + 3)).toEqual(info.slice(first, first + 3));
        }
      }
      expect(plain).toBeGreaterThan(mesh === file.json.meshes[0] ? 1000 : 400);
      expect(mourner).toBeGreaterThan(30);
      expect([...parts].sort((a, b) => a - b)).toEqual(anim.parts.map((_, i) => i));
      expect([...glows].sort()).toEqual([0, 1, 2]);
    }
    expect(faces[0]).toBeLessThanOrEqual(1600);
    expect(faces[1]).toBeLessThanOrEqual(600);
    expect(faces[1]).toBeLessThan(faces[0]! * 0.45);
    expect(file.json.images).toHaveLength(1);
    expect(file.json.images[0].mimeType).toBe('image/jpeg');
    const view = file.json.bufferViews[file.json.images[0].bufferView];
    const start = view.byteOffset ?? 0;
    const jpeg = file.bin.subarray(start, start + view.byteLength);
    const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
    expect(sof).toBeGreaterThan(0);
    expect(jpeg.readUInt16BE(sof + 5)).toBeLessThanOrEqual(512);
    expect(jpeg.readUInt16BE(sof + 7)).toBeLessThanOrEqual(512);
    expect(file.size).toBeLessThan(360_000);
  });

  it('carries every frame of the five clips', () => {
    expect(anim.fps).toBe(24);
    expect(anim.clips).toEqual({
      climb: [0, 13],
      idle: [13, 24],
      walk: [37, 18],
      strike: [55, 14],
      crumble: [69, 32],
    });
    const total = Object.values(anim.clips).reduce((sum, [, count]) => sum + count, 0);
    expect(total).toBe(anim.frames);
    expect(anim.matrices).toHaveLength(anim.frames * anim.parts.length * 12);
    // The climb and the strike take about half a second.
    expect(clipMs(anim, 'climb')).toBe(500);
    expect(clipMs(anim, 'strike')).toBeGreaterThan(400);
    expect(clipMs(anim, 'strike')).toBeLessThan(700);
  });

  it('plants both soles, leads with one hand and lifts before the blow on both rungs', () => {
    const [rise] = anim.clips.climb;
    const [strike] = anim.clips.strike;
    const [walk, steps] = anim.clips.walk;
    for (const mesh of file.json.meshes) {
      const attributes = mesh.primitives[0].attributes;
      const pos = floats(attributes.POSITION);
      const info = floats(attributes._WIGHT);
      function posed(part: string, frame: number, match = false): THREE.Box3 {
        const first = Math.floor(frame);
        const next = matrix(Math.ceil(frame), part);
        const m = matrix(first, part).map((v, i) => v + (next[i]! - v) * (frame - first));
        const box = new THREE.Box3();
        for (let i = 0; i < pos.length; i += 3) {
          if (anim.parts[info[i]!] !== part) continue;
          const row = (j: number) =>
            m[j]! * pos[i]! + m[j + 1]! * pos[i + 1]! + m[j + 2]! * pos[i + 2]! + m[j + 3]!;
          const v = new THREE.Vector3(row(0), row(4), row(8));
          if (match) v.applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan2(40, 24));
          box.expandByPoint(v);
        }
        expect(box.isEmpty()).toBe(false);
        return box;
      }
      expect(posed('hand_l', rise + 1).max.y).toBeGreaterThan(0.1);
      expect(posed('head', rise + 1).max.y).toBeLessThan(0);
      expect(posed('head', rise + 4).min.y).toBeGreaterThan(0);
      expect(posed('pelvis', rise + 4).max.y).toBeLessThan(0);
      for (const side of ['l', 'r']) {
        const hand = `hand_${side}`;
        expect(posed(hand, strike + 4).max.y).toBeGreaterThan(
          posed('head', strike + 4).max.y + 0.15,
        );
        // At the match angle a hand reaching forward can hide the lift.
        expect(posed(hand, strike + 4, true).max.y).toBeGreaterThan(
          posed('head', strike + 4, true).max.y + 0.075,
        );
        const hit = posed(hand, strike + 6.5);
        expect(hit.max.y).toBeLessThan(0.8);
        expect(hit.max.z * PLAIN_SIZE.wide).toBeGreaterThan(0.9);
        const foot = `foot_${side}`;
        const start = side === 'l' ? 0 : steps / 2;
        const first = posed(foot, walk + start).min.z;
        for (let i = 0; i < steps; i++) {
          const sole = posed(foot, walk + ((start + i) % steps));
          expect(sole.min.y).toBeGreaterThanOrEqual(-0.001);
          if (i <= steps / 2) {
            expect(sole.min.y).toBeCloseTo(0, 3);
            expect((first - sole.min.z) * PLAIN_SIZE.wide).toBeCloseTo(
              (i * WALK_CYCLE_M) / steps,
              3,
            );
          }
        }
      }
      for (const part of anim.parts) {
        if (part !== 'mound') {
          // The same matrices settle both meshes. Keep the two contact
          // surfaces within a fraction of a pixel before the sink.
          const floor = posed(part, anim.clips.crumble[0] + 22).min.y;
          expect(floor, part).toBeGreaterThanOrEqual(-0.001);
          expect(floor, part).toBeLessThan(0.02);
        }
        expect(posed(part, anim.frames - 1).max.y).toBeLessThan(0);
      }
    }
  });

  it('starts its climb under the ground and ends it standing, the earth gone', () => {
    const [start, count] = anim.clips.climb;
    // The hips' matrix moves their pivot: its height is how far they are sunk.
    expect(matrix(start, 'pelvis')[7]).toBeLessThan(-1);
    expect(Math.abs(matrix(start + count - 1, 'pelvis')[7] as number)).toBeLessThan(0.05);
    expect(matrix(start + 3, 'mound')[0]).toBeGreaterThan(0.5);
    expect(matrix(anim.clips.idle[0], 'mound')[0]).toBe(0);
    expect(matrix(anim.clips.walk[0], 'mound')[0]).toBe(0);
  });
});

const still: WightDoing = {
  roseAt: null,
  strikeAt: null,
  windupMs: 0,
  diedAt: null,
  moving: false,
  walked: 0,
  seed: 0,
};

describe('which frame a Siltwight shows', () => {
  it('climbs when it has just broken out, then stands, walks and strikes', () => {
    expect(poseOf(anim, { ...still, roseAt: 1000 }, 1000).clip).toBe('climb');
    expect(poseOf(anim, { ...still, roseAt: 1000 }, 1499).clip).toBe('climb');
    expect(poseOf(anim, { ...still, roseAt: 1000 }, 1600).clip).toBe('idle');
    expect(poseOf(anim, { ...still, moving: true }, 0).clip).toBe('walk');
    expect(poseOf(anim, { ...still, strikeAt: 1000, windupMs: 300 }, 1100).clip).toBe('strike');
    expect(poseOf(anim, { ...still, strikeAt: 1000, windupMs: 300 }, 2000).clip).toBe('idle');
  });

  it('lands its blow on the beat the sim gave, whatever the windup', () => {
    const contact = (anim.clips.strike[1] - 1) / 2;
    for (const windup of [120, 300, 700]) {
      expect(strikeFrame(anim, windup, windup)).toBeCloseTo(contact);
      expect(strikeFrame(anim, windup / 2, windup)).toBeCloseTo(contact / 2);
    }
  });

  it('keeps inside its clips, loops included', () => {
    for (let now = 0; now < 5000; now += 37) {
      for (const [clip, doing] of [
        ['walk', { ...still, moving: true, walked: now / 300, seed: 0.73 }],
        ['idle', { ...still, seed: 0.91 }],
      ] as const) {
        const pose = poseOf(anim, doing, now);
        const [start, count] = anim.clips[clip];
        for (const frame of [pose.a, pose.b]) {
          expect(frame).toBeGreaterThanOrEqual(start);
          expect(frame).toBeLessThan(start + count);
        }
      }
    }
  });

  it('falls apart when struck down, its light going out, then is gone', () => {
    const dead = { ...still, diedAt: 1000, moving: true, roseAt: 990 };
    expect(poseOf(anim, dead, 1000).clip).toBe('crumble');
    expect(poseOf(anim, dead, 9000).a).toBe(anim.frames - 1);
    expect(shardLight(anim, 1000, 1100)).toBe(1);
    expect(shardLight(anim, 1000, 1000 + clipMs(anim, 'crumble'))).toBe(0);
    expect(gone(anim, 1000, 1100)).toBe(false);
    expect(gone(anim, 1000, 1000 + clipMs(anim, 'crumble'))).toBe(true);
  });
});

function standIn(): WightModel {
  const geometry = new THREE.BoxGeometry(0.5, 1, 0.5);
  geometry.setAttribute(
    'wPart',
    new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3),
  );
  return { geometry, map: null, anim };
}

const at = (x: number): WightShown => ({
  x,
  y: 0,
  z: 2,
  yaw: 0,
  mourner: false,
  look: 0,
  moving: false,
  speed: 0,
  dtMs: 16,
  bar: null,
});

const meshes = (field: SiltwightField) => field.root.children as THREE.InstancedMesh[];

describe('the field of the dead', () => {
  it('draws every wight of both sides in one call, a second for their light', () => {
    const field = new SiltwightField(standIn());
    for (let i = 0; i < 40; i++) field.show(i, { ...at(i), look: i % 2 ? 1 : 0 }, false, 100);
    field.draw(100);
    const [body, halo, bars] = meshes(field);
    // The fourth holds the flat cut-outs, none on this screen.
    expect(meshes(field)).toHaveLength(4);
    expect(meshes(field)[3]?.visible).toBe(false);
    expect(body?.count).toBe(40);
    expect(halo?.count).toBe(40);
    // Nobody hurt: the third call is not made.
    expect(bars?.visible).toBe(false);
  });

  it('keeps the same plant speed for different sizes and for a Mourner', () => {
    const field = new SiltwightField(standIn());
    const body = meshes(field)[0]!;
    const phases = (t: number) => {
      for (let i = 0; i < 4; i++)
        field.show(i, { ...at(i), mourner: i >= 2, moving: true, speed: 3.6, dtMs: t }, false, t);
      field.draw(t);
      const frames = body.geometry.getAttribute('wFrames');
      return Array.from({ length: 4 }, (_, i) => frames.getX(i) + frames.getZ(i));
    };
    const start = phases(0);
    const [, count] = anim.clips.walk;
    phases(50).forEach((frame, i) => {
      const m = new THREE.Matrix4();
      body.getMatrixAt(i, m);
      const scale = new THREE.Vector3().setFromMatrixScale(m);
      const turns = ((frame - start[i]! + count) % count) / count;
      expect((turns * WALK_CYCLE_M * scale.z) / PLAIN_SIZE.wide).toBeCloseTo(3.6 * 0.05, 4);
    });
    field.dispose();
  });

  it('keeps the headstone and the second team light on one distant card', () => {
    const card = flatGeometry();
    const points = card.getAttribute('position');
    const flags = new Set(Array.from({ length: points.count }, (_, i) => points.getZ(i)));
    expect([...flags].sort()).toEqual([0, 1, 2, 3]);
    expect(points.count / 3).toBeLessThan(50);
    card.dispose();
  });

  it('on a low rung, draws the nearest 24 whole and the rest as flat cut-outs', () => {
    const field = new SiltwightField(standIn());
    for (let i = 0; i < 40; i++) field.show(i, at(i), false, 100);
    field.focus = { x: 0, z: 2 };
    field.draw(100);
    const [body, halo, , flat] = meshes(field);
    expect(body?.count).toBe(WHOLE_NEAREST);
    expect(flat?.count).toBe(40 - WHOLE_NEAREST);
    // Every one of them keeps its light.
    expect(halo?.count).toBe(40);
    // The whole ones are those near the view: the wights stand a meter apart
    // from x 0 on.
    const m = new THREE.Matrix4();
    const where = new THREE.Vector3();
    for (let i = 0; i < 40 - WHOLE_NEAREST; i++) {
      flat?.getMatrixAt(i, m);
      expect(where.setFromMatrixPosition(m).x).toBeGreaterThanOrEqual(WHOLE_NEAREST);
    }
    field.focus = null;
    field.draw(116);
    expect(body?.count).toBe(40);
    expect(flat?.visible).toBe(false);
  });

  it('keeps one already whole until another is well nearer', () => {
    const dead = [
      { x: 10, z: 0, whole: true },
      { x: 9.8, z: 0, whole: false },
    ];
    markWhole(dead, { x: 0, z: 0 }, 1);
    expect(dead.map((w) => w.whole)).toEqual([true, false]);
    dead[1]!.x = 6;
    markWhole(dead, { x: 0, z: 0 }, 1);
    expect(dead.map((w) => w.whole)).toEqual([false, true]);
  });

  it('shows the warm-up the whole body and the cut-out alike', () => {
    const field = new SiltwightField(standIn());
    field.sample(100);
    for (const mesh of meshes(field)) expect(mesh.visible).toBe(true);
  });

  it('draws a Mourner half as large again, with its own parts', () => {
    const field = new SiltwightField(standIn());
    field.show(1, at(0), false, 0);
    field.show(2, { ...at(3), mourner: true, bar: { fill: 0.5, color: 0xff0000 } }, false, 0);
    field.draw(0);
    const [body, , bars] = meshes(field);
    const m = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    const heights = [0, 1].map((i) => {
      body?.getMatrixAt(i, m);
      m.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
      return scale.y;
    });
    expect(MOURNER_SIZE.tall / PLAIN_SIZE.tall).toBeCloseTo(1.5);
    expect((heights[1] as number) / (heights[0] as number)).toBeGreaterThan(1.3);
    const frames = body?.geometry.getAttribute('wFrames');
    expect([frames?.getW(0), frames?.getW(1)]).toEqual([0, 1]);
    expect(bars?.count).toBe(1);
  });

  it('throws up earth once as one climbs, and keeps a fallen one till it has sunk', () => {
    const rose: number[] = [];
    const broke: number[] = [];
    const field = new SiltwightField(standIn(), {
      rose: (x) => rose.push(x),
      broke: (x) => broke.push(x),
    });
    field.show(1, at(1), true, 0);
    field.show(1, at(1), true, 16);
    field.show(2, at(2), false, 0);
    expect(rose).toEqual([1]);
    field.die(1, 100);
    field.die(1, 120);
    expect(broke).toEqual([1]);
    field.draw(200);
    expect(meshes(field)[0]?.count).toBe(2);
    field.draw(100 + clipMs(anim, 'crumble'));
    expect(meshes(field)[0]?.count).toBe(1);
  });

  it('draws nothing of one gone from sight, and no light once a shard is dark', () => {
    const field = new SiltwightField(standIn());
    field.show(1, at(1), false, 0);
    field.drop(1);
    field.draw(16);
    expect(meshes(field)[0]?.visible).toBe(false);
    field.show(2, at(2), false, 0);
    field.die(2, 0);
    field.draw(clipMs(anim, 'crumble') - 1);
    expect(meshes(field)[0]?.count).toBe(1);
    expect(meshes(field)[1]?.count).toBe(0);
  });
});

describe('the dead in the match', () => {
  // Effects that only count what was thrown up.
  function fx() {
    const thrown: number[] = [];
    const stub = {
      debris: { burst: (x: number) => thrown.push(x) },
      smokePuffs: () => undefined,
    } as unknown as VfxSystem;
    return { stub, thrown };
  }
  const seen = { hp: 100, maxHp: 100, mourner: false, bornAt: 10 };
  const place = { x: 3, y: 0, z: 1, yaw: 0, moving: false, speed: 0, dtMs: 16 };

  it('climbs out only when it has just risen, and shows health once hurt', () => {
    const scene = new THREE.Group();
    const { stub, thrown } = fx();
    const layer = new WightLayer(scene, stub, standIn);
    layer.place(1, seen, place, 0, 0xffffff, 10 + FRESH_S + 1, 0);
    expect(thrown).toHaveLength(0);
    layer.place(2, { ...seen, hp: 40 }, place, 1, 0xffffff, 10.1, 0);
    expect(thrown.length).toBeGreaterThan(0);
    layer.draw(16);
    const [body, , bars] = scene.children[0]!.children as THREE.InstancedMesh[];
    expect(body?.count).toBe(2);
    expect(bars?.count).toBe(1);
  });

  it("takes the light of its master's earned skin on the viewer's side, never on a foe's", () => {
    const scene = new THREE.Group();
    const layer = new WightLayer(scene, fx().stub, standIn);
    layer.place(1, seen, { ...place, light: 0x123456 }, 0, 0xffffff, 20, 0);
    layer.place(2, seen, { ...place, light: 0x123456 }, 1, 0xffffff, 20, 0);
    layer.draw(16);
    const body = scene.children[0]!.children[0] as THREE.InstancedMesh;
    const glow = body.geometry.getAttribute('wGlow');
    const of = (i: number) => new THREE.Color(glow.getX(i), glow.getY(i), glow.getZ(i)).getHex();
    expect([of(0), of(1)]).toEqual([0x123456, DEAD_LIGHT[1]]);
  });

  it('falls apart when struck down, and only leaves the picture when lost from sight', () => {
    const scene = new THREE.Group();
    const layer = new WightLayer(scene, fx().stub, standIn);
    layer.place(1, seen, place, 0, 0xffffff, 20, 0);
    layer.place(2, seen, place, 0, 0xffffff, 20, 0);
    layer.remove(1, true, 100);
    layer.remove(2, false, 100);
    layer.draw(116);
    expect(layer.standing).toBe(0);
    expect((scene.children[0]!.children[0] as THREE.InstancedMesh).count).toBe(1);
  });

  it('draws nothing while its model is on the way', () => {
    const scene = new THREE.Group();
    const layer = new WightLayer(scene, fx().stub, () => null);
    layer.place(1, seen, place, 0, 0xffffff, 10, 0);
    layer.draw(16);
    expect(scene.children).toHaveLength(0);
  });
});
