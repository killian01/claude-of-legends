// The bout contract (CONTEXT.md: Bout; ADR 0035; docs/design/thornfray.md):
// everything one kind of bout declares, as data with references. A bout is
// one round of a Thornfray's game, and a kind its rules. A kind is one file
// beside this one, registered in one line of index.ts; what it brings of
// its own (a scorer, a goal) is a reference on it, never a case in a shared
// switch. The engine that reads every field lives under src/sim/royale/
// (the seams) and src/sim/royale/bouts/ (the plan, the ledger, the arc, the
// counts, the goals, the end, the places, the observation). Planet rules:
// out of the content fingerprint, like content/royale_tuning.ts; a kind's
// own data is fingerprinted on its own (index.ts boutFingerprint).

import type { SteadyRule } from '../../combat/steady';
import type { Vec3 } from '../../geo';
import type { Rng } from '../../rng';
import type { RegionId } from '../../royale/layout';
import type { RoyaleVariant } from '../../royale/types';
import type { SimEvent } from '../../sim';

// A kind's id: the record's and the wire's ('last_standing').
export type BoutKindId = string;

// One closing of a yard's edge, seconds from landing: the chord radius it
// closes to, when it closes and holds, and the share of maximum health
// burned each second outside meanwhile.
export interface BoutClosing {
  radius: number;
  closeFrom: number;
  closeTo: number;
  holdTo: number;
  burn: number;
}

// How a kind splits its seats: 'halves', four against four, each side
// landing and coming back on its own half of the yard and scoring together
// (royale/bouts/sides.ts); 'hunter', one against all the others, each seat
// scoring for itself and the one changing as the round goes
// (royale/bouts/hunter.ts). Absent for each alone.
export type BoutSides = 'halves' | 'hunter';

// What a champion carries while it is the hunter (sides 'hunter'), and what
// the falls are worth (royale/bouts/hunter.ts, goal_hunter.ts).
export interface BoutHunter {
  // Its health, its damage to champions and its body, as a share of its
  // own; its speed, added.
  health: number;
  damage: number;
  body: number;
  speed: number;
  // The share of a champion's health each of its attacks takes beside its
  // damage, times `damage` as the rest: every champion is frightening with
  // the role, the ones that live by their spells too.
  bite: number;
  // For its first seconds it is faster and strikes harder still: speed added
  // to its own, damage times it.
  rush: { s: number; speed: number; damage: number };
  // Seconds between the moment a champion is named, at the landing or as the
  // hunter falls, and the moment it hunts, shown to everyone: nobody hunts
  // meanwhile, and it can no more be struck than any of the hunted can by
  // another. Then the seconds nothing touches it as it starts.
  warnS: number;
  guardS: number;
  // How hard it is to hold (combat/steady.ts).
  steady: SteadyRule;
  // The share of its health a catch gives back, until it has hunted for
  // tiresS: nothing heals it from then on, so no one hunter keeps the role
  // for the round by feeding on the ones it catches.
  heal: number;
  tiresS: number;
  // Points: to the hunter for each champion caught, to whoever brings it
  // down, and to each other champion that struck it in the last strikeS.
  points: { caught: number; felled: number; struck: number };
  strikeS: number;
  // With nobody caught for this long, the share of its health it burns a
  // second.
  staleS: number;
  burn: number;
}

// What a takedown makes of a champion (CONTEXT.md: Stature;
// royale/bouts/stature.ts), in steps: how many at most; what each adds to its
// damage to champions, its health and its body, as a share of its own; the
// share of its missing health a takedown gives back, in place of the
// planet's; what a hand in one is worth; and the share of its steps a fall
// leaves.
export interface StatureRule {
  most: number;
  damage: number;
  health: number;
  body: number;
  heal: number;
  helped: number;
  keeps: number;
  // What a step is worth, in health and in damage, to the hunter of The Hunt,
  // whose own are already several champions'.
  hunter: number;
}

// A yard's edge: the burn outside it from the first second, and, when it
// closes, its closings in order (one to five, numbered from the end: the
// last is always phase 5, the dark always 6), how fast it may move and when
// the last light goes out. With no closings the edge never moves and the
// light never goes out.
export interface BoutEdge {
  burn: number;
  closing?: {
    closings: readonly BoutClosing[];
    edgeSpeed: number;
    lightOutS: number;
  };
}

// The closed set of goal primitives (ADR 0035): observed
// (ObsRoyale.bout.goals), wired and drawn by the engine for every kind.
export type GoalShape = 'circle' | 'carrier' | 'target';

export interface GoalPrimitive {
  shape: GoalShape;
  at: Vec3;
  radius: number;
  // The seat that holds it (a seat index), null when nobody does.
  holder: number | null;
}

// A goal's state on the bout: the primitives it stands and the numbers it
// keeps, plain data the mode snapshots and restores with the rest.
export interface GoalSlot {
  prims: GoalPrimitive[];
  nums: number[];
}

// Who holds a goal in a round with sides: the side holding it, the side
// taking it, how far (0 to 1), and whether both stand in it.
export interface GoalClaim {
  held: 0 | 1 | null;
  taking: 0 | 1 | null;
  share: number;
  contested: boolean;
}

