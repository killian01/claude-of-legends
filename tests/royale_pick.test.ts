// The battle royale's quick pick (src/ui/royale_pick_rules.ts): it opens on
// the pick last played, kept to what still exists, Random always changes
// the champion, and the sigils toggle the way champion select's do.

import { describe, expect, it } from 'vitest';
import type { Progress } from '../src/net/progress';
import { pickAim } from '../src/render/pick_spell';
import { CHAMPION_LIST, CHAMPIONS, DEFAULT_CHAMPION_ID } from '../src/sim/content/champions';
import { planetTuning } from '../src/sim/content/royale_tuning';
import { SIGIL_LIST } from '../src/sim/content/sigils';
import { SKINS } from '../src/sim/content/skins';
import { championGoal, nextPlay, seatNotice } from '../src/ui/champion_goal';
import { describeCast } from '../src/ui/describe';
import {
  DEFAULT_SIGILS,
  FIRST_ROYALE_CHAMPION,
  guardHint,
  initialPick,
  pickChampion,
  pickColumns,
  pickReady,
  randomChampion,
  toggleSigil,
  withChampion,
  withCrew,
} from '../src/ui/royale_pick_rules';

describe('the champion behind the next game', () => {
  it('switches record with the champion and mode, keeps a zero and caps mastery', () => {
    const p: Progress = {
      champions: {
        dain: { games: 2, wins: 0, best: { respawn: 0, one_life: 3 } },
        vesk: { games: 32, wins: 9, best: { respawn: 14 } },
      },
    };
    expect(championGoal(null, 'dain', 'respawn')).toBe('');
    expect(championGoal(p, 'sylra', 'respawn')).toBe('');
    expect(championGoal(p, 'dain', 'respawn')).toBe('1 game to Adept · Best 0');
    expect(championGoal(p, 'vesk', 'respawn')).toBe('Legend · 32 games · Best 14');
    expect(championGoal(p, 'dain', 'one_life')).toBe('1 game to Adept · Best 3');
    expect(championGoal(p, 'dain', 'thornfray')).toBe('1 game to Adept');
    expect(seatNotice('dain', 'vesk', 'Vesk, the Longshot')).toContain('playing Vesk');
    expect(seatNotice('dain', 'dain', 'Dain, Emberfist')).not.toContain('taken');
  });
  it('gives each released champion a different move for the opening kit', () => {
    const plays = CHAMPION_LIST.map((c) => nextPlay(c.id));
    expect(new Set(plays).size).toBe(CHAMPION_LIST.length);
    for (const play of plays) {
      expect(play).toBeTruthy();
      expect(play!.length).toBeLessThan(75);
      expect(play).not.toMatch(/\bR\b/);
    }
    expect(nextPlay('unknown')).toBeUndefined();
  });
});

const ROSTER = CHAMPION_LIST.map((c) => c.id);
const SIGIL_IDS = SIGIL_LIST.map((s) => s.id);
const skinsOf = (id: string): number => SKINS[id]?.length ?? 1;
const open = (memory: Parameters<typeof initialPick>[0]) =>
  initialPick(memory, ROSTER, skinsOf, SIGIL_IDS, DEFAULT_CHAMPION_ID);

