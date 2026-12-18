// A dev harness for the battle royale's screens, on the dev server only
// (src/main.ts loads it behind import.meta.env.DEV and ?royale-ui-demo,
// so a build never carries it): the quick pick, the home's row, and the
// HUD and the end screens over an offline match on the Star Orchard fed
// mock royale state, for the browser checks to look at before the server
// and the planet exist. Nothing here is reachable from the production UI.
//
// ?royale-ui-demo=<scene>: pick, pick-one, home, drop (with a Graft
// offer), calm (with the status chips and a Heartwood offer), closing,
// out, wash and wash-globe (a Respawn death's wash with the goal's line,
// and its wait's globe), low (the champion low on health, the guide's
// low-health step), end-one, end-respawn, moments (the loud
// moments: the Seedfalls' edge arrows, the Clamors, the feed folding, the
// run's spotlight, the cache's ritual and the loot's words, the Dusk's
// pill, every new block faked), land and land-one (the drop, then the
// landing in Respawn and in One life: the win card and the win line),
// and end-teams: the 5v5's end screen over the same match played as two
// teams of five, every build full. A Thornfray's (ADR 0035): bout (a
// Starglean bout landing then playing, its card, its top line and its
// chip), lull (the third Lull: the last bout's end beat, then the card),
// lull-prize (the viewer took the last bout: the Graft cards open over the
// globe, the card folded), lull-final (the sixth Lull), and thornfray_end.

import { missionsAt } from '../net/missions';
import { orchardSim } from '../net/replay';
import type { RoyaleNote } from '../net/royale_client';
import type {
  BoutStart,
  BoutTableRow,
  RoyaleResult,
  SnapClamor,
  SnapGraftOffer,
  SnapRoyale,
  SnapSeedfall,
  ThornfrayEndRow,
  ThornfrayResult,
} from '../net/royale_wire';
import { whenChampionModelsReady } from '../render/champions';
import { setRoyaleProjector } from '../render/royale_cues';
import { attachBot } from '../sim/content/bots';
import { ITEM_LIST } from '../sim/content/items';
import type { RoyaleVariant } from '../sim/royale/types';
import type { ScoreRow } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { AuthedAccount } from '../ui/auth';
import { showHome } from '../ui/home_screen';
import { Hud } from '../ui/hud';
import { drawMastery } from '../ui/match_honors';
import { showRoyalePick } from '../ui/royale_pick';
import { DEFAULT_SIGILS } from '../ui/royale_pick_rules';
import type { IWorld } from '../world_api';
import { startPresentation } from './boot';
import { installNav } from './nav';
import { loadStarOrchardTerrain } from './star_orchard';
import { loadStarOrchard } from './star_orchard_records';

// Invented names for the mock seats, every other one a bot.
const NAMES = [
  'Kestrel',
  'Ashgrove',
  'Morrow',
  'Tamsin',
  'Vireo',
  'Halden',
  'Quill',
  'Sorrel',
  'Bramwell',
];

const ROSTER = [
  'torv',
  'vesk',
  'sylra',
  'dain',
  'maera',
  'fenn',
  'korrath',
  'elowen',
  'rhoka',
  'nisk',
  'ostrand',
  'ysmer',
];

// A Thornfray's table for the mock seats: the viewer on seat 0 (unit id
// `self`), the others on 1 to 7 (`others`), at bout `b`, its kinds
// alternating, the prize to `prize` when one is offered.
function boutStart(
  b: number,
  self: number,
  others: readonly number[],
  prize: number | null,
): BoutStart {
  const bushels = [9, 14, 6, 11, 3, 17, 0, 5];
  const last = [4, 5, 1, 3, 0, 2, 0, 0];
  const seats = bushels.map((n, seat) => ({ seat, n }));
  seats.sort((a, c) => c.n - a.n || a.seat - c.seat);
  const t: BoutTableRow[] = seats.map(({ seat, n }) => [
    seat,
    seat === 0 ? self : (others[seat - 1] ?? seat),
    seat === 0 ? 'Wanderer 4821' : (NAMES[seat - 1] ?? 'Seat'),
    seat === 0 ? 'ashvyn' : (ROSTER[seat - 1] ?? 'torv'),
    seat !== 0 && seat % 2 === 1 ? 1 : 0,
    b === 0 ? 0 : n,
    b === 0 ? 0 : (last[seat] ?? 0),
    b === 0 ? 0 : Math.floor(n / 9),
  ]);
  return {
    b,
    k: ['lastwick', 'starglean', 'lastwick', 'starglean', 'lastwick', 'starglean'],
    s: 0,
    t,
    ...(prize !== null && b > 0 ? { p: prize } : {}),
  };
}

