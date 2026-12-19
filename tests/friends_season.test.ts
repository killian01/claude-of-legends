import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountRegistry, publicAccount } from '../server/accounts';
import { FriendService, recentTeam } from '../server/friends';
import { GuestStore, guestClaim } from '../server/guests';
import { complete } from '../server/progress';
import type { MatchPlayerRecord, MatchRecord } from '../server/records';
import { standings } from '../server/season';
import { nextStep } from '../src/game/flow';
import { DAY } from '../src/net/missions';
import type { Progress } from '../src/net/progress';

const saturday = Date.UTC(2026, 11, 19);
const match = (at: number): MatchRecord => {
  const one: MatchPlayerRecord = {
    name: 'Alfa',
    accountId: 1,
    championId: 'torv',
    kills: 4,
    deaths: 0,
    assists: 1,
    level: 10,
    team: 0,
    cs: 10,
    ratingDelta: 7,
  };
  return {
    at,
    players: [
      one,
      { ...one, accountId: 2, name: 'Beta' },
      { ...one, accountId: 3, name: 'Gamma', way: 'bot' },
      { ...one, accountId: 4, name: 'Delta', team: 1, ratingDelta: -7 },
    ],
    durationS: 600,
    rated: true,
    winner: 0,
  };
};
describe('party invitations', () => {
  it('permits mutual friends only, requires hosting, expires invitations and persists removal', () => {
    const dir = mkdtempSync(join(tmpdir(), 'col-friends-'));
    try {
      const file = join(dir, 'accounts.json');
      const registry = new AccountRegistry(file);
      const register = (username: string) => {
        const a = registry.registerWithDiscord({ id: username, username }, saturday);
        if (!a.ok) throw Error(a.error);
        return a.value;
      };
      const a = register('Alfa'),
        b = register('Beta');
      const svc = new FriendService(
        registry,
        [],
        (id, code) => id === a.id && code === 'ROOM',
        () => false,
      );
      const request = { name: b.name, action: 'request' },
        invite = { name: b.name, action: 'invite', code: 'ROOM' };
      expect(svc.update(a, invite, saturday)).toBe(false);
      expect(svc.update(a, request, saturday)).toBe(true);
      expect(svc.update(a, request, saturday + 7000)).toBe(false);
      expect(svc.view(b, saturday, true).incoming).toEqual([a.name]);
      expect(svc.view(a, saturday, true).friends).toEqual([]);
      expect(svc.update(a, { ...request, action: 'accept' }, saturday)).toBe(false);
      expect(svc.update(b, { name: a.name, action: 'accept' }, saturday)).toBe(true);
      expect(svc.update(a, { ...invite, code: 'bad' }, saturday)).toBe(false);
      expect(svc.update(a, invite, saturday)).toBe(true);
      expect(svc.view(b, saturday, true).friends[0]).toMatchObject({
        name: a.name,
        online: true,
        invite: 'ROOM',
      });
      expect(svc.view(b, saturday + 121000, true).friends[0]?.invite).toBeUndefined();
      expect(publicAccount(a)).not.toHaveProperty('contacts');
      registry.flush();
      expect(new AccountRegistry(file).findById(a.id)?.contacts?.friends).toEqual([b.id]);
      expect(svc.update(b, { name: a.name, action: 'remove' }, saturday)).toBe(true);
      expect(svc.view(a, saturday, true).friends).toEqual([]);
      expect(svc.update(a, invite, saturday + 130000)).toBe(false);
      expect(nextStep('party', 'queue')).toBe('party');
      expect(nextStep('party', 'replay')).toBe('home');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('lists teammates and opponents who played by hand once', () =>
    expect(recentTeam([match(1), match(2)], 1)).toEqual([2, 4]));
});
describe('weekend, season and identity', () => {
  it('scores rated hand seats only, ties and restarts in January', () => {
    const log = [
      match(saturday),
      { ...match(saturday), rated: false },
      { ...match(saturday), queue: 'forge' as const },
    ];
    const book = standings(log, 2, saturday, String);
    expect(book.top.map((row) => row.rank)).toEqual([1, 1, 3]);
    expect(book.mine?.wins).toBe(1);
    expect(standings(log, 2, Date.UTC(2027, 0, 1), String).top).toEqual([]);
  });
  it('requires two distinct weekend modes and keeps the earned frame on signup after reload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'col-frames-'));
    try {
      const p: Progress = { champions: {} };
      const win = {
        mode: 'classic' as const,
        champion: 'torv',
        takedowns: 1,
        points: 10,
        won: true,
      };
      complete(p, { ...win, mode: 'one_life' }, saturday - DAY);
      complete(p, win, saturday);
      complete(p, win, saturday);
      expect(p.missions?.frames).not.toContain('solar');
      complete(p, { ...win, mode: 'respawn' }, saturday + DAY);
      expect(p.missions?.frames).toContain('solar');
      const file = join(dir, 'guests.json');
      const guests = new GuestStore({ file });
      const { guest } = guests.issue(saturday);
      guests.setProgress(guest.id, p);
      guests.flush();
      const claim = guestClaim(new GuestStore({ file }).findById(guest.id));
      const reg = new AccountRegistry(join(dir, 'accounts.json'));
      const a = reg.registerWithDiscord({ id: '765', username: 'Fable' }, saturday + DAY, claim);
      expect(a.ok && a.value.progress?.missions?.frames).toContain('solar');
      expect(a.ok && publicAccount(a.value)).not.toHaveProperty('progress');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
