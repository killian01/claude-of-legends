import { readFileSync } from 'node:fs';
import { Group, InstancedMesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewSpell } from '../src/render/pick_spell';
import { CHAMPION_LIST, CHAMPIONS } from '../src/sim/content/champions';

describe('the standalone champion stage', () => {
  let time = 0;
  beforeEach(() => {
    time = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const cam = new PerspectiveCamera(34, 1, 0.05, 110);
  it.each(['Q', 'E'] as const)('starts the preview of %s at the posed bow', (key) => {
    const tip = new Vector3(1.7, 2.85, 0.48);
    const preview = previewSpell(
      CHAMPIONS.ashvyn!,
      key,
      new Group(),
      false,
      undefined,
      undefined,
      () => tip,
    );
    time += 300;
    preview.update(time, 16, cam, 384);
    const mesh = preview.scene.getObjectByName(key === 'E' ? 'arrow' : 'volley')!;
    expect(mesh.position.distanceTo(tip)).toBeLessThan(0.01);
    preview.dispose();
  });
  it('only fires a charged shot on release and ends its trail once', () => {
    const sounds: string[] = [];
    const aim = () =>
      previewSpell(CHAMPIONS.vesk!, 'R', new Group(), false, undefined, (id) => sounds.push(id));
    const cancelled = aim();
    time += 550;
    cancelled.update(time, 50, cam, 384);
    cancelled.dispose();
    expect(sounds).toEqual([]);
    const shot = aim();
    time += 600;
    shot.update(time, 50, cam, 384);
    expect(sounds).toEqual(['horizon_blast']);
    for (let i = 0; i < 20; i++) {
      time += 50;
      shot.update(time, 50, cam, 384);
    }
    expect(sounds.filter((id) => id !== 'blunt')).toEqual(['horizon_blast', 'horizon_tail']);
    shot.dispose();
  });

  it.each(['ashvyn', 'vesk', 'elowen'])('keeps %s movement free of dummy hits', (id) => {
    const played = vi.fn();
    const preview = previewSpell(
      CHAMPIONS[id]!,
      id === 'ashvyn' ? 'W' : 'E',
      new Group(),
      true,
      undefined,
      played,
    );
    for (let i = 0; i < 15; i++) {
      time += 50;
      preview.update(time, 50, cam, 384);
    }
    expect(played.mock.calls.map(([id]) => id)).not.toContain('blunt');
    preview.dispose();
  });
  it.each(CHAMPION_LIST.map((c) => [c.id] as const))(
    'finishes every %s spell and detaches effects on a new pick',
    (id) => {
      const stage = new Scene();
      const body = new Group();
      stage.add(body);
      for (const action of ['Q', 'W', 'E', 'R'] as const) {
        const preview = previewSpell(CHAMPIONS[id]!, action, body, false);
        stage.add(preview.scene);
        for (let frame = 0; frame < 100; frame++) {
          time += 50;
          preview.update(time, 50, cam, 384);
          expect(Number.isFinite(body.position.x)).toBe(true);
        }
        preview.dispose();
        expect(stage.children).toEqual([body]);
        expect(body.position.x).toBe(0);
        expect(body.children).toHaveLength(0);
      }
    },
  );
  it.each([
    ['torv', 'Q'],
    ['korrath', 'R'],
  ] as const)('lands %s on its preview burst', (id, key) => {
    const champion = CHAMPIONS[id]!;
    const ability = champion.abilities[key];
    if (ability.spec.kind !== 'dash') throw Error(key);
    const body = new Group();
    const preview = previewSpell(champion, key, body, false);
    time += 1000 * ability.windup!;
    preview.update(time, 16, cam, 384);
    for (const fraction of [0.5, 1]) {
      time += (500 * preview.reach) / ability.spec.speed!;
      preview.update(time, 16, cam, 384);
      expect(body.position.x).toBeCloseTo(fraction * preview.reach);
    }
    preview.dispose();
  });
  it('shows the spectral bombardment and removes it when interrupted', () => {
    const preview = previewSpell(CHAMPIONS.ashvyn!, 'R', new Group(), true);
    for (let i = 0; i < 18; i++) {
      time += 50;
      preview.update(time, 50, cam, 240);
    }
    const rain = preview.scene.getObjectByName('rain');
    expect(rain).toBeInstanceOf(InstancedMesh);
    const release = vi.spyOn(rain as InstancedMesh, 'dispose');
    preview.dispose();
    expect(preview.scene.getObjectByName('rain')).toBeUndefined();
    expect(release).toHaveBeenCalledOnce();
  });
  it('releases the volley once, after its preparation, and returns to idle', () => {
    const fire = vi.fn();
    const preview = previewSpell(CHAMPIONS.ashvyn!, 'Q', new Group(), false, fire);
    preview.update(time, 16, cam, 384);
    expect(fire).not.toHaveBeenCalled();
    time += 300;
    preview.update(time, 16, cam, 384);
    time += 50;
    preview.update(time, 16, cam, 384);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(preview.finished(time)).toBe(false);
    expect(preview.finished(time + 4000)).toBe(true);
    preview.dispose();
  });
  it('ships a self contained, single-draw plinth', () => {
    const bytes = readFileSync('public/models/select-dais.glb');
    expect(bytes.byteLength).toBeLessThan(128 * 1024);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    expect(json.meshes).toHaveLength(1);
    expect(json.meshes[0].primitives).toHaveLength(1);
    expect(json.meshes[0].primitives[0].attributes.COLOR_0).toBeDefined();
    expect(json.buffers[0].uri).toBeUndefined();
  });
});
