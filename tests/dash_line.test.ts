// A flight aimed across a ledge or a wall (src/sim/combat/dash_line.ts): the
// sim refuses it before anything is paid, and the mirror a browser holds
// answers the same question on its own grid before the press is sent, so
// the HUD can say why the key did nothing (game/boot.ts's cast gate). On
// the Star Orchard's fountain platform most of Blazing Jab's reach crosses
// the platform's edge.

import { describe, expect, it } from 'vitest';
import { Match } from '../server/match';
import { starOrchard } from '../server/star_orchard';
import { ClientWorld } from '../src/net/client_world';
import { flightRefused } from '../src/sim/combat/dash_line';
import { TerrainNavGrid } from '../src/sim/terrain_nav';
import type { Vec2 } from '../src/sim/types';
import {
  AIM_BLOCKED_COLOR,
  AIM_OPEN_COLOR,
  aimColor,
  aimGuideOpacity,
  blockedAimCheck,
} from '../src/ui/aim_blocked';

// A Classic 5v5 as the server serves it, Dain on team 0 at his fountain
// with Blazing Jab learned, and a mirror fed the side's snapshots.
function served() {
  const match = new Match(5, [
    { clientId: 1, name: 'human', team: 0, championId: 'dain', sigils: ['riftstep', 'mend'] },
  ]);
  const id = match.players.get(1)!.unitId;
  const dain = match.sim.units.get(id)!;
  expect(match.sim.levelAbility(id, 'Q')).toBe(true);
  const orchard = starOrchard();
  const world = new ClientWorld(
    () => undefined,
    orchard.map,
    new TerrainNavGrid(orchard.navigation),
  );
  world.applyServer({ t: 'match_start', selfUnitId: id, team: 0 });
  match.tick();
  const snap = match.buildSnapshotFor(1);
  if (snap) world.applyServer(snap);
  return { match, sim: match.sim, dain, id, world };
}

// Sixteen aims around the champion, `d` metres out.
function ring(at: Vec2, d: number): Vec2[] {
  return Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return { x: at.x + Math.cos(a) * d, z: at.z + Math.sin(a) * d };
  });
}

describe('a flight across a ledge', () => {
  it('is refused on the fountain platform before anything is paid', () => {
    const { sim, dain, id } = served();
    const aims = ring(dain.pos, 6);
    const blocked = aims.filter((a) => sim.flightRefused(id, 'Q', a));
    const open = aims.filter((a) => !sim.flightRefused(id, 'Q', a));
    expect(blocked.length).toBeGreaterThan(0);
    expect(open.length).toBeGreaterThan(0);
    const mana = dain.mana;
    for (const aim of blocked) expect(sim.castAbility(id, 'Q', aim)).toBe(false);
    expect(dain.cooldowns.Q ?? 0).toBe(0);
    expect(dain.mana).toBe(mana);
    expect(sim.castAbility(id, 'Q', open[0]!)).toBe(true);
    expect(dain.mana).toBeLessThan(mana);
  });

  it('is told alike by the mirror on its own grid', () => {
    const { sim, dain, id, world } = served();
    expect(world.units.get(id)).toBeDefined();
    for (const d of [2, 4, 6, 9]) {
      for (const aim of ring(dain.pos, d)) {
        expect(world.flightRefused(id, 'Q', aim)).toBe(sim.flightRefused(id, 'Q', aim));
      }
    }
  });

  it('never refuses what is not a flight, nor a flight that seeks an ally', () => {
    const { sim, dain, id } = served();
    for (const aim of ring(dain.pos, 6)) {
      expect(sim.flightRefused(id, 'W', aim)).toBe(false);
      expect(sim.flightRefused(id, 'R', aim)).toBe(false);
    }
    const wall = { lineOfWalk: () => false };
    const toAlly = { kind: 'dash', range: 8, speed: 20, toAlly: { searchRadius: 2 } } as const;
    expect(flightRefused(wall, dain.pos, toAlly as never, { x: 0, z: 0 })).toBe(false);
    const blink = { kind: 'dash', range: 8 } as const;
    expect(flightRefused(wall, dain.pos, blink as never, { x: 0, z: 0 })).toBe(false);
  });
});

// While the key is held the aim preview asks the same question each frame
// (ui/aim_blocked.ts, render/renderer.ts updateAimPreview) and turns red
// over a blocked line, so the refusal is seen before the key is let go.
describe("a flight's aim preview", () => {
  it('turns red exactly where the press would be refused', () => {
    const { dain, id, world } = served();
    const def = world.units.get(id)?.champion?.abilities.Q;
    expect(def?.spec.kind).toBe('dash');
    const check = blockedAimCheck(world, id, 'Q', 'dash');
    expect(check).toBeDefined();
    const aims = ring(dain.pos, 6);
    const colors = aims.map((a) => aimColor(check!(a)));
    expect(colors).toContain(AIM_BLOCKED_COLOR);
    expect(colors).toContain(AIM_OPEN_COLOR);
    for (const aim of aims) {
      expect(aimColor(check!(aim)) === AIM_BLOCKED_COLOR).toBe(world.flightRefused(id, 'Q', aim));
    }
  });

  it('never asks for what is not a flight, nor a world that cannot tell', () => {
    const { id, world } = served();
    for (const kind of ['skillshot', 'zone', 'cone', 'burst', 'wall']) {
      expect(blockedAimCheck(world, id, 'W', kind)).toBeUndefined();
    }
    expect(blockedAimCheck({}, id, 'Q', 'dash')).toBeUndefined();
    expect(AIM_BLOCKED_COLOR).not.toBe(AIM_OPEN_COLOR);
    expect(aimGuideOpacity(true)).toBeGreaterThan(aimGuideOpacity(false));
  });
});
