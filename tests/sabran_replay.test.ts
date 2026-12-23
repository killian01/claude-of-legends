// A match with Sabran in it plays out the same again: two sims from one
// seed, a recorded 5v5 rebuilt from its record, a checkpoint restored with
// packs standing, and a battle royale with six of them.

import { describe, expect, it } from 'vitest';
import { fillWithBots } from '../server/bot_fill';
import { Match } from '../server/match';
import { planet } from '../server/planet';
import { starOrchard } from '../server/star_orchard';
import {
  applyReplayEvent,
  buildMatchSim,
  buildRoyaleSim,
  type ReplayPick,
  restorePolicies,
} from '../src/net/replay';
import { royaleHouseChampions } from '../src/sim/royale/fill';
import type { Sim } from '../src/sim/sim';
import type { TeamId } from '../src/sim/types';

const wights = (sim: Sim): number =>
  [...sim.units.values()].filter((u) => u.kind === 'wight').length;

const state = (sim: Sim): string =>
  JSON.stringify([
    sim.checksum(),
    [...sim.units.values()].map((u) => [
      u.id,
      u.hp.toFixed(4),
      u.pos.x.toFixed(4),
      u.pos.z.toFixed(4),
      u.gold.toFixed(2),
      u.pack?.owed ?? null,
      u.pack?.knockAt.toFixed(3) ?? null,
      u.mourner ?? null,
    ]),
  ]);

function picks(): ReturnType<typeof fillWithBots> {
  return fillWithBots([
    { clientId: 1, name: 'alice', team: 0, championId: 'sabran', sigils: ['riftstep', 'mend'] },
    { clientId: 2, name: 'bob', team: 1, championId: 'sabran', sigils: ['sear', 'zephyr'] },
  ]).map((p, i) => (i === 1 ? { ...p, bot: 'sexton' } : p));
}

describe('a match with Sabran plays out the same again', () => {
  it('rebuilds a recorded 5v5 from its seed, picks and commands', () => {
    const live = new Match(4242, picks());
    for (let k = 0; k < 1600; k++) {
      if (k === 10) live.handleCommand(1, { t: 'skill', key: 'Q' });
      if (k === 20) live.handleCommand(1, { t: 'move', x: 45, z: 45 });
      if (k === 300) live.handleCommand(1, { t: 'cast', key: 'Q', x: 48, z: 47 });
      if (k === 700) live.handleCommand(1, { t: 'attack_move', x: 70, z: 70 });
      if (k === 900) live.handleCommand(1, { t: 'cast', key: 'Q', x: 60, z: 60 });
      if (k === 1400) live.handleCommand(1, { t: 'recall' });
      live.tick();
    }
    const { sim, unitIds } = buildMatchSim(starOrchard(), live.seed, live.replayPicks);
    const teams = new Map<number, TeamId>();
    for (const [i, p] of live.replayPicks.entries()) teams.set(unitIds[i]!, p.team);
    let next = 0;
    let most = 0;
    for (let k = 0; k < 1600; k++) {
      while (next < live.replayEvents.length && live.replayEvents[next]!.k <= k) {
        applyReplayEvent(sim, teams, live.replayEvents[next]!);
        next++;
      }
      sim.tick();
      most = Math.max(most, wights(sim));
    }
    expect(most).toBeGreaterThan(4);
    expect(state(sim)).toBe(state(live.sim));
  });

  it('goes on alike from a checkpoint with packs standing', () => {
    const seats = picks().map((p, i) => (i === 0 ? { ...p, bot: 'sexton' } : p));
    const { sim, unitIds } = buildMatchSim(starOrchard(), 77, seats);
    for (let k = 0; k < 900; k++) sim.tick();
    expect(wights(sim)).toBeGreaterThan(0);
    const snap = sim.snapshot();
    for (let k = 0; k < 400; k++) sim.tick();
    const truth = state(sim);
    sim.restore(snap);
    restorePolicies(sim, seats, unitIds, [], snap.tick);
    for (let k = 0; k < 400; k++) sim.tick();
    expect(state(sim)).toBe(truth);
  });

  it('plays a battle royale with six of them twice alike, under the map budget', () => {
    const champions = [...royaleHouseChampions(3, 50)];
    for (let i = 0; i < 6; i++) champions[i * 8] = 'sabran';
    const seats: ReplayPick[] = champions.map((championId, i) => ({
      name: `h${i}`,
      team: i,
      championId,
      sigils: ['riftstep', 'mend'],
      bot: 'royale',
    }));
    const play = (): { state: string; most: number } => {
      const { sim } = buildRoyaleSim(planet(), 3, seats, 'respawn');
      let most = 0;
      for (let k = 0; k < 1200; k++) {
        sim.tick();
        most = Math.max(most, wights(sim));
      }
      return { state: state(sim), most };
    };
    const first = play();
    expect(first.most).toBeGreaterThan(6);
    expect(first.most).toBeLessThanOrEqual(96);
    expect(play().state).toBe(first.state);
  });
});
