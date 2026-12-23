// The Thornfray's measure (ADR 0035): what scripts/thornfray_report.ts
// plays and prints, kept apart from its command line so
// tests/thornfray_report.test.ts reads it (an import of the report's own
// name would reach the bundling wrapper beside it, thornfray_report.mjs).
// Whole matches of one game by house bots, built the way the server builds
// one nobody joined (server/thornfray_match.ts dealThornfray and
// nextBoutBuild over the ledger, every round through server/royale_build.ts
// royaleFactory, so through buildBoutSim), each round's figures read off its
// sim, and the summary's figures, pure over what was played. The report's
// header says what each figure is.

import type { RoyaleSeatPick, RoyaleSimFactory } from '../server/royale_sim';
import {
  dealThornfray,
  matchPlaces,
  nextBoutBuild,
  type ThornfrayMatch,
} from '../server/thornfray_match';
import { ROYALE_SKILLS } from '../src/sim/content/bots/royale_skills';
import { BOUT_KINDS, boutKindOf } from '../src/sim/content/bouts';
import { FRAY_GAMES, type FrayGame, frayGameOf } from '../src/sim/content/bouts/games';
import { HUNTER } from '../src/sim/content/bouts/hunter';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { dist } from '../src/sim/geo';
import type { Policy } from '../src/sim/policy';
import { decide } from '../src/sim/royale/bot/brain';
import {
  type BoutResult,
  matchCounts,
  matchOver,
  recordBout,
} from '../src/sim/royale/bouts/ledger';
import type { RegionId } from '../src/sim/royale/layout';
import type { Sim, SimEvent } from '../src/sim/sim';
import { DT, TICK_RATE } from '../src/sim/types';
import {
  CHASE_S,
  CROWD,
  CROWD_M,
  HuntGauge,
  type HuntRow,
  IDLE_S,
  SOON_S,
} from './thornfray_hunt_gauge';
import { PointsGauge, type PointsRow } from './thornfray_points_gauge';
import { slowHunter } from './thornfray_slow_hunter';
import { StatureGauge, type StatureRow } from './thornfray_stature_gauge';

// royale_report.ts's yardstick: an enemy in sight within this many meters,
// and fighting when the seat dealt a champion damage this many seconds ago
// or less.
export const ENGAGE_M = 8;
export const ENGAGED_S = 3;
// An ally this near is in reach.
export const ALLY_M = 14;
// A round still running this long past its clock is cut and marked.
const ROUND_SLACK_S = 90;

// Who plays a seat: its bot's skill, or the stand-in.
export type SeatKind = 'gentle' | 'normal' | 'strong' | 'standin';

// What decided a round: its count reached, one champion standing, its
// clock, or the report's cap.
export type EndedBy = 'count' | 'standing' | 'clock' | 'cap';

// One round as it was played.
export interface RoundRow {
  index: number;
  region: RegionId;
  // Seconds from the landing to the tick that decided it.
  lengthS: number;
  endedBy: EndedBy;
  firstFallS: number | null;
  // The seats best first, and by seat the count, the takedowns, the falls.
  ranking: number[];
  counts: number[];
  takedowns: number[];
  falls: number[];
  // The sides' scores, and the share of a standing bot's seconds with an
  // ally standing within ALLY_M; null and zero where each plays alone.
  scores: [number, number] | null;
  allyS: number;
  standingS: number;
  // With sides, the falls with no ally standing within ALLY_M: champions
  // who went in alone.
  loneFalls: number;
  // How the points were played (thornfray_points_gauge.ts); null in a game
  // with none.
  points: PointsRow | null;
  // How the role moved (thornfray_hunt_gauge.ts); null in a game with no
  // hunter.
  hunt: HuntRow | null;
  // What the takedowns made of the champions, and how early it was won
  // (thornfray_stature_gauge.ts).
  stature: StatureRow;
  // The falls the burn dealt with no taker.
  burned: number;
  // Bot-seconds with an enemy in sight within ENGAGE_M, and those spent
  // fighting.
  nearS: number;
  fightS: number;
  // The brain's labels in play, counted.
  decided: Record<string, number>;
  tickMs: number;
  tickMaxMs: number;
  checksum: number;
}