// A seat as a scorer and a goal read it.
export interface BoutSeatView {
  seat: number;
  unitId: number;
  pos: Vec3 | null;
  hp: number;
  maxHp: number;
  dead: boolean;
  // A person plays it now, not its bot; and the skill it was dealt, the
  // stronger the higher (content/bots/royale_skills.ts ROYALE_SKILL_RANK).
  person: boolean;
  skill: number;
  // Untargetable (a returning champion's grace): nothing can strike it.
  untargetable: boolean;
}

// The bout as its scorer and goals see it (src/sim/royale/bouts/goals.ts
// builds it): the clocks, the seats, the counts a scorer writes, and the
// goals' slots.
export interface BoutView {
  readonly time: number;
  readonly tick: number;
  readonly landAt: number;
  // The round's index in the match, 0 for the first.
  readonly index: number;
  readonly yard: { center: Vec3; radius: number };
  // With sides: the yard's axis toward side 0's end, and each side's score,
  // which a scorer writes beside the counts; null for each alone.
  readonly axis: Vec3 | null;
  readonly scores: [number, number] | null;
  // The bout's stream (the bout's Sim is seeded with the bout's seed).
  readonly rng: Rng;
  // How many seats, and each seat's count, by seat index.
  readonly seatCount: number;
  readonly counts: number[];
  seatOf(unitId: number): number | null;
  // The side a seat scores for; null for each alone, with a hunter too.
  sideOf(seat: number): 0 | 1 | null;
  // The seat a champion's fall counts for: its killer's, when that is an
  // enemy champion; null otherwise.
  takerOf(fallenId: number, killerId: number): number | null;
  seat(seat: number): BoutSeatView | null;
  // A seat's health on the tick before this one (One life's placing).
  hpBefore(seat: number): number;
  goal(id: string): GoalSlot;
  // With a hunter: the seat that holds the role from now on, null for
  // nobody (royale/bouts/hunter.ts).
  setHunter(seat: number | null): void;
  // Every goal's primitives as they stand, in the kind's order.
  primitives(): readonly GoalPrimitive[];
}

// A kind's goal: starts and steps its primitives on the bout's stream.
export interface BoutGoal {
  id: string;
  start(bout: BoutView, rng: Rng): void;
  step(bout: BoutView, events: readonly SimEvent[]): void;
  primitives(bout: BoutView): readonly GoalPrimitive[];
  // With sides, each primitive's claim, in their order, from the goal's
  // slot; absent for a goal a seat holds.
  claims?(slot: GoalSlot): readonly GoalClaim[];
}

// A kind's count: set at landing, then fed every tick's events by the mode,
// the damage events included, writing the bout's counts only.
export interface BoutScorer {
  id: string;
  start?(bout: BoutView): void;
  onEvents(events: readonly SimEvent[], bout: BoutView): void;
}

// The tie-breaks after the count, in order (src/sim/royale/bouts/end.ts):
// fewer falls, the earlier tick the count was reached, more health (before
// the fall for a fallen seat, now for one standing), the lower seat. Every
// list ends on 'seat'.
export type BoutTie = 'falls' | 'reached' | 'health' | 'seat';

// What a kind's bots read in place of the fifty seat tunings (its numbers
// in src/sim/content/bots/bout_skills.ts, read by the brain's bout branch
// under src/sim/royale/bot/): the errand asked after the fight block, an
// entry of BOUT_CALLS (src/sim/royale/bot/bout_calls.ts), or null for
// none; the errand's health floor and reach (meters); the Dusk margin as a
// share of the skill's; the cornered light (meters: under it a bot stops
// fleeing); the nerve One life's calm adds (phase 0, unless struck; 0 for
// none); the pace (null for none, or the champions still in at each minute
// from the landing, as royale_skills.ts ONE_LIFE_PACE counts fifty).
export interface BoutBots {
  errand: string | null;
  floor: number;
  reach: number;
  duskMargin: number;
  cornered: number;
  calm: number;
  pace: readonly number[] | null;
}

export interface BoutKind {
  id: BoutKindId;
  // The version of the kind's own modules (its scorer, its goals).
  version: number;
  // The death rule: out for the round, or back in five seconds.
  base: RoyaleVariant;
  // Seconds from landing to the round's clock end.
  playS: number;
  // The count that ends the round as soon as a seat reaches it, or a side's
  // score with sides; none when absent.
  scoreTo?: number;
  sides?: BoutSides;
  // The hunter's numbers, with sides 'hunter'.
  hunter?: BoutHunter;
  // Every seat's health in the bout, as a share of the planet's (the
  // planet's ROYALE_HP_SCALE and the champion's own tuning times this); the
  // planet's when absent. The burn takes a share of the maximum, so it
  // lengthens the fights and leaves the edge's times alone.
  health?: number;
  // What a takedown makes of a champion; nothing when absent.
  stature?: StatureRule;
  // The yard: its chord radius and the regions whose heart it may stand
  // around (all six when absent).
  yard: { radius: number; regions?: readonly RegionId[] };
  edge: BoutEdge;
  goals?: readonly BoutGoal[];
  count: BoutScorer;
  ties: readonly BoutTie[];
  bots: BoutBots;
}
