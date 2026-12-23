// The headless report of a Thornfray (scripts/thornfray_report.ts over
// scripts/thornfray_measure.ts, ADR 0035): its command line, the round it
// plays being the round the server plays (the same checksum and ranking,
// the brain's trace changing nothing), a whole match of house bots with a
// stand-in chained through the ledger, and the summary's figures over rows
// written by hand.

import { describe, expect, it } from 'vitest';
import { HuntGauge, IDLE_S } from '../scripts/thornfray_hunt_gauge';
import {
  formatSummary,
  gameSummary,
  gamesOf,
  type MatchRow,
  marginOf,
  mergeDumps,
  playMatch,
  playRound,
  type RoundRow,
  readArgs,
} from '../scripts/thornfray_measure';
import { slowHunter } from '../scripts/thornfray_slow_hunter';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import { dealThornfray, nextBoutBuild } from '../server/thornfray_match';
import { frayGameOf, openFrayGames } from '../src/sim/content/bouts/games';
import { HUNT } from '../src/sim/content/bouts/hunt';
import { BOUT_SEATS } from '../src/sim/content/bouts/match';
import { copy } from '../src/sim/geo';
import { buildObservation } from '../src/sim/observe';
import type { ObsUnit } from '../src/sim/policy';
import { hunterTurn } from '../src/sim/royale/bouts/hunter';
import type { Sim } from '../src/sim/sim';
import { loadPlanet } from './royale_planet';
import { buildBout, farOut, land } from './thornfray_fixture';

const factory = royaleFactory(loadPlanet);
const seatsIn = (n = BOUT_SEATS) => Array.from({ length: n }, (_, i) => i);

describe('the command line', () => {
  it('defaults to twelve seeds from 1 of every released game', () => {
    expect(readArgs([])).toEqual({
      game: null,
      seeds: 12,
      from: 1,
      standin: false,
      slow: false,
      plain: false,
      dump: '',
      merge: [],
      quiet: false,
    });
    expect(gamesOf(null)).toEqual(openFrayGames());
  });

  it('reads every option', () => {
    const a = readArgs(
      '--seeds 2 --from 4 --game team_takedowns --standin --slow --dump x.json --quiet'.split(' '),
    );
    expect(a).toMatchObject({
      seeds: 2,
      from: 4,
      standin: true,
      slow: true,
      dump: 'x.json',
      quiet: true,
    });
    expect(gamesOf(a.game)).toEqual([frayGameOf('team_takedowns')]);
    expect(readArgs(['--merge', 'a.json,b.json']).merge).toEqual(['a.json', 'b.json']);
  });

  it('refuses a game nobody built', () => {
    expect(() => readArgs(['--game', 'nothing'])).toThrow(/no game/);
  });
});

describe('the round the report plays', () => {
  for (const game of openFrayGames()) {
    it(`is the round the server plays in ${game.id}: the same checksum and ranking`, () => {
      const report = playRound(dealThornfray([], 3, game), factory, null);
      const build = nextBoutBuild(dealThornfray([], 3, game), () => null)!;
      const match = new RoyaleMatch(7, build.seed, build.kind.base, [], factory, BOUT_SEATS, 1, {
        seats: build.seats,
        bout: build.bout,
      });
      while (!match.over) match.tick();
      expect(report.row.checksum).toBe((match.sim as unknown as Sim).checksum());
      expect(report.row.ranking).toEqual(match.bout!.ranking());
      expect(report.row.decided.fight).toBeGreaterThan(0);
    });
  }
});

describe('a whole match', () => {
  it('chains the game rounds of eight seats through the ledger, a stand-in on seat 0', () => {
    const game = frayGameOf('last_standing')!;
    const m = playMatch(1, game, factory, 0);
    expect(m.rounds).toHaveLength(game.rounds);
    expect(m.seats[0]).toBe('standin');
    expect(m.seats.slice(1).every((w) => ['gentle', 'normal', 'strong'].includes(w))).toBe(true);
    let points = 0;
    for (const r of m.rounds) {
      expect([...r.ranking].sort((x, y) => x - y)).toEqual(seatsIn());
      expect(r.endedBy).toBe('standing');
      expect(r.fightS).toBeLessThanOrEqual(r.nearS);
      points += BOUT_SEATS - 1 - r.ranking.indexOf(0);
    }
    expect(m.counts[0]).toBe(points);
    expect(m.counts.reduce((a, n) => a + n, 0)).toBe(28 * game.rounds);
    expect([...m.places].sort((x, y) => x - y)).toEqual(seatsIn().map((i) => i + 1));
    // The countdowns and the results are in the match's length.
    const played = m.rounds.reduce((a, r) => a + r.lengthS, 0);
    expect(m.lengthS - played).toBeCloseTo(6 + 4 + 4 + 3 * game.rounds, 1);
  });
});