// One whole match.
export interface MatchRow {
  seed: number;
  game: string;
  standin: number | null;
  // Who played each seat.
  seats: SeatKind[];
  rounds: RoundRow[];
  // The match's clock: the countdowns, the rounds and their results.
  lengthS: number;
  // By seat: the end table's count and place.
  counts: number[];
  places: number[];
}

export interface Dump {
  matches: MatchRow[];
}

export interface ReportArgs {
  game: FrayGame | null;
  seeds: number;
  from: number;
  standin: boolean;
  slow: boolean;
  plain: boolean;
  dump: string;
  merge: string[];
  quiet: boolean;
}

// The command line read; a game that is unknown or not built is refused.
export function readArgs(argv: readonly string[]): ReportArgs {
  const opt = (name: string, fallback: string): string => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1]! : fallback;
  };
  const whole = (name: string, fallback: number): number => {
    const n = Number(opt(name, String(fallback)));
    return Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  const id = opt('--game', '');
  const game = id === '' ? null : (frayGameOf(id) ?? null);
  if (id !== '' && (!game || !boutKindOf(game.kind))) throw new Error(`no game ${id} to play`);
  return {
    game,
    seeds: whole('--seeds', 12),
    from: whole('--from', 1),
    standin: argv.includes('--standin'),
    slow: argv.includes('--slow'),
    plain: argv.includes('--plain'),
    dump: opt('--dump', ''),
    merge: opt('--merge', '')
      .split(',')
      .filter((x) => x.trim() !== ''),
    quiet: argv.includes('--quiet'),
  };
}

// The kinds as the report plays them: with `plain`, a takedown makes nobody
// stronger.
export function kindsOf(plain: boolean): readonly BoutKind[] {
  if (!plain) return BOUT_KINDS;
  return BOUT_KINDS.map(({ stature: _stature, ...kind }) => kind);
}

// The games the report plays: the one named, else every released one.
export function gamesOf(game: FrayGame | null): FrayGame[] {
  if (game) return [game];
  return FRAY_GAMES.filter((g) => g.released && boutKindOf(g.kind) !== undefined);
}

// The fighting share, read as royale_report.ts reads it: fed every tick's
// events, sampled once a second.
class FightGauge {
  nearS = 0;
  fightS = 0;
  private readonly lastHit = new Map<number, number>();

  constructor(private readonly seats: ReadonlySet<number>) {}

  onEvents(events: readonly SimEvent[], time: number): void {
    for (const e of events) {
      if (e.type !== 'damage' || e.sourceId === e.targetId) continue;
      if (this.seats.has(e.sourceId) && this.seats.has(e.targetId)) {
        this.lastHit.set(e.sourceId, time);
      }
    }
  }

  // Each bot standing: an enemy in its sight within ENGAGE_M, and whether
  // it dealt a champion damage lately.
  sample(sim: Sim, bots: Iterable<number>): void {
    const standing = [...this.seats].flatMap((id) => {
      const u = sim.units.get(id);
      return u && !u.dead ? [u] : [];
    });
    for (const id of bots) {
      const u = sim.units.get(id);
      if (!u || u.dead) continue;
      const near = standing.some(
        (o) => o.team !== u.team && dist(u.pos, o.pos) <= ENGAGE_M && sim.isVisible(u.team, o.id),
      );
      if (!near) continue;
      this.nearS++;
      if (sim.time - (this.lastHit.get(u.id) ?? Number.NEGATIVE_INFINITY) <= ENGAGED_S) {
        this.fightS++;
      }
    }
  }
}

const now = (): number => performance.now();

