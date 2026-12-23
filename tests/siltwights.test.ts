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
  type WightAnim,
  type WightDoing,
} from '../src/render/siltwight_clips';
import { markWhole, WHOLE_NEAREST } from '../src/render/siltwight_flat';
import {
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
const primitive = file.json.meshes[0].primitives[0];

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
    // Whole, and light for a small screen: about a third of the triangles.
    expect(file.json.meshes).toHaveLength(2);
    const faces = file.json.meshes.map(
      (m: { primitives: { attributes: { POSITION: number } }[] }) =>
        file.json.accessors[m.primitives[0]!.attributes.POSITION].count / 3,
    );
    expect(faces[1]).toBeLessThan(faces[0] * 0.45);
    expect(file.json.meshes[0].primitives).toHaveLength(1);
    expect(file.json.images).toHaveLength(1);
    expect(file.size).toBeLessThan(360_000);
    const info = floats(primitive.attributes._WIGHT);
    let plain = 0;
    let mourner = 0;
    for (let i = 0; i < info.length; i += 9) {
      if (info[i + 2] === 1) mourner++;
      else if (anim.parts[info[i] as number] !== 'mound') plain++;
    }
    // About 1,200 triangles a wight, the churned earth of its climb aside.
    expect(plain).toBeGreaterThan(1000);
    expect(plain).toBeLessThan(1350);
    expect(mourner).toBeGreaterThan(30);
    const parts = new Set(info.filter((_, i) => i % 3 === 0));
    expect(parts.size).toBe(anim.parts.length);
    // The shard glows, and so do the eyes.
    const glows = new Set(info.filter((_, i) => i % 3 === 1));
    expect([...glows].sort()).toEqual([0, 1, 2]);
  });

  it('carries every frame of the five clips', () => {
    const total = Object.values(anim.clips).reduce((sum, [, count]) => sum + count, 0);
    expect(total).toBe(anim.frames);
    expect(anim.matrices).toHaveLength(anim.frames * anim.parts.length * 12);
    // The climb and the strike take about half a second.
    expect(clipMs(anim, 'climb')).toBe(500);
    expect(clipMs(anim, 'strike')).toBeGreaterThan(400);
    expect(clipMs(anim, 'strike')).toBeLessThan(700);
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