describe('a match of The Hunt', () => {
  it('counts its hunters, their turns and the seats they came from', () => {
    const m = playMatch(1, frayGameOf('hunt')!, factory);
    const h = m.rounds[0]!.hunt!;
    const { counts, takedowns, ranking, lengthS } = m.rounds[0]!;
    const total = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);
    // Every turn but one the end cut short ends on a fall.
    expect(h.turns.slice(0, -1).some((t) => t.cut)).toBe(false);
    expect(total(h.turns.map((t) => t.lengthS))).toBeCloseTo(h.huntS, 1);
    expect(h.huntS).toBeLessThan(lengthS);
    expect(h.crowdS).toBeLessThan(h.huntS);
    expect(h.turns.every((t) => t.struckS === null || t.struckS <= t.lengthS)).toBe(true);
    expect(h.seats).toBeLessThanOrEqual(Math.min(BOUT_SEATS, h.turns.length));
    // Every takedown is a catch or a hunter's fall, and a point's worth.
    expect(total(h.caught)).toBe(total(h.turns.map((t) => t.caught)));
    expect(total(h.caught) + total(h.felled)).toBe(total(takedowns));
    counts.forEach((n, seat) => {
      expect(n - h.caught[seat]! - 3 * h.felled[seat]!).toBeGreaterThanOrEqual(0);
    });
    expect(counts[ranking[0]!]).toBe(Math.max(...counts));
    // What no bot does.
    expect(h.idle).toEqual([]);
    expect(h.mute).toBe(0);
    expect(h.darkS / h.botS).toBeLessThan(0.01);
    expect(h.turns.some((t) => t.burned)).toBe(false);
    expect(h.turns.every((t) => (t.firstS === null) === (t.caught === 0))).toBe(true);
    const g = gameSummary([m], 'hunt')!;
    expect(g.hunt!.hunters.median).toBe(h.turns.length);
    expect(g.hunt!.won.max).toBe(Math.max(...m.rounds[0]!.counts));
    expect(formatSummary({ matches: [m] })).toContain('the hunt, a round:');
  }, 60_000);
});

describe('the gauge of The Hunt', () => {
  it('tells a bot that stands idle, deals no blow, or stands in the dark', () => {
    const { sim, unitIds } = buildBout({ kind: HUNT, seed: 4 });
    land(sim);
    const g = new HuntGauge(unitIds);
    // One bot holds where it is and one is put outside, for good; the others
    // play, and the first two are left out of every fight.
    const [still, out] = [unitIds[2]!, unitIds[5]!];
    for (const id of [still, out]) sim.policies.set(id, () => ({ kind: 'noop' }));
    const spot = copy(sim.units.get(still)!.pos);
    const step = (s: number): void => {
      for (let i = 0; i < s * 20; i++) {
        sim.units.get(still)!.pos = copy(spot);
        sim.units.get(out)!.pos = { ...farOut(sim) };
        for (const id of [still, out]) sim.units.get(id)!.hp = 1e5;
        for (const id of [still, out]) {
          sim.units.get(id)!.statuses = [{ kind: 'untargetable', until: sim.time + 1 }];
        }
        g.onTick(sim, sim.tick());
      }
    };
    step(30);
    sim.units.get(still)!.dead = true;
    g.onTick(sim, []);
    const idle = g.row.idle.filter((i) => i.seat === 2);
    expect(idle).toHaveLength(1);
    expect(idle[0]!.lastedS).toBeGreaterThan(IDLE_S);
    expect(g.row.mute).toBeGreaterThanOrEqual(2);
    expect(g.row.darkS).toBeCloseTo(30, 0);
  });

  it('plays a slow person as the hunter: the nearest, once a second, by its attack', () => {
    const { sim, unitIds } = buildBout({ kind: HUNT, seed: 4 });
    land(sim);
    while (!hunterTurn(sim.royale!.bout)?.hunting) sim.tick();
    const id = unitIds[hunterTurn(sim.royale!.bout)!.seat]!;
    const other = unitIds.find((i) => i !== id)!;
    const obs = (unit: number, tick: number, units?: ObsUnit[]) => {
      const o = buildObservation(sim, unit)!;
      return { ...o, tick, units: units ?? o.units };
    };
    expect(slowHunter(obs(other, 0))).toBeNull();
    const near = { ...obs(other, 0).units[0]!, kind: 'champion', friendly: false } as ObsUnit;
    const at = (m: number) => ({ ...near, id: 90 + m, x: obs(id, 0).self.x + m });
    expect(slowHunter(obs(id, 0, [at(9), at(4)]))).toEqual({ kind: 'attack', targetId: 94 });
    expect(slowHunter(obs(id, 7, [at(9), at(4)]))).toEqual({ kind: 'noop' });
    expect(slowHunter(obs(id, 0, []))).toMatchObject({ kind: 'move' });
  });
});