// The next round of a match, built and played to its end: what it was, its
// result for the ledger, and who played each seat. `standin`: the seat that
// gives no order, its bot taken away (the factory seats it as a person's).
export function playRound(
  m: ThornfrayMatch,
  factory: RoyaleSimFactory,
  standin: number | null,
  slow = false,
): { row: RoundRow; result: BoutResult; seats: SeatKind[]; simS: number } {
  const build = nextBoutBuild(m, () => null);
  if (!build) throw new Error('the match is over');
  const picks = build.seats.map((s, i): RoyaleSeatPick => {
    if (i !== standin) return s;
    const { bot: _bot, ...rest } = s;
    return rest;
  });
  const built = factory(build.seed, build.kind.base, picks, 1, build.bout);
  if (!built.bout) throw new Error('not a bout');
  const host = built.bout;
  const sim = built.sim as unknown as Sim;
  const mode = sim.royaleMode!;
  const unitIds = built.unitIds;
  const seats = unitIds.map((id, i): SeatKind => (i === standin ? 'standin' : mode.skillOf(id)));
  // Each bot seat's policy again, the same as royaleBotPolicy's with the
  // brain's labels counted: the trace never changes a decision.
  const decided: Record<string, number> = {};
  const bots = unitIds.filter((_, i) => i !== standin);
  for (const id of bots) {
    const skill = ROYALE_SKILLS[mode.skillOf(id)];
    const trace = (why: string): void => {
      if (mode.state.stage === 'play') decided[why] = (decided[why] ?? 0) + 1;
    };
    const policy: Policy = (obs, rng) =>
      (slow ? slowHunter(obs) : null) ??
      decide(obs, rng, mode.layout, skill, trace, build.kind.bots);
    sim.attachPolicy(id, policy);
  }
  const gauge = new FightGauge(new Set(unitIds));
  const b = mode.state.bout!;
  let firstFallS: number | null = null;
  let decidedAt: number | null = null;
  let tickMs = 0;
  let tickMaxMs = 0;
  let playTicks = 0;
  let allyS = 0;
  let standingS = 0;
  let loneFalls = 0;
  const points = new PointsGauge(unitIds);
  const hunt = new HuntGauge(unitIds, bots);
  const stature = new StatureGauge(unitIds);
  const cap = Math.round((mode.state.endsAt + ROUND_SLACK_S) / DT);
  while (mode.state.stage !== 'over' && sim.tickCount < cap) {
    const t0 = now();
    const events = sim.tick();
    const ms = now() - t0;
    if (mode.state.stage === 'drop') continue;
    tickMs += ms;
    playTicks++;
    tickMaxMs = Math.max(tickMaxMs, ms);
    if (decidedAt !== null) continue;
    if (b.ranking) decidedAt = sim.time;
    points.onTick(sim);
    hunt.onTick(sim, events);
    stature.onTick(sim, events);
    gauge.onEvents(events, sim.time);
    for (const e of events) {
      // A seat's fall: a summoned body's is not one.
      if (e.type !== 'death' || !unitIds.includes(e.unitId)) continue;
      firstFallS ??= sim.time - mode.state.dropEndsAt;
      const fell = sim.units.get(e.unitId)!;
      const beside = unitIds.some((id) => {
        const o = sim.units.get(id)!;
        return id !== fell.id && !o.dead && o.team === fell.team && dist(o.pos, fell.pos) <= ALLY_M;
      });
      if (b.scores && !beside) loneFalls++;
    }
    if (sim.tickCount % TICK_RATE !== 0) continue;
    gauge.sample(sim, bots);
    if (!b.scores) continue;
    points.sample(sim);
    const standing = unitIds.map((id) => sim.units.get(id)!).filter((u) => !u.dead);
    for (const u of standing) {
      if (!bots.includes(u.id)) continue;
      standingS++;
      if (standing.some((o) => o !== u && o.team === u.team && dist(o.pos, u.pos) <= ALLY_M)) {
        allyS++;
      }
    }
  }
  const result = host.result();
  const scoreTo = build.kind.scoreTo ?? Number.POSITIVE_INFINITY;
  const at = decidedAt ?? sim.time;
  let endedBy: EndedBy = 'standing';
  if (decidedAt === null) endedBy = 'cap';
  else if ((result.scores ?? result.counts).some((c) => c >= scoreTo)) endedBy = 'count';
  else if (at + 1e-9 >= mode.state.endsAt) endedBy = 'clock';
  const total = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);
  const row: RoundRow = {
    index: build.index,
    region: build.bout.region,
    lengthS: at - mode.state.dropEndsAt,
    endedBy,
    firstFallS,
    ranking: result.ranking,
    counts: result.counts,
    takedowns: result.takedowns,
    falls: result.falls,
    scores: result.scores ?? null,
    allyS,
    standingS,
    loneFalls,
    points: host.claims().length > 0 ? points.row : null,
    hunt: build.kind.hunter ? hunt.row : null,
    stature: stature.close(sim, result.ranking[0]!),
    burned: total(result.falls) - total(result.takedowns),
    nearS: gauge.nearS,
    fightS: gauge.fightS,
    decided,
    tickMs: playTicks > 0 ? tickMs / playTicks : 0,
    tickMaxMs,
    checksum: sim.checksum(),
  };
  return { row, result, seats, simS: sim.time };
}

