import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { FADE_BASE, FADE_SHOT } from '../src/render/champions/anim';
import { measureScene } from '../src/render/champions/assets';
import { ALL_CHAMPION_VISUALS } from '../src/render/champions/manifest';
import { PYREFANG_SCALE } from '../src/render/creatures/pyrefang_visual';
import { VOIDMAUL_SCALE } from '../src/render/creatures/voidmaul_visual';

const files = new Set<string>();
for (const [id, body] of Object.entries(ALL_CHAMPION_VISUALS)) {
  if (id === 'fenn') continue;
  for (const path of [body.url, body.lite, ...(body.props ?? []).map((p) => p.url)])
    if (path) files.add(path);
}
for (const name of readdirSync(new URL('../public/models/creatures/', import.meta.url))) {
  if (name.endsWith('.glb')) files.add(`/models/creatures/${name}`);
}

const defaults = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
type Path = keyof typeof defaults;
type Model = {
  nodes: Partial<Record<Path, number[]>>[];
  animations?: {
    name: string;
    channels: { target: { path: Path | 'weights'; node: number }; sampler: number }[];
    samplers: { output: number }[];
  }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  images?: { bufferView: number }[];
  textures?: { source: number; sampler?: number }[];
  samplers?: unknown[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
};

it.each([...files])('ships only active tracks and visible pictures in %s', (url) => {
  const bytes = readFileSync(new URL(`../public${url}`, import.meta.url));
  const end = 20 + bytes.readUInt32LE(12);
  const g: Model = JSON.parse(bytes.toString('utf8', 20, end));
  const bin = bytes.subarray(end + 8);
  const redundant: string[] = [];
  for (const clip of g.animations ?? [])
    for (const { target, sampler } of clip.channels) {
      if (target.path === 'weights') continue;
      const rest = g.nodes[target.node]![target.path] ?? defaults[target.path];
      const a = g.accessors[clip.samplers[sampler]!.output]!;
      if (a.componentType !== 5126) throw Error('Expected float tracks');
      const view = g.bufferViews[a.bufferView]!;
      const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const stride = view.byteStride ?? rest.length * 4;
      let atRest = true,
        constant = true;
      for (let i = 0; i < a.count; i++) {
        const k = start + i * stride;
        const near = (sign: number) =>
          rest.every(
            (r, j) =>
              Math.abs(bin.readFloatLE(k + 4 * j) - sign * r) <=
              (url.startsWith('/models/creatures/') ? 1e-7 : 1e-6),
          );
        atRest &&= near(1) || (target.path === 'rotation' && near(-1));
        constant &&= rest.every(
          (_, j) => bin.readFloatLE(k + 4 * j) === bin.readFloatLE(start + 4 * j),
        );
        if (!constant && !atRest) break;
      }
      if (atRest || (constant && a.count !== 2))
        redundant.push([clip.name, target.node, target.path].join('/'));
    }
  expect(redundant.length, redundant.slice(0, 4).join(', ')).toBe(0);
  const textures = g.textures ?? [],
    images = g.images ?? [];
  const ids = new Set<number>(),
    used = new Set<number>(),
    samplers = new Set<number>();
  for (const mat of g.materials ?? []) {
    expect(mat).not.toHaveProperty('normalTexture');
    expect(mat).not.toHaveProperty('emissiveTexture');
    expect(mat).not.toHaveProperty('occlusionTexture');
    expect(mat.pbrMetallicRoughness ?? {}).not.toHaveProperty('metallicRoughnessTexture');
    const base = mat.pbrMetallicRoughness?.baseColorTexture;
    if (!base) continue;
    ids.add(base.index);
    const t = textures[base.index]!;
    expect(images[t.source]).toBeDefined();
    used.add(t.source);
    if (t.sampler !== undefined) samplers.add(t.sampler);
  }
  expect(ids.size).toBe(textures.length);
  expect(used.size).toBe(images.length);
  expect(samplers.size).toBe(g.samplers?.length ?? 0);
  const pictures = images.map(({ bufferView }) => {
    const v = g.bufferViews[bufferView]!;
    const start = v.byteOffset ?? 0;
    return bin.subarray(start, start + v.byteLength);
  });
  for (const [i, pic] of pictures.entries())
    expect(pictures.slice(0, i).some((b) => b.equals(pic))).toBe(false);
});

// A build can also supply the dense exports for a direct motion comparison.
// The permanent gate above needs no local art files or repository history.
const source = process.env.BODY_BASELINE;
if (source) {
  it.each([...files])('preserves the dense export of %s', async (url) => {
    const file = basename(url);
    const id = file.slice(0, -4);
    const [before, after] = await Promise.all([
      load(join(source, file)),
      load(new URL(`../public${url}`, import.meta.url)),
    ]);
    const pair = [before, after];
    const clips = ({ animations }: typeof before) =>
      animations.map((c) => [c.name, c.duration, Math.min(...c.tracks.map((t) => t.times[0]!))]);
    expect(clips(after)).toEqual(clips(before));
    if (!before.animations.length) return;
    expect(before.bones.length).toBeGreaterThan(0);
    expect(after.bones.map((b) => b.name)).toEqual(before.bones.map((b) => b.name));
    // Uniform scale multiplies the first three rows of every world matrix.
    // Also cover the largest Ascendant holders in creature_shapes.ts.
    const def = ALL_CHAMPION_VISUALS[id];
    const scale = def
      ? def.height / measureScene(before.scene).getSize(new T.Vector3()).y
      : 1.35 * (id === 'voidmaul' ? 1.1 * VOIDMAUL_SCALE : 1.05 * PYREFANG_SCALE);
    const result: Record<string, number> = {};
    function sample(label: string) {
      for (const model of pair) model.scene.updateMatrixWorld(true);
      let delta = result[label] ?? 0;
      for (const [i, bone] of before.bones.entries()) {
        const a = bone.matrixWorld.elements;
        const b = after.bones[i]!.matrixWorld.elements;
        for (let j = 0; j < 16; j++) delta = Math.max(delta, Math.abs(a[j]! - b[j]!));
      }
      result[label] = delta;
    }
    for (const clip of before.animations) {
      for (const model of pair) {
        const action = model.action(clip.name).setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
      }
      for (let f = 0; f <= Math.ceil(clip.duration * 60); f++) {
        for (const model of pair) model.mixer.setTime(Math.min(f / 60, clip.duration));
        sample(clip.name);
      }
      for (const model of pair) model.mixer.stopAllAction();
    }

    const { idle, run, attack } = ALL_CHAMPION_VISUALS[id]?.clips ?? {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
    };
    const [base, shot] =
      id === 'pyrefang' ? [0.3, 0.12] : id === 'voidmaul' ? [0.2, 0.08] : [FADE_BASE, FADE_SHOT];
    for (const [name, fade] of [
      [idle, 0],
      [run, base],
      [attack, shot],
      [idle, base],
    ] as const) {
      for (const model of pair) {
        model.last?.fadeOut(fade);
        const action = model.action(name).reset().setEffectiveWeight(1).play();
        if (fade) action.fadeIn(fade);
        model.last = action;
      }
      // Continue after the old channel has faded out to catch stale bindings.
      for (let i = 0; i < Math.ceil(fade * 60) + 14; i++) {
        for (const model of pair) model.mixer.update(1 / 60);
        sample(fade ? `to-${name}` : 'ready');
      }
    }
    console.log(id, JSON.stringify(result));
    for (const [name, delta] of Object.entries(result))
      expect(delta * Math.max(1, scale), name).toBeLessThanOrEqual(1e-5);
  });
}

async function load(path: string | URL) {
  const loader = new GLTFLoader().register(() => ({
    name: 'geometryOnly',
    loadMaterial: async () => new T.MeshStandardMaterial(),
  }));
  const { scene, animations } = await loader.parseAsync(
    Uint8Array.from(readFileSync(path)).buffer,
    '',
  );
  const bones: T.Bone[] = [];
  scene.traverse((node) => {
    if (node instanceof T.Bone) bones.push(node);
  });
  const mixer = new T.AnimationMixer(scene);
  return {
    scene,
    animations,
    bones,
    mixer,
    last: null as T.AnimationAction | null,
    action: (name: string) => mixer.clipAction(T.AnimationClip.findByName(animations, name)!),
  };
}
