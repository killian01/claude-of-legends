// The field that stays on the ground after a blast (zones.ts) is one of its
// own, tagged apart from the zone that blew: online a zone's end is all the
// client sees of it, so with the blast's own tag the field's quiet end
// played the whole eruption and its sound a second time.

import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { endsInBlast, resolveSpec, spellColorsOf } from '../src/render/ability_vfx';
import { spellVisualOf } from '../src/render/vfx/catalog';
import { SYLRA } from '../src/sim/content/champions/sylra';
import { Sim } from '../src/sim/sim';
import type { SpellLook } from '../src/sim/spell_look';
import type { IWorld } from '../src/world_api';

function overgrowth(rank: number) {
  const sim = new Sim(19);
  const u = sim.addChampion(0, { x: 75, z: 75 }, 'sylra');
  sim.addChampion(1, { x: 140, z: 140 }, 'torv');
  u.level = 16;
  u.abilityRanks = { Q: 1, W: 1, E: 1, R: rank };
  u.mana = 999;
  const view = new ClientWorld(() => undefined, sim.map);
  view.applyServer({ t: 'match_start', selfUnitId: u.id, team: 0 });
  expect(sim.castAbility(u.id, 'R', { x: 80, z: 75 })).toBe(true);
  // Every zone's end, as the mirror sees it: does it blow?
  const ends: { tag: string | null; blast: boolean }[] = [];
  const known = new Set<number>();
  let before = new Map<number, string | null>();
  for (let i = 0; i < 90; i++) {
    sim.tick();
    view.applyServer(buildSnapshot(sim, 0, u.id, known, []));
    for (const [id, tag] of before)
      if (!view.zones.has(id)) ends.push({ tag, blast: endsInBlast(tag, view) });
    before = new Map([...view.zones].map(([id, z]) => [id, z.vfx]));
  }
  expect(before.size).toBe(0);
  return ends;
}

describe('a field left behind by a blast', () => {
  it('ends quietly: Overgrowth erupts once at rank 3, as it does at rank 1', () => {
    expect(overgrowth(1)).toEqual([{ tag: 'sylra_R', blast: true }]);
    expect(overgrowth(3)).toEqual([
      { tag: 'sylra_R', blast: true },
      { tag: 'sylra_R_left', blast: false },
    ]);
  });

  it('is drawn as brambles in the spell colours, never as the warning of another blast', () => {
    const world = { championDef: () => SYLRA } as unknown as IWorld;
    const left = spellVisualOf('sylra_R_left', world);
    expect(left?.zone).toBeDefined();
    expect(left?.zone).toBe(spellVisualOf('sylra_W', world)?.zone);
    expect(left?.detonate).toBeUndefined();
    expect(resolveSpec('sylra_R_left', world)).toBe(SYLRA.abilities.R.spec);
    expect(spellColorsOf('sylra_R_left', world, 0x4455ff)).toEqual(
      spellColorsOf('sylra_R', world, 0x4455ff),
    );
  });

  it("keeps a made champion's own look, and its other zones are untouched", () => {
    const look: SpellLook = { palette: { main: 0x112233, glow: 0x445566 } } as SpellLook;
    const def = {
      ...SYLRA,
      id: 'forged_x',
      abilities: { ...SYLRA.abilities, R: { ...SYLRA.abilities.R, look } },
    };
    const world = { championDef: () => def } as unknown as IWorld;
    expect(spellVisualOf('forged_x_R_left', world)).not.toBeNull();
    expect(endsInBlast('forged_x_R', world)).toBe(true);
    expect(endsInBlast('forged_x_R_left', world)).toBe(false);
    expect(endsInBlast('forged_x_W', world)).toBe(false);
    expect(endsInBlast(null, world)).toBe(false);
  });
});