// A whole match of a game by house bots on a match seed, its rounds chained
// through the ledger.
export function playMatch(
  matchSeed: number,
  game: FrayGame,
  factory: RoyaleSimFactory,
  standin: number | null = null,
  onRound?: (row: RoundRow) => void,
  slow = false,
  kinds?: readonly BoutKind[],
): MatchRow {
  const m = dealThornfray([], matchSeed, game, kinds);
  const rounds: RoundRow[] = [];
  let seats: SeatKind[] = [];
  let lengthS = 0;
  while (!matchOver(m.ledger)) {
    const played = playRound(m, factory, standin, slow);
    recordBout(m.ledger, played.result);
    rounds.push(played.row);
    seats = played.seats;
    lengthS += played.simS;
    onRound?.(played.row);
  }
  return {
    seed: matchSeed,
    game: game.id,
    standin,
    seats,
    rounds,
    lengthS,
    counts: matchCounts(m.ledger),
    places: matchPlaces(m),
  };
}

// The summary's figures, pure over what was played.

const sum = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);
const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? Number.NaN : sum(xs) / xs.length;
export const lowerMedian = (xs: readonly number[]): number => {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)]!;
};
export const share = (part: number, whole: number): number =>
  whole > 0 ? part / whole : Number.NaN;

// How far the winning side's score stands over the other's at the end, or
// the first seat's count over the second's.
export function marginOf(m: MatchRow): number {
  const scores = m.rounds.at(-1)?.scores;
  if (scores) return Math.abs(scores[0] - scores[1]);
  const [first, second] = [...m.counts].sort((a, b) => b - a);
  return (first ?? 0) - (second ?? 0);
}

// The Hunt over every round: the hunters of one, how long they hunt (the
// turns the end cut short left out), what a turn catches, the share of the
// turns that start as a chase, the share of the time a crowd is on the
// hunter, the seats that had it, the share that burned, what the winner
// scored, and the rounds it won with more than half its points for having
// helped, or with nothing else.
export interface HuntSummary {
  hunters: Spread;
  turnS: Spread;
  caught: number;
  chases: number;
  crowded: number;
  seats: Spread;
  stale: number;
  won: Spread;
  mostlyHelped: number;
  onlyHelped: number;
  // The turns that catch anyone, and those that do in their first SOON_S.
  catches: number;
  soon: number;
  // The hunters the dark took; and of the bots, the times one stood idle,
  // the longest, those with no blow dealt in a round, and the share of their
  // time out of the light.
  burned: number;
  idle: number;
  idleS: number;
  mute: number;
  dark: number;
}

function huntOver(rounds: readonly RoundRow[]): HuntSummary | null {
  const rows = rounds.flatMap((r) => (r.hunt ? [{ r, h: r.hunt }] : []));
  if (rows.length === 0) return null;
  const turns = rows.flatMap(({ h }) => h.turns);
  const whole = turns.filter((t) => !t.cut);
  const { felled, caught } = HUNTER.points;
  const helped = rows.map(({ r, h }) => {
    const w = r.ranking[0]!;
    const own = h.caught[w]! * caught + h.felled[w]! * felled;
    return { own, of: r.counts[w]! };
  });
  return {
    hunters: spread(rows.map(({ h }) => h.turns.length)),
    turnS: spread(whole.map((t) => t.lengthS)),
    caught: mean(turns.map((t) => t.caught)),
    chases: share(turns.filter((t) => (t.struckS ?? t.lengthS) >= CHASE_S).length, turns.length),
    crowded: share(sum(rows.map(({ h }) => h.crowdS)), sum(rows.map(({ h }) => h.huntS))),
    seats: spread(rows.map(({ h }) => h.seats)),
    stale: share(sum(rows.map(({ h }) => h.stale)), turns.length),
    won: spread(rounds.map((r) => Math.max(...r.counts))),
    mostlyHelped: share(helped.filter((x) => x.own * 2 < x.of).length, rows.length),
    onlyHelped: share(helped.filter((x) => x.own === 0).length, rows.length),
    catches: share(turns.filter((t) => t.caught > 0).length, turns.length),
    soon: share(turns.filter((t) => t.firstS !== null && t.firstS <= SOON_S).length, turns.length),
    burned: turns.filter((t) => t.burned).length,
    idle: sum(rows.map(({ h }) => h.idle.length)),
    idleS: Math.max(0, ...rows.flatMap(({ h }) => h.idle.map((i) => i.lastedS))),
    mute: sum(rows.map(({ h }) => h.mute)),
    dark: share(sum(rows.map(({ h }) => h.darkS)), sum(rows.map(({ h }) => h.botS))),
  };
}