function thornfrayResult(): ThornfrayResult {
  const start = boutStart(5, 1, [2, 3, 4, 5, 6, 7, 8], null);
  const table = start.t.map(
    (row, i): ThornfrayEndRow => [row[0], row[2], row[3], row[4], row[5] + (8 - i), row[7]],
  );
  const place = table.findIndex((row) => row[0] === 0) + 1;
  return {
    t: 'thornfray_result',
    place,
    of: 8,
    seat: 0,
    bushels: table[place - 1]?.[4] ?? 0,
    won: table[place - 1]?.[5] ?? 0,
    points: 75,
    table,
    bouts: [
      { k: 'lastwick', pl: 1, paid: 5 },
      { k: 'starglean', pl: 4, paid: 2 },
      { k: 'lastwick', pl: 6, paid: 0 },
      { k: 'starglean', pl: 2, paid: 4 },
      { k: 'lastwick', pl: 5, paid: 1 },
      { k: 'starglean', pl: 3, paid: 6 },
    ],
    replays: [11, 12, 13, 14, 15, 16],
  };
}

function result(v: RoyaleVariant, place: number, score: number): RoyaleResult {
  return {
    t: 'royale_result',
    v,
    place,
    of: 50,
    score,
    winner: 'Kestrel',
    top: [14, 12, 10, 8, 6, 5, 4, 3, 2, 1].slice(0, v === 'one_life' ? 5 : 10).map((s, i) => ({
      name: i + 1 === place ? 'Wanderer 4821' : (NAMES[i % NAMES.length] ?? 'Seat'),
      championId: i + 1 === place ? 'ashvyn' : (ROSTER[i % ROSTER.length] ?? 'torv'),
      score: i + 1 === place ? score : s,
      bot: i + 1 !== place && i % 2 === 0,
    })),
    grafts: ['thornhide', 'keen_edge', 'keen_edge', 'chainsap'],
    // Respawn: the best the line kept before, for the card's best line, and
    // a drop-in's count since landing with its near miss, so the card shows
    // every line it can.
    ...(v === 'respawn'
      ? {
          bestBefore: 12,
          held: 372,
          gap: { name: 'Morrow', by: 2 },
          window: { rank: place, of: 41, score },
        }
      : {}),
  };
}

