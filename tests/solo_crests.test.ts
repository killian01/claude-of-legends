import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountRegistry, publicAccount } from '../server/accounts';
import { GuestStore, guestClaim } from '../server/guests';
import { complete, earnSoloCrest } from '../server/progress';
import { DAY, missionsAt } from '../src/net/missions';
import type { Progress } from '../src/net/progress';
import { soloCrests } from '../src/net/solo_crests';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { ScoreChase } from '../src/ui/royale_win_line';

const now = Date.UTC(2026, 11, 14);
describe('Solo champion crests', () => {
  it('only credits a released champion once without inventing a game, star or rank', () => {
    const p: Progress = { champions: {} };
    expect(soloCrests(null)).toEqual([]);
    expect(earnSoloCrest(p, 'constructor', now)).toBeUndefined();
    expect(earnSoloCrest(p, 'unknown', now)).toBeUndefined();
    expect(earnSoloCrest(p, 'dain', now)).toEqual({ championId: 'dain', count: 1 });
    expect(earnSoloCrest(p, 'dain', now + DAY)).toBeUndefined();
    expect(p).toEqual({ champions: {}, soloCrests: ['dain'] });
    const awarded = CHAMPION_LIST.map((c) => earnSoloCrest(p, c.id, now + 2 * DAY)).filter(Boolean);
    expect(awarded).toHaveLength(CHAMPION_LIST.length - 1);
    expect(awarded.filter((a) => a?.prism)).toEqual([
      expect.objectContaining({ count: 3, prism: true }),
    ]);
    expect(p.missions).toMatchObject({
      games: 0,
      takedowns: 0,
      wins: 0,
      stars: 0,
      weekStars: 0,
      frames: ['prism'],
      equipped: 'prism',
    });
    expect(p.champions).toEqual({});
    expect(p.last).toBeUndefined();
    expect(p.milestones).toBeUndefined();
  });

  it('keeps equipped art and unlocks against real distinct champions even with stale entries', () => {
    const p: Progress = {
      champions: {},
      soloCrests: ['dain', 'dain', 'retired'],
      missions: { ...missionsAt(undefined, now), frames: ['bronze'], equipped: 'bronze' },
    };
    expect(soloCrests(p)).toEqual(['dain']);
    expect(earnSoloCrest(p, 'korrath', now)?.count).toBe(2);
    expect(earnSoloCrest(p, 'torv', now)).toEqual({ championId: 'torv', count: 3, prism: true });
    expect(p.missions).toMatchObject({ frames: ['bronze', 'prism'], equipped: 'bronze' });
    expect(p.soloCrests).toEqual(['dain', 'korrath', 'torv']);
  });

  it('survives a guest restart, guest signup and account restart before a first result', () => {
    const dir = mkdtempSync(join(tmpdir(), 'col-crests-'));
    try {
      const file = join(dir, 'guests.json');
      const guests = new GuestStore({ file });
      const { guest, token } = guests.issue(now);
      const p: Progress = { champions: {} };
      earnSoloCrest(p, 'dain', now);
      guests.addPoints(guest.id, 10, now);
      guests.setProgress(guest.id, p);
      guests.flush();
      const restored = new GuestStore({ file }).resolve(token, now + 1);
      expect(restored?.progress?.soloCrests).toEqual(['dain']);
      const accountsFile = join(dir, 'accounts.json');
      const accounts = new AccountRegistry(accountsFile);
      const account = accounts.register(
        'AsterQuest',
        'test only password',
        '',
        now + 2,
        guestClaim(restored),
      );
      if (!account.ok) throw Error('Fixture registration failed');
      const id = account.value.id;
      const progress = account.value.progress!;
      expect(earnSoloCrest(progress, 'dain', now + 3)).toBeUndefined();
      earnSoloCrest(progress, 'torv', now + 3);
      earnSoloCrest(progress, 'sylra', now + 3);
      accounts.setProgress(id, progress);
      accounts.flush();
      const loaded = new AccountRegistry(accountsFile).findById(id)!;
      expect(loaded.progress?.soloCrests).toEqual(['dain', 'torv', 'sylra']);
      expect(loaded.progress?.missions?.equipped).toBe('prism');
      expect(loaded.points).toBe(10);
      expect(publicAccount(loaded)).not.toHaveProperty('progress');
      expect(loaded.progress?.last).toBeUndefined();
      complete(
        loaded.progress!,
        { champion: 'dain', mode: 'respawn', won: false, takedowns: 1, kills: 1, points: 10 },
        now + DAY,
      );
      expect(loaded.progress!.missions).toMatchObject({
        games: 1,
        takedowns: 1,
        stars: 1,
        frames: ['prism', 'bronze'],
        equipped: 'prism',
      });
      expect(loaded.progress!.milestones).toEqual(['First kill']);
      expect(loaded.progress!.champions.dain?.games).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses only the private award and then returns to the real personal score', () => {
    const r = { v: 'respawn' as const, st: 'play' as const, score: 10, creditedScore: 2 };
    const chase = new ScoreChase(2);
    chase.earnCrest({ championId: 'dain', count: 1 });
    expect(chase.line({ ...r, v: 'one_life' }, 5)).toBeNull();
    expect(chase.line(r, 100)).toBe('Dain crest · Prism 1/3');
    expect(chase.line(r, 103.95)).toBe('Dain crest · Prism 1/3');
    expect(chase.line({ ...r, creditedScore: 3 }, 104)).toBe('Last score beaten');
    chase.earnCrest({ championId: 'dain', count: 1 });
    expect(chase.line(r, 108)).toBeNull();
    const unlock = new ScoreChase(null);
    unlock.earnCrest({ championId: 'unknown', count: 3, prism: true });
    expect(unlock.crestLine).toBeNull();
    unlock.earnCrest({ championId: 'torv', count: 3, prism: true });
    expect(unlock.line(r, 20)).toBe('Prism frame unlocked');
  });
});