// How strong the champions stand over every round, and how early it is won:
// the rounds whoever led at half of them won, of those somebody did, and
// those the first two takedowns' own won, of those one had both; the steps a
// standing champion has, and the strongest standing; the share of the time
// one stands powerful, and one alone above the rest; and how long a powerful
// one lasts.
export interface StatureSummary {
  halfLed: [won: number, of: number];
  firstTwo: [won: number, of: number];
  steps: number;
  top: number;
  power: number;
  alone: number;
  lifeS: number;
}

function statureOver(rounds: readonly RoundRow[]): StatureSummary {
  const rows = rounds.map((r) => r.stature);
  const of = (key: 'halfLed' | 'firstTwo'): [number, number] => [
    rows.filter((r) => r[key] === true).length,
    rows.filter((r) => r[key] !== null).length,
  ];
  const all = (read: (r: StatureRow) => number): number => sum(rows.map(read));
  return {
    halfLed: of('halfLed'),
    firstTwo: of('firstTwo'),
    steps: share(
      all((r) => r.stepS),
      all((r) => r.standS),
    ),
    top: share(
      all((r) => r.topS),
      all((r) => r.sampledS),
    ),
    power: share(
      all((r) => r.powerS),
      all((r) => r.standS),
    ),
    alone: share(
      all((r) => r.aloneS),
      all((r) => r.sampledS),
    ),
    lifeS: share(
      all((r) => r.powerLifeS),
      all((r) => r.powerFalls),
    ),
  };
}

// One game over every match of it played.
export interface GameSummary {
  game: string;
  matches: number;
  matchS: { min: number; median: number; max: number };
  roundS: { min: number; median: number; max: number };
  endedBy: Record<EndedBy, number>;
  firstFallS: number;
  // Takedowns a round, and falls to the burn alone.
  takedowns: number;
  burned: number;
  margin: number;
  // With sides: the share of a bot's standing time with an ally in reach,
  // and how often side 0 won.
  allyShare: number;
  loneFalls: number;
  sideZero: number;
  // The points over every round, a round's share of each; null with none.
  points: PointsRow | null;
  hunt: HuntSummary | null;
  stature: StatureSummary;
  // Mean place (1 the first) and wins, by who played the seat.
  places: Partial<Record<SeatKind, { place: number; wins: number; seats: number }>>;
  nearS: number;
  fightS: number;
  decided: Record<string, number>;
  tickMs: number;
  tickMaxMs: number;
}

interface Spread {
  min: number;
  median: number;
  max: number;
}

const spread = (xs: readonly number[]): Spread => ({
  min: Math.min(...xs),
  median: lowerMedian(xs),
  max: Math.max(...xs),
});

function pointsOver(rounds: readonly RoundRow[]): PointsRow | null {
  const rows = rounds.flatMap((r) => (r.points ? [r.points] : []));
  const [first] = rows;
  if (!first) return null;
  const out = { ...first };
  for (const key of Object.keys(out) as (keyof PointsRow)[]) {
    out[key] = sum(rows.map((r) => r[key])) / rows.length;
  }
  return out;
}