describe('the quick pick', () => {
  it('offers the thirteen champions of the roster', () => {
    expect(ROSTER).toHaveLength(13);
  });

  it('opens on the pick last played', () => {
    const last = { championId: 'torv', skin: 2, sigils: ['zephyr', 'sear'] as [string, string] };
    expect(open(last)).toEqual(last);
  });

  it('switches the W hint, spell description and preview together as Dain changes crew', () => {
    const first = initialPick(null, ROSTER, skinsOf, SIGIL_IDS, FIRST_ROYALE_CHAMPION);
    const solo = pickChampion(first)!;
    expect(guardHint(solo)).toBe('W · Brief shield in place');
    const guard = solo.abilities.W;
    expect(describeCast(guard.spec, guard.castRange).join(' ')).toMatch(/On yourself.*shield/i);
    expect(pickAim(solo, 'W').reach).toBe(0);

    for (const crew of [3, 5] as const) {
      const team = withCrew(first, crew);
      const dain = pickChampion(team)!;
      expect(dain).toBe(CHAMPIONS.dain);
      expect(guardHint(dain)).toBe('W · Jump to an ally');
      const jump = dain.abilities.W;
      expect(describeCast(jump.spec, jump.castRange).join(' ')).toContain('Jumps to an ally');
      expect(pickAim(dain, 'W').reach).toBeGreaterThan(0);
      // Solo and Thornfray both clear the remembered crew before showing the pick.
      expect(pickChampion(withCrew(team, 1))).toBe(solo);
    }
    const archer = pickChampion(withChampion(first, 'ashvyn'));
    expect(archer).toBe(CHAMPIONS.ashvyn);
    expect(guardHint(archer)).toBe('');
  });

  it('opens on the house default the first time', () => {
    expect(open(null)).toEqual({
      championId: DEFAULT_CHAMPION_ID,
      skin: 0,
      sigils: DEFAULT_SIGILS,
    });
    expect(DEFAULT_SIGILS.every((id) => SIGIL_IDS.includes(id))).toBe(true);
  });

  it("opens a browser's first battle royale on a sturdier fighter than the Mage", () => {
    const first = initialPick(null, ROSTER, skinsOf, SIGIL_IDS, FIRST_ROYALE_CHAMPION);
    expect(first.championId).toBe('dain');
    expect(ROSTER).toContain(FIRST_ROYALE_CHAMPION);
    const dain = CHAMPIONS[FIRST_ROYALE_CHAMPION]!;
    const sylra = CHAMPIONS[DEFAULT_CHAMPION_ID]!;
    expect(sylra.role).toBe('Mage');
    expect(dain.role).not.toBe('Mage');
    // More health on the planet at every level, the planet's scale with it.
    const hpAt = (c: typeof dain, level: number) =>
      (c.base.hp + c.growth.hp * (level - 1)) * planetTuning(c.id).hp;
    for (const level of [1, 3, 6, 9]) expect(hpAt(dain, level)).toBeGreaterThan(hpAt(sylra, level));
    // A pick remembered still wins over it.
    const last = { championId: 'torv', skin: 0, sigils: DEFAULT_SIGILS };
    expect(initialPick(last, ROSTER, skinsOf, SIGIL_IDS, FIRST_ROYALE_CHAMPION).championId).toBe(
      'torv',
    );
  });

  it('keeps what still exists of a pick and drops the rest', () => {
    expect(open({ championId: 'gone', skin: 1, sigils: ['zephyr', 'sear'] })).toEqual({
      championId: DEFAULT_CHAMPION_ID,
      skin: 0,
      sigils: ['zephyr', 'sear'],
    });
    expect(open({ championId: 'torv', skin: 99, sigils: ['zephyr', 'nope'] })).toEqual({
      championId: 'torv',
      skin: 0,
      sigils: DEFAULT_SIGILS,
    });
  });

  it('changes the champion on Random, whatever the draw', () => {
    for (const roll of [0, 0.25, 0.5, 0.99999]) {
      const next = randomChampion(ROSTER, 'torv', roll);
      expect(next).not.toBe('torv');
      expect(ROSTER).toContain(next);
    }
    const seen = new Set(
      Array.from({ length: 9 }, (_, i) => randomChampion(ROSTER, 'torv', i / 9)),
    );
    expect(seen.size).toBe(9);
    expect(randomChampion(['torv'], 'torv', 0.5)).toBe('torv');
  });

  it('toggles sigils two at a time, the older leaving', () => {
    expect(toggleSigil(['riftstep', 'mend'], 'mend')).toEqual(['riftstep']);
    expect(toggleSigil(['riftstep'], 'sear')).toEqual(['riftstep', 'sear']);
    expect(toggleSigil(['riftstep', 'mend'], 'sear')).toEqual(['mend', 'sear']);
    expect(pickReady(['riftstep'])).toBe(false);
    expect(pickReady(['riftstep', 'mend'])).toBe(true);
  });

  it("starts a new champion on its first skin, since skins are the champion's own", () => {
    const pick = { championId: 'torv', skin: 2, sigils: DEFAULT_SIGILS };
    expect(withChampion(pick, 'vesk')).toEqual({
      championId: 'vesk',
      skin: 0,
      sigils: DEFAULT_SIGILS,
    });
    expect(withChampion(pick, 'torv')).toBe(pick);
  });
});

describe('the quick pick lays the roster in two rows', () => {
  it('fits every released champion in two rows', () => {
    const cols = pickColumns(CHAMPION_LIST.length);
    expect(cols * 2).toBeGreaterThanOrEqual(CHAMPION_LIST.length);
    expect(cols * 2 - CHAMPION_LIST.length).toBeLessThan(2);
  });

  it('adds a column for each second champion', () => {
    expect(pickColumns(10)).toBe(5);
    expect(pickColumns(11)).toBe(6);
    expect(pickColumns(12)).toBe(6);
    expect(pickColumns(13)).toBe(7);
    expect(pickColumns(0)).toBe(1);
  });
});
