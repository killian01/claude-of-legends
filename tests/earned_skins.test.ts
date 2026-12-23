import { describe, expect, it } from 'vitest';
import { GuestStore, guestClaim } from '../server/guests';
import { complete, type Finish, history } from '../server/progress';
import {
  countTakedowns,
  earnedSkins,
  FIRST_SKIN_TAKEDOWNS,
  SKIN_TAKEDOWNS,
  skinProgress,
  takedownsOf,
  wearableSkin,
} from '../src/net/earned_skins';
import type { Mode, Progress } from '../src/net/progress';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { earnedLook, earnedSkinIndex, SKINS } from '../src/sim/content/skins';

const NOW = Date.UTC(2026, 11, 23);
const match = (champion: string, takedowns: number, mode: Mode = 'classic'): Finish => ({
  champion,
  mode,
  won: false,
  takedowns,
  points: 0,
});

describe('earned skin content', () => {
  it('every released champion has one earned skin, the fifth, with its own colours', () => {
    const spells = new Set<string>();
    for (const c of CHAMPION_LIST) {
      expect(earnedSkinIndex(c.id), c.id).toBe(4);
      expect(SKINS[c.id]!.filter((s) => s.earned).length, c.id).toBe(1);
      const look = earnedLook(c.id, 4)!;
      expect(SKINS[c.id]![4]!.body, c.id).not.toBeNull();
      spells.add(look.spell.join());
    }
    expect(spells.size).toBe(CHAMPION_LIST.length);
  });

  it('no other skin repaints anything', () => {
    for (const c of CHAMPION_LIST)
      for (let i = 0; i < 4; i++) expect(earnedLook(c.id, i), c.id).toBeNull();
    expect(earnedLook(null, 4)).toBeNull();
  });
});

describe('earning', () => {
  it('the first skin of a person comes sooner than the others', () => {
    const p: Progress = { champions: {} };
    complete(p, match('dain', FIRST_SKIN_TAKEDOWNS - 1), NOW);
    expect(skinProgress(p, 'dain')).toEqual({ takedowns: 49, goal: 50, earned: false });
    complete(p, match('dain', 1), NOW);
    expect(p.skinStep).toMatchObject({ before: 49, after: 50, goal: 50, unlocked: true });
    expect(skinProgress(p, 'dain').earned).toBe(true);
    complete(p, match('sylra', FIRST_SKIN_TAKEDOWNS), NOW);
    expect(skinProgress(p, 'sylra')).toEqual({ takedowns: 50, goal: 200, earned: false });
    complete(p, match('sylra', SKIN_TAKEDOWNS - FIRST_SKIN_TAKEDOWNS), NOW);
    expect(p.skinStep).toMatchObject({ champion: 'sylra', goal: 200, unlocked: true });
    expect([...earnedSkins(p)].sort()).toEqual(['dain', 'sylra']);
  });

  it('counts a match once, on the champion played', () => {
    const p: Progress = { champions: {} };
    complete(p, match('dain', 5), NOW);
    complete(p, match('dain', 3), NOW);
    complete(p, match('torv', 2), NOW);
    expect(takedownsOf(p, 'dain')).toBe(8);
    expect(takedownsOf(p, 'torv')).toBe(2);
  });

  it('counts three for one where everybody comes back within seconds', () => {
    const p: Progress = { champions: {} };
    complete(p, match('dain', 8, 'respawn'), NOW);
    expect(p.skinStep).toMatchObject({ before: 0, after: 2, per: 3 });
    // The two left over are not lost, and a 5v5 between does not spend them.
    complete(p, match('dain', 5, 'classic'), NOW);
    expect(p.skinStep).toMatchObject({ before: 2, after: 7 });
    expect(p.skinStep?.per).toBeUndefined();
    complete(p, match('dain', 1, 'thornfray'), NOW);
    expect(takedownsOf(p, 'dain')).toBe(8);
    complete(p, match('dain', 4, 'one_life'), NOW);
    expect(takedownsOf(p, 'dain')).toBe(12);
  });

  it('seeds a record older than the count from its games and bests', () => {
    const old: Progress = {
      champions: { dain: { games: 4, wins: 1, best: { classic: 6, respawn: 7 } } },
    };
    // 6 and a third of 7 scored, and two more games at three each.
    expect(takedownsOf(old, 'dain')).toBe(14);
    expect(skinProgress(old, 'dain').earned).toBe(false);
    complete(old, match('dain', 4), NOW);
    expect(takedownsOf(old, 'dain')).toBe(18);
  });

  it('playing one champion never takes back the skin another had', () => {
    const old: Progress = {
      champions: {
        dain: { games: 1, wins: 0, best: { classic: 60 } },
        torv: { games: 1, wins: 0, best: { classic: 55 } },
      },
    };
    expect([...earnedSkins(old)]).toEqual(['dain']);
    countTakedowns(old, 'torv', 10, NOW);
    expect([...earnedSkins(old)]).toEqual(['dain']);
    expect(skinProgress(old, 'torv')).toEqual({ takedowns: 65, goal: 200, earned: false });
  });

  it('counts the matches in the log exactly', () => {
    const rows = (kills: number) => ({
      players: [{ accountId: 4, championId: 'torv', team: 0, kills, assists: 2 }],
      winner: 1,
    });
    const p = history([rows(1), rows(5), rows(0)] as never, 4);
    expect(takedownsOf(p, 'torv')).toBe(12);
  });

  it('a claimed Guest keeps the count and the skin', () => {
    const guests = new GuestStore();
    const { guest } = guests.issue(NOW);
    const p: Progress = { champions: {} };
    complete(p, match('dain', 60), NOW);
    guests.setProgress(guest.id, p);
    const claim = guestClaim(guests.findById(guest.id)!);
    expect(takedownsOf(claim!.progress, 'dain')).toBe(60);
    expect(skinProgress(claim!.progress, 'dain').earned).toBe(true);
  });
});

describe('wearing', () => {
  it('a locked skin asked for falls back to the default', () => {
    expect(wearableSkin(null, 'dain', 4)).toBe(0);
    expect(wearableSkin({ champions: {} }, 'dain', 4)).toBe(0);
    expect(wearableSkin(null, 'dain', 2)).toBe(2);
    const p: Progress = { champions: {} };
    complete(p, match('dain', FIRST_SKIN_TAKEDOWNS), NOW);
    expect(wearableSkin(p, 'dain', 4)).toBe(4);
    expect(wearableSkin(p, 'torv', 4)).toBe(0);
  });
});