export function gameSummary(matches: readonly MatchRow[], game: string): GameSummary | null {
  const of = matches.filter((m) => m.game === game);
  if (of.length === 0) return null;
  const rounds = of.flatMap((m) => m.rounds);
  const endedBy: GameSummary['endedBy'] = { count: 0, standing: 0, clock: 0, cap: 0 };
  for (const r of rounds) endedBy[r.endedBy]++;
  const places: GameSummary['places'] = {};
  for (const m of of) {
    m.seats.forEach((who, seat) => {
      const row = places[who] ?? { place: 0, wins: 0, seats: 0 };
      row.place += m.places[seat]!;
      row.seats++;
      if (m.places[seat] === 1) row.wins++;
      places[who] = row;
    });
  }
  for (const row of Object.values(places)) row.place /= row.seats;
  const decided: Record<string, number> = {};
  for (const r of rounds) {
    for (const [why, n] of Object.entries(r.decided)) decided[why] = (decided[why] ?? 0) + n;
  }
  const firsts = rounds.flatMap((r) => (r.firstFallS === null ? [] : [r.firstFallS]));
  return {
    game,
    matches: of.length,
    matchS: spread(of.map((m) => m.lengthS)),
    roundS: spread(rounds.map((r) => r.lengthS)),
    endedBy,
    firstFallS: lowerMedian(firsts),
    takedowns: mean(rounds.map((r) => sum(r.takedowns))),
    burned: mean(rounds.map((r) => r.burned)),
    margin: lowerMedian(of.map(marginOf)),
    allyShare: share(sum(rounds.map((r) => r.allyS)), sum(rounds.map((r) => r.standingS))),
    loneFalls: share(sum(rounds.map((r) => r.loneFalls)), sum(rounds.map((r) => sum(r.falls)))),
    points: pointsOver(rounds),
    hunt: huntOver(rounds),
    stature: statureOver(rounds),
    sideZero: rounds.filter((r) => r.scores && r.ranking[0]! % 2 === 0).length,
    places,
    nearS: sum(rounds.map((r) => r.nearS)),
    fightS: sum(rounds.map((r) => r.fightS)),
    decided,
    tickMs: mean(rounds.map((r) => r.tickMs)),
    tickMaxMs: Math.max(...rounds.map((r) => r.tickMaxMs)),
  };
}

// Dumps written before, joined.
export function mergeDumps(dumps: readonly Dump[]): Dump {
  return { matches: dumps.flatMap((d) => d.matches) };
}

// The printing.