export async function runRoyaleDemo(container: HTMLElement): Promise<void> {
  installNav();
  const scene = new URLSearchParams(window.location.search).get('royale-ui-demo') || 'calm';
  if (scene === 'pick' || scene === 'pick-one') {
    showRoyalePick(container, {
      variant: scene === 'pick' ? 'respawn' : 'one_life',
      initial: { championId: 'ashvyn', skin: 1, sigils: [...DEFAULT_SIGILS] },
      onPlay: (pick) => console.log('play', JSON.stringify(pick)),
      onBack: () => console.log('back'),
    });
    return;
  }
  if (scene === 'progress') {
    const { progressDemo } = await import('./progress_demo');
    progressDemo(container);
    return;
  }
  if (scene === 'home') {
    const account: AuthedAccount = {
      id: 1,
      name: 'Demo',
      rating: 1000,
      ratedGames: 0,
      email: null,
      emailConfirmed: false,
      discord: null,
    };
    const choice = await showHome(container, account);
    console.log('home', JSON.stringify(choice));
    return;
  }

  const orchard = await loadStarOrchard();
  const recap = scene === 'recap';
  const sim = orchardSim(orchard, 7);
  const self = sim.addChampion(0, undefined, 'ashvyn', 1);
  self.sigils = [...DEFAULT_SIGILS];
  sim.setLevel(self.id, 3);
  for (const key of ['Q', 'W', 'E'] as const) sim.levelAbility(self.id, key);
  // The 5v5's end: four beside the viewer and five against, every bag full.
  const teams = scene === 'end-teams' || recap;
  const others: Unit[] = [];
  for (const [i, championId] of (teams ? ROSTER.slice(0, 9) : ROSTER).entries()) {
    const near = { x: self.pos.x + 4 + (i % 3) * 2, z: self.pos.z + 3 + Math.floor(i / 3) * 2 };
    const team = teams ? (i < 5 ? 1 : 0) : i < 2 ? 1 : ((i % 2) as 0 | 1);
    const u = sim.addChampion(team, i < 2 ? near : undefined, championId);
    attachBot(sim, u.id, 'laner');
    others.push(u);
  }
  if (teams) {
    const full = ITEM_LIST.filter((i) => i.tier === 2);
    for (const [i, u] of [self, ...others].entries()) {
      u.kills = (i * 3) % 11;
      u.deaths = (i * 5) % 7;
      u.assists = (i * 7) % 13;
      sim.setLevel(u.id, 11 + (i % 7));
      for (let k = 0; k < 6; k++) u.items.push(full[(i + k) % full.length]!.id);
    }
  }
  const names = new Map<number, { name: string; bot: boolean }>();
  names.set(self.id, { name: 'Wanderer 4821', bot: false });
  for (const [i, u] of others.entries()) {
    names.set(u.id, { name: NAMES[i] ?? 'Seat', bot: i % 2 === 0 });
  }

  // A Thornfray's scenes: the bout shown, its kind's rule set.
  const tfBout: Record<string, number> = {
    bout: 3,
    lull: 2,
    'lull-prize': 3,
    'lull-final': 5,
    thornfray_end: 5,
  };
  const tf = tfBout[scene] !== undefined;
  const variant: RoyaleVariant = tf
    ? scene === 'lull'
      ? 'one_life'
      : 'respawn'
    : scene === 'closing' ||
        scene === 'out' ||
        scene === 'end-one' ||
        scene === 'moments' ||
        scene === 'land-one'
      ? 'one_life'
      : 'respawn';
  // The landing: the drop for LAND_AT seconds on the wall clock from the
  // first look at the state (a software renderer steps the sim slower than
  // real time), then play from the match time it came at.
  const landing = scene === 'land' || scene === 'land-one' || scene === 'bout';
  const LAND_AT = 6;
  let firstLook: number | null = null;
  let landedAt: number | null = null;
  const dropLeft = (): number => {
    const now = performance.now();
    firstLook ??= now;
    return Math.max(0, LAND_AT - (now - firstLook) / 1000);
  };
  const moments = scene === 'moments';
  // A Respawn death's wash, and its wait's globe a second in.
  const wash = scene === 'wash' || scene === 'wash-globe';
  // The loud moments' blocks, faked: two Seedfalls (one called and one
  // landed), a Clamor every two seconds, a Lodestar's mark.
  const seedfalls = (t: number): SnapSeedfall[] => [
    [1, -60, 50, 10, t + 12, 0],
    [2, 50, 60, -20, t - 3, 1],
  ];
  let clamors: SnapClamor[] = [];
  if (moments) {
    // The two Seedfalls off the screen: one to the left, one behind the
    // camera; the screen is the stage's.
    setRoyaleProjector({
      project: (p) => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        return p.x < 0
          ? { x: -0.4 * w, y: 0.35 * h, behind: false }
          : { x: 0.62 * w, y: 0.2 * h, behind: true };
      },
      bearing: () => 0.8,
      self: () => ({ x: 0, y: 80, z: 0 }),
      view: () => ({ width: window.innerWidth, height: window.innerHeight }),
    });
  }
  const leader = others[0]!;
  // A Graft offer open for ten seconds out of every twelve (CONTEXT.md:
  // Graft); a pick hides it until the next.
  const offer = (g: SnapGraftOffer['g'], c: SnapGraftOffer['c'], t: number) =>
    t % 12 < 10 ? { offer: { g, c, u: Math.floor(t / 12) * 12 + 10 } } : {};
  const state = (): SnapRoyale & { caches: [] } => {
    const t = sim.time;
    if (tf) return boutState((performance.now() - opened) / 1000);
    const base = {
      v: variant,
      de: 0,
      end: 600,
      alive: 37,
      people: 2,
      caches: [] as [],
    };
    const left = landing && landedAt === null ? dropLeft() : 0;
    if (landing && landedAt === null && left <= 0) landedAt = t;
    if (scene === 'drop' || (landing && landedAt === null)) {
      return {
        ...base,
        st: 'drop',
        de: landing ? t + left : 9.5,
        alive: 50,
        dusk: { p: 0, c: [0, 80, 0], r: 160, pe: 99.5, sh: 0, b: 0 },
        ...offer('bough', ['second_breath', 'stoneblood', 'thornhide'], t),
      };
    }
    if (scene === 'calm' || scene === 'low' || scene === 'end-respawn' || wash || landing) {
      return {
        ...base,
        st: 'play',
        de: landedAt ?? 0,
        dusk: { p: 0, c: [0, 80, 0], r: 160, pe: 65, sh: 0, b: 0 },
        score: 4,
        // Respawn's rank, for the count and the win line.
        ...(variant === 'respawn' ? { rk: 11, gap: 2 } : {}),
        leader: { i: leader.id, s: 9, ...(Math.floor(t / 4) % 2 === 0 ? { at: [0, 80, 0] } : {}) },
        opening: { c: 3, since: Math.floor(t / 2.5) * 2.5 },
        gr: ['hunters_eye', 'keen_edge'],
        ...offer('heartwood', ['reaping_graft', 'chainsap', 'overgrowth'], t),
      };
    }
    if (moments) {
      return {
        ...base,
        st: 'play',
        dusk: { p: 3, c: [0, 80, 0], r: 40, pe: t + 18, sh: 1, b: 0.03 },
        opening: { c: 3, since: Math.floor(t / 3) * 3, d: 2 },
        sf: seedfalls(t),
        cl: clamors,
        mk: [[leader.id, 'lodestar', 0, 80, 0, t]],
        ...offer('sprout', ['keen_edge', 'quick_sap', 'deep_roots'], t),
      };
    }
    return {
      ...base,
      st: 'play',
      dusk: { p: 3, c: [0, 80, 0], r: 40, pe: 18, sh: 1, b: 0.04 },
      place: scene === 'out' ? 37 : undefined,
    };
  };
  // A Thornfray's mode block: the Lull (the drop held open, a Graft offer
  // for the viewer in lull-prize), or the bout landing then playing.
  const boutState = (t: number): SnapRoyale & { caches: [] } => {
    const base = { v: variant, end: 999, alive: 8, people: 1, caches: [] as [] };
    const left = landing && landedAt === null ? dropLeft() : 0;
    if (landing && landedAt === null && left <= 0) landedAt = t;
    if (scene !== 'bout' || landedAt === null) {
      return {
        ...base,
        st: 'drop',
        de: scene === 'bout' ? t + left : t + 7,
        dusk: { p: 0, c: [0, 80, 0], r: 40, pe: t + 27, sh: 0, b: 0.03 },
        ...(scene === 'lull-prize'
          ? { offer: { g: 'bough', c: ['second_breath', 'stoneblood', 'thornhide'], u: 0 } }
          : {}),
      };
    }
    return {
      ...base,
      st: 'play',
      de: landedAt,
      end: landedAt + 105,
      dusk: { p: 0, c: [0, 80, 0], r: 40, pe: landedAt + 60, sh: 0, b: 0.04 },
      score: 2,
      tf: { c: 7, pl: 2, bc: 9 },
    };
  };
  // A Thornfray's scenes run on the wall clock: a software renderer steps
  // the sim far slower than real time, and the Lull's beats are seconds.
  const opened = performance.now();
  const world = new Proxy(sim, {
    get(target, key) {
      if (key === 'time' && recap) return 1193;
      if (key === 'time' && tf) return (performance.now() - opened) / 1000;
      if (key === 'royaleView') return teams ? undefined : state;
      if (key === 'scoreboard') {
        return (): ScoreRow[] =>
          target.scoreboard().map((row) => {
            const n = names.get(row.unitId);
            return n ? { ...row, player: n.name, bot: n.bot } : row;
          });
      }
      const v = Reflect.get(target, key, target) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  }) as unknown as IWorld;

  if (recap) {
    // Isolated fixture for the actual HUD. No session, saved record or WebGL required.
    self.cs = 143;
    self.kills = 8;
    self.deaths = 2;
    self.assists = 14;
    sim.winner = 0;
    container.style.background = 'radial-gradient(ellipse at 30% 30%, #1a2a3c,#050914)';
    const hud = new Hud(container, world, self.id, self.team, () =>
      location.assign('/?landing-preview'),
    );
    hud.update();
    const card = container.querySelector<HTMLElement>('.match-honors');
    const me = world.scoreboard().find((r) => r.unitId === self.id);
    if (card && me)
      drawMastery(card, me, 'classic', {
        missions: {
          ...missionsAt(undefined, Date.now()),
          games: 2,
          takedowns: 24,
          wins: 1,
          weekStars: 4,
          stars: 8,
          frames: ['bronze'],
          equipped: 'bronze',
        },
        champions: { [me.championId]: { games: 5, wins: 3, best: { classic: 22 } } },
        last: {
          champion: me.championId,
          mode: 'classic',
          at: Date.now(),
          record: true,
          stars: 2,
          points: 88,
        },
      });
    return;
  }
  const terrain = await loadStarOrchardTerrain(orchard, () => undefined);
  await whenChampionModelsReady([], () => undefined);
  const pres = startPresentation(
    container,
    world,
    self.id,
    self.team,
    (action) => console.log('exit', action),
    { terrain, mode: 'online', guest: true, guide: 'play', ...(teams ? {} : { royale: variant }) },
  );
  (window as unknown as { __royaleDemo?: unknown }).__royaleDemo = { pres, sim, self };
  if (tf) {
    const b = tfBout[scene] ?? 0;
    const prize = scene === 'lull-prize' ? 0 : 5;
    pres.setBout(
      variant,
      boutStart(
        b,
        self.id,
        others.map((u) => u.id),
        prize,
      ),
    );
    if (scene === 'thornfray_end') {
      window.setTimeout(() => pres.showThornfrayResult(thornfrayResult()), 600);
    }
  }
  if (teams) {
    window.setTimeout(() => {
      // Points banked on the line, so the end screen asks for the ladder.
      for (let i = 0; i < 5; i++) pres.showPoints(10, 300 + 10 * (i + 1), 'kill');
      sim.winner = 0;
    }, 600);
  } else if (scene === 'end-one') {
    window.setTimeout(() => pres.showRoyaleResult(result('one_life', 7, 3)), 600);
  } else if (scene === 'end-respawn') {
    window.setTimeout(() => {
      // What the seat banked, for the goal across matches on the card
      // (ui/royale_goal.ts): nine takedowns, four assists, three caches,
      // on a line that held 227 points before (340 after, Level 4).
      const line = 227;
      for (let i = 0; i < 9; i++) pres.showPoints(10, line + 10 * (i + 1), 'kill');
      for (let i = 0; i < 4; i++) pres.showPoints(5, line + 90 + 5 * (i + 1), 'assist');
      for (let i = 0; i < 3; i++) pres.showPoints(1, line + 110 + i + 1, 'cache');
      self.kills = 9;
      self.assists = 4;
      pres.showRoyaleResult(result('respawn', 3, 9));
    }, 600);
  } else if (wash) {
    // Two takedowns banked before the death, for the goal's line on it.
    window.setTimeout(() => {
      for (let i = 0; i < 2; i++) pres.showPoints(10, 10 * (i + 1), 'kill');
    }, 600);
  }
  const items = ITEM_LIST.filter((i) => i.tier === 2);
  // The notices run on the wall clock: a software renderer steps the sim
  // slower than real time, and the screenshots are taken on the clock.
  const start = performance.now();
  const wall = (): number => (performance.now() - start) / 1000;
  let nextKill = 0.8;
  let nextLoot = 1.5;
  let nextLevel = 3;
  let k = 0;
  window.setInterval(() => {
    const events = sim.tick();
    const t = sim.time;
    const w = wall();
    if (scene === 'closing' || moments) (self.pos as { y?: number }).y = -80;
    if (moments && Math.floor(t * 10) % 40 === 0) clamors = [[3, 79, 4, t]];
    // The wash's champion falls a moment in, so the HUD sees the life end.
    // The low scene's champion is hurt a moment in, and stays near a quarter
    // taking a blow every 2 s, so a phone's card is in its fight fold.
    if (scene === 'low' && w >= 3) self.hp = self.maxHp * (Math.floor(w) % 2 === 0 ? 0.25 : 0.3);
    if (scene === 'out' || (wash && w >= 5)) {
      self.dead = true;
      self.hp = 0;
      self.respawnAt = t + (scene === 'wash-globe' ? 2 : 999);
    }
    const kills: { unitId: number; killerId: number }[] = [];
    for (const ev of events) {
      if (ev.type === 'death') kills.push({ unitId: ev.unitId, killerId: ev.killerId });
    }
    const royale: RoyaleNote[] = [];
    if (w >= nextKill) {
      nextKill = w + 1.2;
      k++;
      const a = others[k % others.length]!;
      const b = others[(k + 3) % others.length]!;
      // The moments: the viewer on a run (a takedown every other one), and
      // the rest of the planet folding away.
      const own = moments ? k % 2 === 0 : k % 4 === 0;
      kills.push(own ? { unitId: b.id, killerId: self.id } : { unitId: b.id, killerId: a.id });
    }
    if ((scene === 'calm' || moments || (landing && landedAt !== null)) && w >= nextLoot) {
      nextLoot = w + 2.4;
      const itemId = moments
        ? (['iron_blade', 'doombrand', 'heart_gem', 'warbrand'][k % 4] ?? 'iron_blade')
        : items[k % items.length]!.id;
      // The loot lands in the bag, as the sim equips it.
      if (self.items.length < 6) self.items.push(itemId);
      royale.push({ kind: 'loot', unitId: self.id, itemId, source: 'cache' });
    }
    // The status chips the playtest could not read ("BO", "MA x1", "AI
    // 0.1"): a camp's boost, a mark and a short lift, kept up.
    if (scene === 'calm') {
      const has = (kind: string): boolean => self.statuses.some((s) => s.kind === kind);
      if (!has('buff')) {
        self.statuses.push({ kind: 'buff', until: t + 6, msPct: 0, asPct: 0.2, armor: 0, mr: 0 });
      }
      if (!has('mark')) {
        self.statuses.push({ kind: 'mark', until: t + 4, stacks: 1, sourceId: others[0]!.id });
      }
      if (!has('airborne')) self.statuses.push({ kind: 'airborne', until: t + 0.9 });
    }
    if (scene === 'calm' && w >= nextLevel && self.level < 7) {
      nextLevel = w + 4;
      sim.setLevel(self.id, self.level + 1);
    }
    pres.onWorldTick({ kills, golds: [], casts: [], hits: [], attacks: [], royale });
  }, 50);
}
