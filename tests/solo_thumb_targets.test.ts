import { describe, expect, it } from 'vitest';
import { nearestEnemy, thumbAbilityTarget } from '../src/game/picking';
import { aimedPoint, quickPoint } from '../src/game/thumb_cast';
import type { RoyaleView } from '../src/net/royale_wire';
import { basis, offset } from '../src/sim/geo';
import type { AbilityKey } from '../src/sim/types';
import { availableFoe, openingTap } from '../src/ui/opening_duel';
import { HOME, planetSim } from './sphere_world';

const east = basis(HOME).east;

function duel(champion: string, gap = 6) {
  const sim = planetSim();
  const self = sim.addChampion(0, { ...HOME }, champion);
  const foe = sim.addChampion(1, offset(HOME, east, gap), 'fenn');
  self.abilityRanks = { Q: 1, W: 1, E: 1, R: 0 };
  self.level = 3;
  self.holding = foe.holding = true;
  const r = { v: 'respawn', st: 'play' } as RoyaleView;
  const world = Object.assign(sim, { royaleView: (): RoyaleView | null => r });
  const tap = (key: AbilityKey) => {
    const ab = self.champion!.abilities[key];
    const target = thumbAbilityTarget(world, self, self.pos, key, ab, null);
    return quickPoint(self.pos, target, east, ab.castRange);
  };
  return { world, self, foe, r, tap };
}

describe('thumb targeting on the planet', () => {
  it.each(['untargetable', 'stealth'] as const)(
    'skips a visible %s foe on a first tap and a marked follow-up until the status expires',
    (kind) => {
      const { world, self, foe, tap } = duel('ostrand', 4);
      const close = world.addChampion(1, offset(HOME, east, 2), 'fenn');
      close.holding = true;
      close.statuses.push({ kind, until: 0.5 });
      // Standard reveals a hidden enemy without allowing attacks on them.
      expect(world.castAbility(self.id, 'W', self.pos)).toBe(true);
      world.tick();
      const frame = {
        targetId: close.id,
        need: 'strike',
        qReady: false,
        hint: '',
        left: 5,
      } as const;
      expect(world.isVisible(self.team, close.id)).toBe(true);
      expect(availableFoe(world, self, close.id)).toBe(false);
      expect(openingTap(world, self, self.pos, frame, 'strike', 14)).toBeNull();
      expect(nearestEnemy(world, self.team, self.pos, 14)).toBe(foe);
      expect(nearestEnemy(world, self.team, self.pos, 3)).toBeNull();
      expect(tap('Q')).toEqual(foe.pos);
      while (world.time < 0.5) world.tick();
      expect(nearestEnemy(world, self.team, self.pos, 14)).toBe(close);
      expect(openingTap(world, self, self.pos, frame, 'strike', 14)).toBe(close);
      expect(tap('Q')).toEqual(close.pos);
    },
  );

  it('puts a tapped Rising Spring under Maera and actually heals her with an enemy 6 m away', () => {
    const { world, self, foe, tap } = duel('maera');
    world.tick();
    expect(tap('Q')).toEqual(foe.pos);
    const aim = tap('W');
    expect(aim).toEqual(self.pos);
    expect(aimedPoint(self.pos, east, 0.75, 8)).toEqual(foe.pos);
    self.hp = 100;
    expect(world.castAbility(self.id, 'W', aim)).toBe(true);
    // Let the first 0.5 s healing pulse resolve.
    while (world.time < 0.7) world.tick();
    expect(self.hp).toBeGreaterThanOrEqual(136);
  });

  it('keeps the previous Maera tap outside Solo Respawn and leaves ally dashes alone', () => {
    const { world, r, tap, foe } = duel('maera');
    world.tick();
    r.cw = { n: 16, s: 0 };
    expect(tap('W')).toEqual(foe.pos);
    delete r.cw;
    r.tf = {} as NonNullable<RoyaleView['tf']>;
    expect(tap('W')).toEqual(foe.pos);
    delete r.tf;
    r.v = 'one_life';
    expect(tap('W')).toEqual(foe.pos);
    world.royaleView = () => null;
    expect(tap('W')).toEqual(foe.pos);
    const crew = duel('dain');
    crew.r.cw = { n: 16, s: 0 };
    const ally = crew.world.addChampion(0, offset(HOME, east, 3), 'ashvyn');
    crew.world.tick();
    expect(crew.tap('W')).toEqual(ally.pos);
  });
});