const clock = (s: number): string => {
  if (!Number.isFinite(s)) return '-';
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const pct = (x: number): string => (Number.isNaN(x) ? '-' : `${(100 * x).toFixed(1)}%`);
const num = (x: number, digits = 1): string => (Number.isNaN(x) ? '-' : x.toFixed(digits));
const range = (r: { min: number; median: number; max: number }): string =>
  `${clock(r.min)} to ${clock(r.max)}, median ${clock(r.median)}`;
const SEAT_KINDS: readonly SeatKind[] = ['strong', 'normal', 'gentle', 'standin'];

export function roundLine(r: RoundRow): string {
  return (
    `  round ${r.index + 1} in ${r.region}: ${r.endedBy} at ${clock(r.lengthS)}, ` +
    `first fall ${r.firstFallS === null ? '-' : clock(r.firstFallS)}, ` +
    `${sum(r.takedowns)} takedowns, ${r.burned} burned, ` +
    (r.scores ? `sides ${r.scores.map((c) => num(c, 0)).join(' to ')}, ` : '') +
    (r.hunt ? `${r.hunt.turns.length} hunters over ${r.hunt.seats} seats, ` : '') +
    `fighting ${pct(share(r.fightS, r.nearS))}, counts ${r.counts.map((c) => num(c, 0)).join(' ')}, ` +
    `tick ${num(r.tickMs, 2)} ms`
  );
}

export function matchLine(m: MatchRow): string {
  const winner = m.places.indexOf(1);
  return (
    `${m.game} seed ${m.seed}: ${clock(m.lengthS)}, seat ${winner} (${m.seats[winner]}) wins on ` +
    `${num(m.counts[winner] ?? 0, 0)}, margin ${num(marginOf(m), 0)}` +
    (m.standin !== null ? `; the stand-in is place ${m.places[m.standin]}` : '')
  );
}

export function formatSummary(dump: Dump): string {
  const out: string[] = [];
  for (const id of new Set(dump.matches.map((m) => m.game))) {
    const g = gameSummary(dump.matches, id)!;
    out.push(`${id}: ${g.matches} matches`);
    out.push(`  a match ${range(g.matchS)}; a round ${range(g.roundS)}`);
    out.push(
      `  decided by its count ${g.endedBy.count}, one standing ${g.endedBy.standing}, ` +
        `its clock ${g.endedBy.clock}` +
        (g.endedBy.cap > 0 ? `, CUT AT THE CAP ${g.endedBy.cap}` : ''),
    );
    out.push(
      `  a round: first fall median ${clock(g.firstFallS)}, ${num(g.takedowns)} takedowns, ` +
        `${num(g.burned)} burned; the margin's median ${num(g.margin)}`,
    );
    if (Number.isFinite(g.allyShare)) {
      out.push(
        `  with sides: an ally within ${ALLY_M} m ${pct(g.allyShare)} of a bot's standing time; ` +
          `${pct(g.loneFalls)} of the falls with none; side 0 won ${g.sideZero} of ${g.matches}`,
      );
    }
    if (g.points) {
      const p = g.points;
      out.push(
        `  the points, a round: ${num(p.taken)} taken; ${num(p.attacks)} attacks on a held one, ` +
          `${num(p.repelled)} failed, ${num(p.lostDefended)} lost with a defender there; ` +
          `${num(p.idleS)} bot-seconds idle on one in peace; a side all on one ` +
          `${pct(share(p.allOnOneS, p.sideS))} of the time`,
      );
    }
    if (g.hunt) {
      const h = g.hunt;
      const of = (r: Spread): string =>
        `${num(r.min, 0)} to ${num(r.max, 0)}, median ${num(r.median, 0)}`;
      out.push(
        `  the hunt, a round: hunters ${of(h.hunters)}; different seats ${of(h.seats)}; ` +
          `the winner's points ${of(h.won)}, mostly for helping ${pct(h.mostlyHelped)}, ` +
          `for nothing else ${pct(h.onlyHelped)}`,
        `  a turn: ${num(h.turnS.min, 0)} to ${num(h.turnS.max, 0)} s, median ` +
          `${num(h.turnS.median, 1)} s; ${num(h.caught, 2)} caught; ${pct(h.chases)} start with ` +
          `${CHASE_S} s unstruck; ${pct(h.stale)} burn; ${CROWD} or more within ${CROWD_M} m ` +
          `${pct(h.crowded)} of the time`,
        `  a turn's first catch: ${pct(h.catches)} make one, ${pct(h.soon)} within ${SOON_S} s`,
        `  the bots: ${h.idle} stood idle ${IDLE_S} s or more while one hunted (at most ` +
          `${num(h.idleS, 0)} s), ${h.mute} dealt no blow in a round, ${pct(h.dark)} of their ` +
          `time in the dark, ${h.burned} hunters fell to it`,
      );
    }
    const s = g.stature;
    const won = ([n, of]: [number, number]): string => `${n} of ${of} (${pct(share(n, of))})`;
    out.push(
      `  won by who led at half of it ${won(s.halfLed)}, by who had the first two takedowns ` +
        `${won(s.firstTwo)}`,
      `  strength: ${num(s.steps, 2)} steps standing, the strongest ${num(s.top, 2)}; powerful ` +
        `${pct(s.power)} of the time, for ${num(s.lifeS)} s; one alone above the rest ` +
        `${pct(s.alone)}`,
    );
    const placed = SEAT_KINDS.filter((w) => g.places[w]).map((w) => {
      const p = g.places[w]!;
      return `${w} ${num(p.place)} (${p.wins} wins of ${p.seats})`;
    });
    out.push(`  mean place: ${placed.join(', ')}`);
    out.push(
      `  fighting ${pct(share(g.fightS, g.nearS))} of ${g.nearS} bot-seconds with an enemy ` +
        `within ${ENGAGE_M} m in sight`,
    );
    const all = sum(Object.values(g.decided));
    const top = Object.entries(g.decided)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([why, n]) => `${why} ${pct(share(n, all))}`);
    out.push(`  decided: ${top.join(', ')}`);
    out.push(`  tick ${num(g.tickMs, 2)} ms mean, ${num(g.tickMaxMs, 1)} ms at most`);
  }
  return out.join('\n');
}
