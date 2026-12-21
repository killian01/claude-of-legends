import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fillWithBots } from '../server/bot_fill';
import { Match } from '../server/match';
import { starOrchard } from '../server/star_orchard';
import { ClientWorld } from '../src/net/client_world';
import { buildMinionMesh } from '../src/render/minion_shapes';
import { Renderer } from '../src/render/renderer';
import { createMinion, type Unit } from '../src/sim/unit';

describe('lane figures', () => {
  it('shows the same wave in opposite colors to the original player and a late opponent', () => {
    const match = new Match(
      3,
      fillWithBots([
        {
          clientId: 1,
          name: 'Host',
          team: 0,
          championId: 'sylra',
          sigils: ['riftstep', 'mend'],
        },
      ]),
    );
    const guest = match.takeBotSeat(2, 'Guest')!;
    expect(guest.team).toBe(1);
    const wave = [0, 1].map((team) =>
      createMinion(100 + team, team, 'melee', 'mid', { x: 75, z: 75 }),
    );
    for (const seat of [match.players.get(1)!, guest]) {
      const world = new ClientWorld(() => undefined, starOrchard().map);
      world.applyServer({
        t: 'match_start',
        selfUnitId: seat.unitId,
        team: seat.team,
        ...(seat === guest ? { dropIn: true } : {}),
      });
      // Exercise the real mesh selection without creating a WebGL context.
      const renderer = Object.assign(Object.create(Renderer.prototype), {
        world,
        terrain: { structure: () => null },
      });
      renderer.setViewerTeam(world.selfTeam);
      for (const unit of wave) {
        const tint = unit.team === seat.team ? 0x4a7dd6 : 0xd65c5c;
        const expected = buildMinionMesh(unit, tint).body as THREE.Mesh;
        expect(renderer.buildUnitMesh(unit).body.geometry).toBe(expected.geometry);
      }
    }
    expect(wave.map((unit) => unit.team)).toEqual([0, 1]);
  });

  for (const [kind, radius, attackRange] of [
    ['melee', 0.4, 1.5],
    ['caster', 0.4, 6],
    ['siege', 0.6, 4],
    ['vanguard', 0.8, 1.5],
  ] as const) {
    it(`keeps the ${kind} under its bar and batches it in one draw`, () => {
      const unit = { radius, stats: { attackRange } } as Unit;
      const figure = buildMinionMesh(unit, 0x4a7dd6);
      const body = figure.body as THREE.Mesh;
      const other = buildMinionMesh(unit, 0x4a7dd6).body as THREE.Mesh;
      expect(figure.holder.children).toEqual([body]);
      expect(body.geometry).toBe(other.geometry);
      expect(body.geometry).not.toBe((buildMinionMesh(unit, 0xdd3a3b).body as THREE.Mesh).geometry);
      expect(body.material).not.toBe(other.material);
      expect(body.userData.sharedGeo).toBe(true);
      expect(body.geometry.getAttribute('color').count).toBe(
        body.geometry.getAttribute('position').count,
      );
      expect(new THREE.Box3().setFromObject(body).max.y).toBeLessThan(figure.barY);
    });
  }
});
