import { afterEach, describe, expect, it } from 'vitest';
import { sendEventReminder } from '../server/event_reminder';
import { Matchmaker } from '../server/matchmaker';
import { complete } from '../server/progress';
import { CommunityService, chatLine, type SocialDeps } from '../server/social';
import { eventBadge, gatherings } from '../server/social_events';
import type { Progress } from '../src/net/progress';
import { eventClock, eventStatus } from '../src/ui/community_highlights';

const at = Date.UTC(2026, 11, 19, 19, 5);
const stores: CommunityService[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
});
function setup(onBlock?: () => void) {
  let now = at;
  const players = [1, 2, -3, -4].map((id, i) => ({
    id,
    name: ['Rain', 'Frost', 'Ash', 'Ivy'][i]!,
    points: 4,
  }));
  const deps: SocialDeps = {
    onBlock,
    find: (id) => players.find((p) => p.id === id),
    accountByName: (n) => players.find((p) => p.id > 0 && p.name === n)?.id,
    ladder: () =>
      players.map((p) => ({
        name: p.name,
        points: p.points,
        since: at,
        guest: p.id < 0,
        key: p.id,
      })),
    accountFriends: (id) =>
      id < 0
        ? undefined
        : {
            friends: players
              .filter((p) => p.id > 0 && p.id !== id)
              .map((p) => ({ ...p, online: true })),
            recent: [],
            outgoing: [],
            incoming: [],
            name: '',
            points: 0,
          },
    accountAction: () => true,
    remindersAllowed: (id) => id === 1,
    playing: () => false,
    reserve: () => 'ABCDEF',
    recentAccounts: () => [],
  };
  const s = new CommunityService(':memory:', deps);
  stores.push(s);
  function call(id: number, action = 'list', ref?: string, value?: string) {
    now += 1000;
    return s.handle(id, { action, ref, value }, now, 'test');
  }
  const [a, b, x, y] = players.map((p) => call(p.id).view.me.ref) as [
    string,
    string,
    string,
    string,
  ];
  return {
    players,
    s,
    call,
    a,
    b,
    x,
    y,
    advance: (ms: number) => {
      now += ms;
    },
  };
}
describe('community safety and encounters', () => {
  it('only broadcasts explicit global text except solo modes', () => {
    expect(chatLine(' Hello ', false)).toEqual({ all: false, text: 'Hello' });
    expect(chatLine('/aLl hi', false)).toEqual({ all: true, text: 'hi' });
    expect(chatLine('/all', false)).toBeNull();
    expect(chatLine('gg', true)?.all).toBe(true);
    expect(chatLine('/ally', false)?.all).toBe(false);
    expect(chatLine(12, true)).toBeNull();
    expect(chatLine('x'.repeat(500), false)?.text.length).toBe(200);
  });
  it('requires a meeting for guest requests and mutual friendship for private messages', () => {
    let revoked = 0;
    const { call, s, x, y, advance } = setup(() => revoked++);
    expect(() => call(-3, 'request', y)).toThrow();
    s.meet('match', -3, [-4], at);
    advance(6000);
    expect(call(-3, 'request', y).view.contacts[0]?.link).toBe('sent');
    expect(() => call(-3, 'message', y, 'stranger')).toThrow();
    call(-4, 'accept', x);
    expect(call(-3, 'message', y, 'hello').notes?.[0]?.mine).toBe(true);
    expect(call(-4).view.contacts[0]?.unread).toBe(1);
    expect(call(-4, 'notes', x).notes?.[0]).toMatchObject({ mine: false, text: 'hello' });
    expect(call(-4).view.contacts[0]?.unread).toBeUndefined();
    const mark = s.blockMark();
    call(-4, 'report', x, 'Spam');
    expect(s.blockMark()).not.toBe(mark);
    expect(revoked).toBe(1);
    expect(s.blocked(-3, -4)).toBe(true);
    expect(() => call(-3, 'message', y, 'blocked')).toThrow();
    expect(call(-3).view.recent).toHaveLength(0);
    call(-4, 'unblock', x);
    expect(revoked).toBe(1);
    expect(s.blocked(-4, -3)).toBe(false);
    expect(() => call(-3, 'message', y, 'ex')).toThrow();
  });
  it('keeps teams and opponents, permits one honor per meeting and records real head to heads', () => {
    const { call, s, x, y } = setup();
    s.meet('m', -3, [-4, 1], at);
    s.meet('m', -4, [-3], at + 1);
    s.settle(
      'm',
      [
        { id: -3, team: 0 },
        { id: -4, team: 1 },
        { id: 1, team: 0 },
      ],
      0,
    );
    expect(call(-3).view.together).toHaveLength(2);
    expect(call(-3).view.rival).toMatchObject({ wins: 1, losses: 0 });
    expect(call(-4, 'profile', x).profile?.duel?.losses).toBe(1);
    expect(call(-3, 'honor', y, 'GG').view.sentHonors[y]).toBe('GG');
    expect(() => call(-3, 'honor', y, 'Fair play')).toThrow();
    expect(call(-4).view.honors).toBe(1);
    s.meet('another', -3, [-4], at + 3000);
    expect(call(-3).view.sentHonors).toEqual({});
    call(-3, 'honor', y, 'Fair play');
    expect(call(-4).view.honors).toBe(2);
  });
  it('counts each encounter once and only shows the last five outcomes to the pair', () => {
    const { call, s, x, y } = setup();
    const seats = [
      { id: -3, team: 0 },
      { id: -4, team: 1 },
    ];
    for (const [i, winner] of [0, 1, 1, 0, 1, 0].entries()) {
      const room = `duel-${i}`;
      s.meet(room, -3, [-4], at + i);
      s.settle(room, seats, winner);
      s.settle(room, seats, winner);
    }
    expect(call(-3).view.rival).toMatchObject({ wins: 3, losses: 3, form: 'LLWLW' });
    expect(call(-4, 'profile', x).profile?.duel).toMatchObject({
      wins: 3,
      losses: 3,
      form: 'WWLWL',
    });
    expect(call(1, 'profile', y).profile?.duel).toBeUndefined();
  });
  it('uses the last public result per other player and respects blocks and time bounds', () => {
    let revoked = 0;
    const { call, s, x, advance } = setup(() => revoked++);
    const progress: Progress = { champions: {} };
    const first = {
      champion: 'sylra',
      mode: 'classic',
      won: true,
      takedowns: 3,
      points: 8,
    } as const;
    const start = at + 3600000;
    complete(progress, first, start);
    s.finish(-3, first, start, progress.last);
    expect(call(1).view.feed).toEqual([]);
    advance(3600000);
    expect(call(1).view.feed[0]).toMatchObject({ highlight: 'First victory', ref: x });
    const improved = { ...first, takedowns: 8, points: 15 };
    complete(progress, improved, start + 1);
    // What stands out is told to the Commons too.
    expect(s.finish(-3, improved, start + 1, progress.last)).toBe('Personal best');
    expect(s.finish(1, improved, start + 2)).toBeNull();
    const feed = call(1).view.feed;
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ highlight: 'Personal best', ref: x, takedowns: 8 });
    expect(JSON.stringify(feed)).not.toContain('"owner":');
    expect(call(1, 'block', x).view.feed).toEqual([]);
    expect(revoked).toBe(1);
    advance(48 * 3600000);
    expect(call(2).view.feed).toEqual([]);
  });
  it('requires all three distinct event badges before the banner can be equipped', () => {
    const { s, call, x } = setup();
    const style = { action: 'style', value: '♞', banner: 'Starlight' } as const;
    const result = { champion: 'sylra', won: true, takedowns: 6, points: 10 };
    s.finish(-3, { ...result, mode: 'respawn' }, at - 7200000);
    s.finish(-3, { ...result, mode: 'classic' }, at);
    s.finish(-3, { ...result, mode: 'classic' }, at + 1);
    expect(call(1, 'profile', x).profile?.badges).toHaveLength(2);
    expect(() => s.handle(-3, style, at + 10000, 'key')).toThrow(/three event badges/);
    s.finish(-3, { ...result, mode: 'thornfray' }, at + 7200000);
    expect(s.handle(-3, style, at + 7201000, 'key').profile?.banner).toBe('Starlight');
  });
  it('changes the event clock on the exact opening and closing seconds', () => {
    const slot = gatherings(at)[0]!;
    expect(eventClock(slot.at, slot.at - 1)).toBe('In 0:01');
    expect(eventStatus(slot, slot.at)).toBe('Live · 1h 0m left');
    expect(eventClock(slot.at, slot.at + 3599999)).toBe('0:01 left');
    expect(eventStatus(slot, slot.at + 3600000)).toBe('Ended');
  });
  it('creates one private room only after both people agree and hides its code from third parties', () => {
    const { call, s, x, y, a } = setup();
    s.meet('m', -3, [-4, 1], at);
    call(-3, 'challenge', y);
    expect(call(-4).view.invites[0]?.code).toBeUndefined();
    expect(() => call(-3, 'rematch', y)).toThrow();
    expect(() => call(-4, 'rematch', a)).toThrow();
    expect(call(-4, 'rematch', x).view.invites[0]?.code).toBe('ABCDEF');
    expect(call(1).view.invites).toHaveLength(0);
    s.handle(-4, { action: 'joined', ref: x }, at + 10500, 'test');
    expect(call(-3).view.invites[0]?.code).toBe('ABCDEF');
    call(-3, 'joined', y);
    expect(call(-3).view.invites).toHaveLength(0);
  });
  it('expires stale challenges, messages and events', () => {
    const { call, s, a, b, advance } = setup();
    call(1, 'message', b, 'Hello');
    call(1, 'challenge', b);
    advance(100000);
    expect(() => call(2, 'rematch', a)).toThrow();
    advance(8 * 86400000);
    s.prune(at + 8 * 86400000);
    expect(call(2, 'notes', a).notes).toEqual([]);
  });
  it('shows only actual finishes, uses server time for cosmetics and validates stale rank selections', () => {
    const { call, s, x, advance } = setup();
    expect(call(1).view.feed).toEqual([]);
    s.finish(-3, { champion: 'sylra', mode: 'classic', won: true, takedowns: 1, points: 6 }, at);
    expect(call(1).view.feed[0]).toMatchObject({ name: 'Ash', points: 6 });
    expect(call(1, 'profile', x).profile?.badges).toEqual(['Vanguard']);
    expect(() => s.handle(1, { action: 'profile', rank: 3, name: 'Frost' }, at, 'key')).toThrow();
    const card = s.handle(1, { action: 'profile', rank: 3, name: 'Ash' }, at, 'key').profile;
    expect(card?.player.ref).toBe(x);
    expect(JSON.stringify(card)).not.toContain('"id":');
    advance(3 * 86400000);
    expect(call(1).view.feed).toHaveLength(0);
  });
  it('allows only invited account friends to join a clan', () => {
    const { call, a, b, x } = setup();
    expect(() => call(-3, 'createClan', undefined, 'Blades')).toThrow();
    call(1, 'createClan', undefined, 'Blades');
    expect(() => call(1, 'inviteClan', x)).toThrow();
    expect(() => call(2, 'joinClan', a)).toThrow();
    call(1, 'inviteClan', b);
    expect(call(2, 'joinClan', a).view.clan?.members).toHaveLength(2);
    expect(() => call(2, 'kick', a)).toThrow();
    call(1, 'kick', b);
    expect(call(2).view.clan).toBeUndefined();
    call(1, 'leaveClan', a);
    expect(call(1).view.clan).toBeUndefined();
  });
  it('moves a guest profile, contacts, honors and messages to the newly created account', () => {
    const { players, call, s, x, y } = setup();
    players.push({ id: 5, name: 'NewPlayer', points: 0 });
    s.meet('m', -3, [-4], at);
    call(-3, 'request', y);
    call(-4, 'accept', x);
    call(-4, 'message', x, 'Hi');
    call(-4, 'honor', x, 'GG');
    s.claim(-3, 5);
    expect(call(5).view.me.ref).toBe(x);
    expect(call(5).view.honors).toBe(1);
    expect(call(5, 'notes', y).notes?.[0]?.text).toBe('Hi');
    expect(call(-4).view.recent[0]?.name).toBe('NewPlayer');
  });
  it('schedules a single optional linked-account reminder and honors cancellation', async () => {
    const { call, s } = setup();
    const slot = gatherings(at).find((e) => e.at > at)!;
    const value = String(slot.at);
    expect(s.takeReminder(at)).toBeUndefined();
    expect(() => call(-3, 'remind', undefined, value)).toThrow();
    expect(() => call(2, 'remind', undefined, value)).toThrow();
    expect(() => call(1, 'remind', undefined, String(at + 720000))).toThrow();
    call(1, 'remind', undefined, value);
    call(1, 'cancelReminder', undefined, value);
    expect(s.takeReminder(slot.at - 1000)).toBeUndefined();
    call(1, 'remind', undefined, value);
    expect(s.takeReminder(slot.at - 600001)).toBeUndefined();
    expect(s.takeReminder(slot.at - 600000)?.owner).toBe(1);
    expect(s.takeReminder(slot.at - 590000)).toBeUndefined();
    const requests: string[] = [];
    const ok = await sendEventReminder(
      'test',
      '123',
      slot,
      'https://example.test',
      async (url, init) => {
        requests.push(String(url));
        expect(init?.redirect).toBe('error');
        if (requests.length === 1)
          expect(JSON.parse(String(init?.body))).toEqual({ recipient_id: '123' });
        else expect(JSON.parse(String(init?.body)).allowed_mentions.parse).toEqual([]);
        return Response.json({ id: '456' });
      },
    );
    expect(ok).toBe(true);
    expect(requests).toEqual([
      'https://discord.com/api/v10/users/@me/channels',
      'https://discord.com/api/v10/channels/456/messages',
    ]);
  });
  it('only lists willing menu players, drops stale tabs and consumes availability on challenge', () => {
    const { call, advance, s, y } = setup();
    expect(call(-3).view.available).toEqual([]);
    call(-4, 'available');
    expect(call(-3).view.available[0]?.ref).toBe(y);
    expect(s.openToDuels(at + 10_000)).toEqual([-4]);
    expect(s.openToDuels(at + 100_000)).toEqual([]);
    expect(s.publicProfile(-4)).toEqual({ ref: y, avatar: '♜' });
    advance(41000);
    expect(call(-3).view.available).toHaveLength(0);
    call(-4);
    expect(call(-3).view.available).toHaveLength(1);
    advance(301000);
    call(-4);
    expect(call(-3).view.available).toHaveLength(0);
    call(-4, 'available');
    s.leaveMenu(-4);
    expect(call(-3).view.available).toHaveLength(0);
    call(-4, 'available');
    call(-3, 'challenge', y);
    expect(call(2).view.available).toHaveLength(0);
    expect(call(-4).view.invites).toHaveLength(1);
  });
  it('uses the Paris hour on both sides of daylight saving', () => {
    expect(eventBadge(at, 'classic')).toBe('Vanguard');
    expect(eventBadge(at + 3600000, 'classic')).toBeUndefined();
    expect(eventBadge(Date.UTC(2026, 6, 1, 18), 'classic')).toBe('Vanguard');
    expect(gatherings(Date.UTC(2026, 2, 28, 23))[0]?.at).toBe(Date.UTC(2026, 2, 29, 16));
  });
  it('reserves a lobby for two guests without displacing their current sockets', () => {
    const sent: string[] = [];
    const mm = new Matchmaker(
      (_id, msg) => {
        sent.push(msg.t);
      },
      () => {},
      () => 'ABCDEF',
      { resolveAccount: (cid) => -cid },
    );
    const code = mm.reserveDuel({ id: -3, name: 'Ash' }, { id: -4, name: 'Ivy' }, 'key', at)!;
    expect(mm.remembers(code, -4)).toBe(true);
    expect(mm.joinLobby(4, 'Ivy', code, at + 100)).toBe('joined');
    expect(mm.joinLobby(3, 'Ash', code, at + 200)).toBe('joined');
    expect(mm.hostsOpenLobby(-3, code, at + 300)).toBe(true);
    expect(mm.joinLobby(7, 'Other', code, at + 320)).toBe('refused');
    mm.startDuel(code, at + 350);
    expect(mm.isDuel(code)).toBe(true);
    mm.startDuel(code, at + 360);
    expect(sent.filter((t) => t === 'select_start')).toHaveLength(2);
  });
});
