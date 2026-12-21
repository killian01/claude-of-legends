import { describe, expect, it } from 'vitest';
import { GuestStore, guestClaim } from '../server/guests';
import { complete, type Finish, history } from '../server/progress';
import { masteryProgress } from '../src/net/mastery';
import { DAY, daybreakGoal, dayOf, missionsAt } from '../src/net/missions';
import { medal, type Progress } from '../src/net/progress';
import type { ScoreRow } from '../src/sim/types';

const monday = Date.UTC(2026, 11, 14);
const win: Finish = { champion: 'torv', mode: 'classic', won: true, takedowns: 12, points: 104 };
describe('public match progress', () => {
  it('counts medals by team, ignores a scoreless win, and shares exact ties', () => {
    const me = { team: 0, kills: 2, assists: 5, deaths: 1 } as ScoreRow;
    const rows = [me, { ...me }, { ...me, team: 1, kills: 18 }] as ScoreRow[];
    expect(medal(rows, me, true)).toBe('MVP');
    expect(medal(rows, me, false)).toBe('Most assists');
    expect(medal(rows, { ...me, kills: 0, assists: 0 }, true)).toBeNull();
    expect(medal(rows, { ...me, deaths: 2 }, true)).toBe('Most assists');
  });
  it('retains historic mastery, excludes bots and keeps records distinct per mode', () => {
    const progress = history(
      [
        {
          players: [
            { accountId: 4, championId: 'torv', team: 1, kills: 2, assists: 5 },
            { accountId: 5, way: 'bot', championId: 'dain' },
          ],
          winner: 1,
        },
      ] as never,
      4,
    );
    expect(progress.champions.torv?.games).toBe(1);
    complete(progress, win, monday);
    expect(progress.last?.record).toBe(true);
    complete(progress, { ...win, mode: 'one_life' }, monday);
    expect(progress.last?.record).toBe(false);
    expect(masteryProgress(progress.champions.torv!.games).title).toBe('Adept');
    expect(masteryProgress(30).next).toBeNull();
  });
  it('each objective pays once, UTC rollover and weekly reward survive skipped days', () => {
    const progress: Progress = { champions: {} };
    complete(progress, win, monday);
    complete(progress, win, monday + 100);
    expect(progress.missions?.stars).toBe(3);
    expect(progress.last?.stars).toBe(0);
    complete(progress, { ...win, mode: 'thornfray', won: false }, monday + 2 * DAY);
    expect(progress.missions?.frames).toEqual(['bronze', 'aurora', 'daybreak']);
    expect(missionsAt(progress.missions, monday + 7 * DAY)).toMatchObject({
      weekStars: 0,
      day: dayOf(monday) + 7,
      games: 0,
      stars: 5,
    });
    expect(progress.missions?.games).toBe(1);
  });
  it('unlocks Daybreak once on a later UTC day, without requiring a streak or a win', () => {
    const p: Progress = { champions: {} };
    const loss: Finish = { ...win, mode: 'respawn', won: false, takedowns: 0 };
    expect(daybreakGoal(p, monday)).toContain('two UTC days');
    complete(p, loss, monday);
    complete(p, loss, monday + DAY - 1);
    expect(p.missions?.frames).toEqual(['bronze']);
    expect(daybreakGoal(p, monday + DAY - 1)).toContain('later');
    expect(daybreakGoal(p, monday + DAY)).toContain('today');
    complete(p, loss, monday + DAY * 21);
    expect(p.last?.earned).toContain('Daybreak frame unlocked');
    expect(p.missions?.equipped).toBe('bronze');
    expect(daybreakGoal(p, monday + DAY * 22)).toBeNull();
    complete(p, loss, monday + DAY * 22);
    expect(p.missions?.frames).toEqual(['bronze', 'daybreak']);
    expect(p.last?.earned).not.toContain('Daybreak frame unlocked');
  });
  it('rolls earned frames and records into the signup claim without exposing credentials', () => {
    const store = new GuestStore();
    const guest = store.issue(monday).guest;
    const p: Progress = { champions: {} };
    complete(p, win, monday);
    store.setProgress(guest.id, p);
    expect(guestClaim(guest)?.progress).toEqual(p);
    expect(guestClaim(guest)).not.toHaveProperty('token');
  });
});
