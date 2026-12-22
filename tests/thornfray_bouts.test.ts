// The registries' gate (src/sim/content/bouts/index.ts and games.ts; ADR
// 0035; docs/adding-a-bout.md): every game says what to do in plain words
// that fit the screen, and a released one plays a registered kind; every
// kind registered is named by a game, plays data the engine can run, and
// carries its errand in BOUT_CALLS, its pinned round and its own test file.
// The gate runs on the fixtures' test kind too, which has none of the
// files, to show it bites. And the games a server opens
// (server/thornfray_pool.ts).

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THORNFRAY_UNRELEASED, thornfrayGames } from '../server/thornfray_pool';
import { BOUT_KINDS, boutKindOf } from '../src/sim/content/bouts';
import {
  FRAY_GAME_IDS,
  FRAY_GAMES,
  frayGameOf,
  openFrayGames,
} from '../src/sim/content/bouts/games';
import type { BoutKind } from '../src/sim/content/bouts/types';
import { BOUT_CALLS } from '../src/sim/royale/bot/bout_calls';
import { LAST_CLOSING_PHASE } from '../src/sim/royale/dusk';
import { REGION_IDS } from '../src/sim/royale/layout';
import { TEST_BOUT } from './thornfray_fixture';

// The en and the em dash, named by code so this file carries neither.
const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

const root = (rel: string) => fileURLToPath(new URL(`../${rel}`, import.meta.url));

// What a kind lacks, as a list of plain lines: empty for one that is whole.
function gaps(kind: BoutKind): string[] {
  const out: string[] = [];
  if (!FRAY_GAMES.some((g) => g.kind === kind.id)) out.push(`no game plays ${kind.id}`);
  if (kind.bots.errand !== null && !Object.hasOwn(BOUT_CALLS, kind.bots.errand)) {
    out.push(`no BOUT_CALLS entry for ${kind.id}`);
  }
  const pinned = readFileSync(root('tests/thornfray_bout_versions.test.ts'), 'utf8');
  if (!pinned.includes(`kind: '${kind.id}'`)) out.push(`no pinned round for ${kind.id}`);
  if (!existsSync(root(`tests/thornfray_bout_${kind.id}.test.ts`))) {
    out.push(`no tests/thornfray_bout_${kind.id}.test.ts`);
  }
  return out;
}

// What the engine cannot play, as a list of plain lines.
function unplayable(kind: BoutKind): string[] {
  const out: string[] = [];
  if (!/^[a-z_]+$/.test(kind.id)) out.push('an id of lowercase letters');
  if (!Number.isInteger(kind.version) || kind.version < 1) out.push('a version from 1');
  if (kind.playS < 60 || kind.playS > 300) out.push('a clock of one to five minutes');
  if (kind.scoreTo !== undefined && kind.scoreTo < 1) out.push('a count to reach');
  if (kind.edge.burn <= 0) out.push('an outside that burns');
  const closing = kind.edge.closing;
  let radius = kind.yard.radius;
  let time = 0;
  if (closing) {
    const n = closing.closings.length;
    if (n < 1 || n > LAST_CLOSING_PHASE) out.push('one to five closings');
    if (closing.edgeSpeed <= 0) out.push('an edge that moves');
  }
  for (const k of closing?.closings ?? []) {
    if (k.radius >= radius) out.push('each closing smaller than the light before');
    if (!(k.closeFrom >= time && k.closeTo > k.closeFrom && k.holdTo > k.closeTo)) {
      out.push('closings in order of time');
    }
    radius = k.radius;
    time = k.holdTo;
  }
  for (const r of kind.yard.regions ?? []) {
    if (!REGION_IDS.includes(r)) out.push(`an unknown region ${r}`);
  }
  if (kind.ties[kind.ties.length - 1] !== 'seat') out.push('tie-breaks ending on the seat');
  return out;
}

describe('the games', () => {
  it('are each named once, in the order of their ids', () => {
    expect(FRAY_GAMES.map((g) => g.id)).toEqual([...FRAY_GAME_IDS]);
    expect(new Set(FRAY_GAMES.map((g) => g.title)).size).toBe(FRAY_GAMES.length);
    for (const g of FRAY_GAMES) {
      expect(frayGameOf(g.id)).toBe(g);
      expect(g.line.length).toBeLessThan(40);
      expect(DASHES.test(g.title + g.line)).toBe(false);
      expect(g.rounds).toBeGreaterThanOrEqual(1);
    }
    expect(frayGameOf('lastwick')).toBeUndefined();
    expect(frayGameOf(3)).toBeUndefined();
  });

  it('play a registered kind once released', () => {
    expect(openFrayGames().length).toBeGreaterThan(0);
    for (const g of openFrayGames()) expect(boutKindOf(g.kind)?.id).toBe(g.kind);
  });

  it('open on a server when released, or in progress on a stack that asks for them', () => {
    expect(thornfrayGames({})).toEqual(openFrayGames());
    expect(thornfrayGames({ [THORNFRAY_UNRELEASED]: '0' })).toEqual(openFrayGames());
    // A game whose kind is not built yet stays shut either way.
    const built = FRAY_GAMES.filter((g) => boutKindOf(g.kind));
    expect(thornfrayGames({ [THORNFRAY_UNRELEASED]: ' 1 ' })).toEqual(built);
    const shut = { ...FRAY_GAMES[0]!, kind: 'nothing', released: true };
    expect(thornfrayGames({}, [shut])).toEqual([]);
    const progress = { ...frayGameOf('last_standing')!, released: false };
    expect(thornfrayGames({}, [progress])).toEqual([]);
    expect(thornfrayGames({ [THORNFRAY_UNRELEASED]: '1' }, [progress])).toEqual([progress]);
  });
});

describe('the bout registry', () => {
  it('holds distinct kinds', () => {
    const ids = BOUT_KINDS.map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const kind of BOUT_KINDS) {
    it(`finds ${kind.id} whole and playable`, () => {
      expect(gaps(kind)).toEqual([]);
      expect(unplayable(kind)).toEqual([]);
    });
  }

  it('bites: the fixtures test kind is playable and lacks every file', () => {
    expect(unplayable(TEST_BOUT)).toEqual([]);
    expect(gaps(TEST_BOUT)).toEqual([
      'no game plays testbout',
      'no pinned round for testbout',
      'no tests/thornfray_bout_testbout.test.ts',
    ]);
    const lost = { ...TEST_BOUT.bots, errand: 'wander' };
    expect(gaps({ ...TEST_BOUT, bots: lost })).toContain('no BOUT_CALLS entry for testbout');
    expect(unplayable({ ...TEST_BOUT, playS: 30, edge: { burn: 0 }, ties: ['falls'] })).toEqual([
      'a clock of one to five minutes',
      'an outside that burns',
      'tie-breaks ending on the seat',
    ]);
  });
});
