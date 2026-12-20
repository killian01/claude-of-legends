import { expect, it, vi } from 'vitest';
import { PROJECTILE_Y } from '../src/render/muzzle_spawn';
import { Renderer } from '../src/render/renderer';
import { ASHVYN } from '../src/sim/content/champions/ashvyn';

it('aims the draw at the visible volley and fires an instant pin down its own line', () => {
  const archer = {
    id: 7,
    kind: 'champion',
    championId: 'ashvyn',
    pos: { x: 3, z: 5 },
    pendingSpell: { key: 'Q', aim: { x: 1, z: 5 } },
  };
  const pin = { vfx: 'ashvyn_E', sourceId: 7, pos: { x: 3, z: 6.3 } };
  const projectiles = new Map([
    [1, pin],
    [2, { ...pin, sourceId: 9, pos: { x: 1, z: 1 } }],
  ]);
  const tracked = { yaw: 0, bowAimUntil: 0 };
  const playCast = vi.fn();
  const muzzleWorld = vi.fn();
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    followId: 7,
    viewerTeam: 0,
    tracked: new Map([[7, tracked]]),
    championVisuals: new Map([[7, { playCast, muzzleWorld }]]),
    world: {
      units: new Map([[7, archer]]),
      projectiles,
      championDef: () => ASHVYN,
      isVisible: () => true,
    },
  });
  const cast = (key: 'Q' | 'E') =>
    Renderer.prototype.onCombatNotes.call(renderer, {
      golds: [],
      hits: [],
      attacks: [],
      casts: [{ unitId: 7, key }],
    });
  const start = performance.now();
  cast('Q');
  expect(tracked.yaw).toBeCloseTo(-Math.PI / 2);
  expect(tracked.bowAimUntil).toBeGreaterThanOrEqual(start + 250);
  // The projectile appears before the E cast note. The previous Q grip still
  // points left and cannot supply its starting position.
  const spawn = renderer.muzzleOffset(pin);
  expect(muzzleWorld).not.toHaveBeenCalled();
  expect(spawn.x).toBeCloseTo(0);
  expect(spawn.y + PROJECTILE_Y).toBeCloseTo(1.61);
  expect(spawn.z + pin.pos.z).toBeCloseTo(archer.pos.z + 0.96);
  cast('E');
  expect(tracked.yaw).toBeCloseTo(0);
  expect(playCast.mock.calls).toEqual([['Q'], ['E']]);
  projectiles.clear();
  tracked.yaw = 1;
  cast('E');
  expect(tracked.yaw).toBe(1);
});