// A round written by hand: the seats ranked in seat order unless given.
function row(over: Partial<RoundRow> = {}): RoundRow {
  return {
    index: 0,
    region: 'groves',
    lengthS: 60,
    endedBy: 'count',
    firstFallS: 10,
    ranking: seatsIn(),
    counts: [10, 7, 6, 5, 4, 3, 2, 1],
    takedowns: [10, 7, 6, 5, 4, 3, 2, 1],
    falls: [1, 5, 5, 5, 5, 6, 6, 6],
    scores: null,
    allyS: 0,
    standingS: 0,
    loneFalls: 0,
    points: null,
    hunt: null,
    stature: {
      halfLed: true,
      firstTwo: null,
      standS: 400,
      stepS: 600,
      powerS: 100,
      sampledS: 60,
      topS: 180,
      aloneS: 15,
      powerFalls: 4,
      powerLifeS: 80,
    },
    burned: 1,
    nearS: 100,
    fightS: 80,
    decided: { fight: 3, roam: 1 },
    tickMs: 0.1,
    tickMaxMs: 2,
    checksum: 1,
    ...over,
  };
}

function match(over: Partial<MatchRow> = {}): MatchRow {
  return {
    seed: 1,
    game: 'team_takedowns',
    standin: null,
    seats: ['standin', 'strong', 'normal', 'normal', 'normal', 'gentle', 'gentle', 'gentle'],
    rounds: [row()],
    lengthS: 70,
    counts: [10, 7, 6, 5, 4, 3, 2, 1],
    places: [1, 2, 3, 4, 5, 6, 7, 8],
    ...over,
  };
}

describe("the summary's figures", () => {
  it('sum a game: lengths, endings, places by seat, the margin, fighting', () => {
    const ms = [
      match(),
      match({ lengthS: 90, rounds: [row({ lengthS: 80, endedBy: 'clock', firstFallS: 20 })] }),
      match({ game: 'last_standing', rounds: [row(), row()] }),
    ];
    const g = gameSummary(ms, 'team_takedowns')!;
    expect(g.matches).toBe(2);
    expect(g.matchS).toEqual({ min: 70, median: 70, max: 90 });
    expect(g.roundS).toEqual({ min: 60, median: 60, max: 80 });
    expect(g.endedBy).toEqual({ count: 1, standing: 0, clock: 1, cap: 0 });
    expect(g.firstFallS).toBe(10);
    expect(g.takedowns).toBe(38);
    expect(g.burned).toBe(1);
    expect(g.margin).toBe(3);
    expect(g.places.standin).toEqual({ place: 1, wins: 2, seats: 2 });
    expect(g.places.gentle).toEqual({ place: 7, wins: 0, seats: 6 });
    expect([g.nearS, g.fightS]).toEqual([200, 160]);
    expect(g.decided).toEqual({ fight: 6, roam: 2 });
    expect(gameSummary(ms, 'nothing')).toBeNull();
    expect(marginOf(match({ counts: [2, 9, 9, 0, 0, 0, 0, 0] }))).toBe(0);
    expect(g.allyShare).toBeNaN();
  });

  it('sum a game with sides: the sides margin, an ally in reach, the falls alone', () => {
    const sided = row({ scores: [30, 24], allyS: 60, standingS: 80, loneFalls: 4 });
    const g = gameSummary([match({ rounds: [sided] })], 'team_takedowns')!;
    expect(g.margin).toBe(6);
    expect(g.allyShare).toBe(0.75);
    expect(g.loneFalls).toBeCloseTo(4 / 39, 9);
    expect(g.sideZero).toBe(1);
    expect(g.points).toBeNull();
    const points = {
      taken: 12,
      attacks: 10,
      repelled: 4,
      lostDefended: 2,
      idleS: 1,
      allOnOneS: 3,
      sideS: 60,
    };
    const held = [match({ rounds: [{ ...sided, points }] }), match({ rounds: [sided] })];
    expect(gameSummary(held, 'team_takedowns')!.points).toEqual(points);
    expect(formatSummary({ matches: held })).toContain('a side all on one 5.0% of the time');
    expect(formatSummary({ matches: [match({ rounds: [sided] })] })).toContain(
      "an ally within 14 m 75.0% of a bot's standing time",
    );
  });

  it('print every figure, dumps merged', () => {
    const dump = mergeDumps([
      { matches: [match({ standin: 0 })] },
      { matches: [match({ game: 'last_standing', rounds: [row({ endedBy: 'standing' })] })] },
    ]);
    const text = formatSummary(dump);
    expect(text).toContain('team_takedowns: 1 matches');
    expect(text).toContain('last_standing: 1 matches');
    expect(text).toContain('decided by its count 1, one standing 0, its clock 0');
    expect(text).toContain("the margin's median 3.0");
    expect(text).toContain('standin 1.0 (1 wins of 1)');
    expect(text).toContain('fighting 80.0% of 100 bot-seconds');
    expect(text).toContain('won by who led at half of it 1 of 1 (100.0%)');
    expect(text).toContain('by who had the first two takedowns 0 of 0 (-)');
    expect(text).toContain(
      '1.50 steps standing, the strongest 3.00; powerful 25.0% of the time, for 20.0 s; ' +
        'one alone above the rest 25.0%',
    );
  });
});
