import { Box3, Group, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { BodySize } from '../src/render/body_size';
import { type CombatNotes, Renderer } from '../src/render/renderer';
import { CHAMPIONS } from '../src/sim/content/champions';
import { createChampion } from '../src/sim/unit';
import { AIM_BLOCKED_COLOR } from '../src/ui/aim_blocked';
import { aimFocus, FOCUS_COLOR } from '../src/ui/aim_focus';

vi.mock('../src/game/sfx', () => ({ playSfx: vi.fn() }));

// Drive the presentation event consumer without a browser, a map or WebGL.
function attackStage() {
  const def = CHAMPIONS.korrath!;
  const self = createChampion(1, 0, { x: 3, z: 4 }, def);
  const target = createChampion(2, 1, { x: 6, z: 4 }, def);
  const tracked = [self, target].map((u) => {
    const mesh = new Group();
    mesh.position.set(u.pos.x, 0, u.pos.z);
    return [
      u.id,
      { mesh, kind: u.kind, prev: u.pos, curr: u.pos, barY: 2, size: new BodySize() },
    ] as const;
  });
  const contact = vi.fn();
  const schedule = vi.fn();
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    world: {
      units: new Map([
        [1, self],
        [2, target],
      ]),
      time: 1,
      championDef: () => def,
    },
    tracked: new Map(tracked),
    followId: 1,
    viewerTeam: 0,
    look: () => 0,
    vfx: { reducedEffects: true, contact, schedule },
    creatureVisuals: new Map(),
    championVisuals: new Map(),
    selfHitTargets: new Set(),
    sfxPan: () => 0,
    fct: { spawn: vi.fn(), spawnDamage: vi.fn() },
  });
  const note = (part: Partial<CombatNotes>) =>
    renderer.onCombatNotes({
      golds: [],
      casts: [],
      hits: [],
      attacks: [],
      ...part,
    });
  return { note, contact, schedule };
}
const attacks = [{ unitId: 1, targetId: 2 }];

it('a player waits for confirmed melee damage and ignores unrelated damage', () => {
  const { note, contact, schedule } = attackStage();
  note({ attacks, combat: [] });
  expect(schedule).not.toHaveBeenCalled();
  note({ hits: [{ targetId: 2, amount: 8 }], combat: [] });
  expect(contact).not.toHaveBeenCalled();
  note({ hits: [{ targetId: 2, amount: 48, strike: 1 }], combat: [] });
  expect(contact).toHaveBeenCalledOnce();
});

it('a replay still sees the swing without a private damage feed', () => {
  const { note, contact, schedule } = attackStage();
  note({ attacks });
  expect(schedule).toHaveBeenCalledOnce();
  schedule.mock.calls[0]?.[1]();
  expect(contact).toHaveBeenCalledOnce();
});

it('holds the gold band on the long shot and moves both landing rings together', () => {
  const scene = new Scene();
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    scene,
    aimMeshes: [],
    followId: 1,
    tracked: new Map([[1, { mesh: new Group() }]]),
    groundHeight: () => 1,
  });
  const arrow = CHAMPIONS.ashvyn!.abilities.E;
  renderer.showAimPreview({
    ...arrow.spec,
    castRange: arrow.castRange,
    focus: aimFocus(arrow.spec),
  });
  renderer.setAimWorld({ x: 10, z: 0 });
  renderer.updateAimPreview();
  const zone = new Box3().setFromObject(renderer.aimFocus);
  expect(zone.min.x).toBeCloseTo(6);
  expect(zone.max.x).toBeCloseTo(10);
  const dispose = vi.spyOn(renderer.aimFocus.geometry, 'dispose');
  const leap = CHAMPIONS.korrath!.abilities.R;
  renderer.showAimPreview({
    ...leap.spec,
    castRange: leap.castRange,
    focus: aimFocus(leap.spec),
    refused: (p: { x: number }) => p.x > 5,
  });
  expect(dispose).toHaveBeenCalledOnce();
  renderer.setAimWorld({ x: 11, z: 0 });
  renderer.updateAimPreview();
  expect(renderer.aimSpot.position.x).toBe(7);
  expect(renderer.aimFocus.position).toEqual(renderer.aimSpot.position);
  expect(renderer.aimFocus.material.color.getHex()).toBe(AIM_BLOCKED_COLOR);
  renderer.setAimWorld({ x: 0, z: 3 });
  renderer.updateAimPreview();
  expect(renderer.aimFocus.position.z).toBe(3);
  expect(renderer.aimGuide.scale.y).toBeCloseTo(3 / 7);
  expect(renderer.aimFocus.material.color.getHex()).toBe(FOCUS_COLOR);
  renderer.hideAimPreview();
  expect(scene.children).toHaveLength(0);
});
