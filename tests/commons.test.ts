import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BAR_MS,
  CommonsError,
  CommonsService,
  HIDDEN_KEPT_MS,
  LINE_KEPT_MS,
  MUTE_MS,
  type OpenPlace,
} from '../server/commons';
import { CommunityService } from '../server/social';
import { CALL_MS, type CommonsView, MESSAGES_KEPT, ROWS_KEPT } from '../src/net/commons';
import type { Progress } from '../src/net/progress';

const T = 1_700_000_000_000;
const DAY = 86_400_000;
const played: Progress = { champions: { sylra: { games: 3, wins: 1, best: {} } } };

interface Person {
  id: number;
  name: string;
  progress?: Progress;
}

const open: { close(): void }[] = [];
const dirs: string[] = [];
afterEach(() => {
  for (const s of open.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempStore(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'commons-'));
  dirs.push(dir);
  return path.join(dir, 'community.sqlite3');
}

function setup(over: { file?: string; writing?: boolean } = {}) {
  const people = new Map<number, Person>(
    [
      { id: 1, name: 'Rain', progress: played },
      { id: 2, name: 'Frost', progress: played },
      { id: 3, name: 'Moss', progress: played },
      { id: 4, name: 'Vale', progress: played },
      { id: -5, name: 'Ash', progress: played },
      { id: -6, name: 'Wanderer 0006' },
    ].map((p) => [p.id, p]),
  );
  const blocks = new Set<string>();
  let blockMark = 0;
  const places: OpenPlace[] = [];
  const kept: number[] = [];
  let now = T;
  const s = new CommonsService(over.file ?? ':memory:', {
    find: (id) => people.get(id),
    profile: (id) => ({ ref: `ref${id}`, avatar: '♜' }),
    blocked: (a, b) => blocks.has(`${a}:${b}`) || blocks.has(`${b}:${a}`),
    blockMark: () => blockMark,
    keepGuest: (id) => kept.push(id),
    open: () => places,
    callable: ['classic', 'respawn', 'team_takedowns'],
    writing: over.writing ?? true,
  });
  open.push(s);
  const home = (id: number) => `net${id}`;
  return {
    s,
    people,
    places,
    kept,
    at: () => now,
    pass: (ms: number) => {
      now += ms;
    },
    block(a: number, b: number) {
      blocks.add(`${a}:${b}`);
      blockMark++;
    },
    say(id: number, text: unknown, place = home(id)) {
      now += 10_000;
      s.say(id, text, place, now);
    },
    report(id: number, line: number, place = home(id)) {
      now += 11_000;
      s.report(id, line, place, now);
    },
    whole: (me: number) => s.read(me, null, now)!,
    since: (me: number, cursor: string) => s.read(me, cursor, now),
    texts: (me: number) => s.read(me, null, now)!.rows.map((r) => r.text ?? r.kind),
    last: (me = 1) => s.read(me, null, now)!.rows.at(-1)!,
    muted: (id: number) => s.read(id, null, now)!.mutedUntil,
  };
}
type World = ReturnType<typeof setup>;

const refusal = (fn: () => void): CommonsError => {
  try {
    fn();
  } catch (e) {
    if (e instanceof CommonsError) return e;
    throw e;
  }
  throw new Error('nothing was refused');
};

// Three different people on three connections.
function threeReports(w: World, line: number, by = [2, 3, 4]): void {
  for (const id of by) w.report(id, line);
}

describe('writing in the Commons', () => {
  it('shows a message to everyone, with who wrote it and nothing that names them inside', () => {
    const w = setup();
    w.say(-5, '  hello   there ');
    const row = w.last(1);
    expect(row).toMatchObject({
      kind: 'say',
      text: 'hello there',
      name: 'Ash',
      ref: 'ref-5',
      champion: 'sylra',
    });
    expect(row.mine).toBeUndefined();
    expect(w.last(-5).mine).toBe(true);
    expect(w.last(0).text).toBe('hello there');
    expect(JSON.stringify(w.whole(1))).not.toMatch(/"owner"|net-5/);
    // Somebody with no champion yet wears their profile's mark.
    w.say(-6, 'me too');
    expect(w.last(1)).toMatchObject({ name: 'Wanderer 0006', avatar: '♜' });
  });

  it('keeps a Guest who writes, and never needs to keep an account', () => {
    const w = setup();
    w.say(1, 'hi');
    w.say(-6, 'hi all');
    expect(w.kept).toEqual([-6]);
  });

  it('refuses what the words refuse, and nobody without a Guest or an account writes', () => {
    const w = setup();
    expect(refusal(() => w.say(1, 'come to example.com')).message).toMatch(/links/);
    expect(refusal(() => w.say(1, 'fuck you')).message).toMatch(/friendly/);
    expect(refusal(() => w.say(0, 'hi')).message).toMatch(/Reload/);
    expect(refusal(() => w.say(99, 'hi')).message).toMatch(/Reload/);
    expect(w.whole(1).rows).toEqual([]);
  });

  it('holds the pace on the server, and says how long to wait', () => {
    const w = setup();
    w.s.say(1, 'one', 'a', T);
    expect(refusal(() => w.s.say(1, 'two', 'a', T + 1000)).message).toBe(
      'Wait 3 seconds, then send it.',
    );
    w.s.say(1, 'two', 'a', T + 4000);
    w.s.say(-6, 'one', 'b', T);
    expect(refusal(() => w.s.say(-6, 'two', 'b', T + 4000)).message).toMatch(/4 seconds/);
    for (let i = 2; i < 40; i++) w.s.say(1, `line ${i}`, 'a', T + i * 60_000);
    expect(refusal(() => w.s.say(1, 'more', 'a', T + 40 * 60_000)).message).toMatch(/20 minutes/);
  });

  it('refuses the same words twice in a row', () => {
    const w = setup();
    w.say(1, 'anyone for a 5v5?');
    expect(refusal(() => w.say(1, 'Anyone for a 5v5 ??')).message).toMatch(/just said/);
    w.say(1, 'I have an hour');
    w.say(1, 'anyone for a 5v5?');
    expect(w.whole(2).rows).toHaveLength(3);
  });

  it('writes nothing while writing is off, and shows what people do alone', () => {
    const file = tempStore();
    const before = setup({ file });
    before.say(1, 'hello');
    before.s.openedLobby(2, before.at());
    const w = setup({ file, writing: false });
    w.pass(20_000);
    expect(w.texts(1)).toEqual(['lobby']);
    expect(w.whole(1).writing).toBe(false);
    expect(refusal(() => w.say(1, 'hello')).message).toMatch(/Nobody can write/);
    expect(refusal(() => w.s.call(1, 'classic', 'a', w.at())).message).toMatch(/Nobody can write/);
  });
});

describe('a call to play', () => {
  it('names an open game and can be joined for ten minutes', () => {
    const w = setup();
    w.s.call(-6, 'team_takedowns', 'a', T);
    expect(w.last(1)).toMatchObject({
      kind: 'call',
      place: 'team_takedowns',
      name: 'Wanderer 0006',
      until: T + CALL_MS,
    });
    expect(refusal(() => w.s.call(1, 'hunt', 'b', T)).message).toMatch(/not open/);
    expect(refusal(() => w.s.call(1, 'one_life', 'b', T)).message).toMatch(/not open/);
  });

  it('stands once a person: a second one takes the place of the first, the same one waits', () => {
    const w = setup();
    w.s.call(1, 'classic', 'a', T);
    const { cursor } = w.whole(2);
    expect(refusal(() => w.s.call(1, 'classic', 'a', T + 9000)).message).toMatch(/already asked/);
    w.s.call(1, 'respawn', 'a', T + 9000);
    const view = w.since(2, cursor)!;
    expect(view.full).toBe(true);
    expect(view.rows.map((r) => [r.place, r.until])).toEqual([['respawn', T + 9000 + CALL_MS]]);
    // One somebody reported is over, and kept for its review.
    w.pass(20_000);
    w.report(3, view.rows[0]!.id);
    w.s.call(1, 'classic', 'a', w.at());
    expect(w.whole(2).rows.map((r) => [r.place, r.until])).toEqual([
      ['respawn', w.at()],
      ['classic', w.at() + CALL_MS],
    ]);
  });

  it('tells the caller who comes, once each', () => {
    const w = setup();
    w.s.call(1, 'classic', 'a', T);
    const { id } = w.last(2);
    w.s.answer(2, id, 'b', T + 1000);
    w.s.answer(2, id, 'b', T + 20_000);
    w.s.answer(1, id, 'a', T + 20_000);
    expect(w.whole(1).rows.map((r) => [r.kind, r.name, r.to])).toEqual([
      ['call', 'Rain', undefined],
      ['answer', 'Frost', 'you'],
    ]);
    expect(w.last(3).to).toBe('Rain');
    expect(() => w.s.answer(3, id, 'c', T + CALL_MS)).toThrow(CommonsError);
  });
});

describe('reading the Commons', () => {
  it('answers nothing while nothing changed, and only what is new after', () => {
    const w = setup();
    w.say(1, 'one');
    const first = w.whole(2);
    expect(first.full).toBe(true);
    expect(w.since(2, first.cursor)).toBeNull();
    w.pass(60_000);
    expect(w.since(2, first.cursor)).toBeNull();
    w.say(1, 'two');
    const next = w.since(2, first.cursor)!;
    expect(next.full).toBeUndefined();
    expect(next.rows.map((r) => r.text)).toEqual(['two']);
    expect(w.since(2, next.cursor)).toBeNull();
    // Another reader's cursor, or one made up, is answered whole.
    for (const cursor of ['', 'x', '1', '-4.a.b', '999999.a-1-0.b'])
      expect(w.since(2, cursor)?.full).toBe(true);
  });

  it('keeps the last rows, and the last messages among them', () => {
    const w = setup();
    for (let i = 0; i < 30; i++) w.say(1 + (i % 4), `message ${i}`);
    for (let i = 0; i < 100; i++)
      w.s.finished(
        2,
        { champion: 'sylra', mode: 'classic', won: true, takedowns: 1, points: 5 },
        null,
        w.at() + i,
      );
    const { rows, cursor } = w.whole(1);
    expect(rows).toHaveLength(ROWS_KEPT);
    // A page left open for days starts over rather than reading them all.
    for (let i = 0; i < 201; i++) w.s.openedLobby(1, w.at() + i * 11 * 60_000);
    expect(w.since(1, cursor)?.full).toBe(true);
    expect(rows.filter((r) => r.kind === 'say')).toHaveLength(MESSAGES_KEPT);
    expect(rows.map((r) => r.id)).toEqual([...rows.map((r) => r.id)].sort((a, b) => a - b));
  });

  it('never shows a blocked pair to each other, either way round', () => {
    const w = setup();
    w.say(1, 'from Rain');
    w.say(2, 'from Frost');
    w.s.call(2, 'classic', 'b', w.at() + 5000);
    const call = w.last(3).id;
    w.s.answer(3, call, 'c', w.at() + 6000);
    const cursors = new Map([1, 2, 3].map((id) => [id, w.whole(id).cursor]));
    w.block(1, 2);
    expect(w.since(1, cursors.get(1)!)?.rows.map((r) => r.text ?? r.kind)).toEqual(['from Rain']);
    // Frost sees neither Rain nor that anything was said.
    expect(w.texts(2)).toEqual(['from Frost', 'call', 'answer']);
    expect(w.texts(3)).toEqual(['from Rain', 'from Frost', 'call', 'answer']);
    expect(() => w.s.answer(1, call, 'a', w.at() + 9000)).toThrow(CommonsError);
  });

  it('names one person a place that is open, never how many, and nobody blocked', () => {
    const w = setup();
    w.places.push(
      { place: 'team_takedowns', owners: [2, 3, 4] },
      { place: 'respawn', owners: [], playing: true },
      { place: 'classic', owners: [1], duel: true },
    );
    const { live, cursor } = w.whole(1);
    expect(live).toMatchObject([
      { name: 'Frost', place: 'team_takedowns', at: T },
      { name: 'Rain', place: 'classic', duel: true, mine: true },
    ]);
    expect(JSON.stringify(live)).not.toMatch(/Moss|Vale|3/);
    // Still there, still nothing to say; the time it began does not move.
    w.pass(4000);
    expect(w.since(1, cursor)).toBeNull();
    w.block(1, 2);
    expect(w.whole(1).live[0]?.name).toBe('Moss');
    // Nobody is told of themselves in a gathering, and Rain is not Frost's to see.
    expect(w.whole(2).live.map((l) => l.name)).toEqual(['Moss']);
    expect(w.whole(3).live.map((l) => l.name)).toEqual(['Frost', 'Rain']);
    w.places.length = 0;
    expect(w.whole(1).live).toEqual([]);
    expect(w.since(1, cursor)?.live).toEqual([]);
  });

  it('tells a result by what stands out in it, and nothing of one worth nothing', () => {
    const w = setup();
    const end = { champion: 'fenn', mode: 'classic', won: true, takedowns: 14, points: 9 } as const;
    w.s.finished(1, end, 'Personal best', T);
    w.s.finished(1, { ...end, mode: 'thornfray', game: 'hunt', won: false }, 'Briarheart', T + 1);
    w.s.finished(1, { ...end, won: false, points: 0 }, null, T + 2);
    expect(w.whole(2).rows).toMatchObject([
      { kind: 'won', place: 'classic', mark: 'best', n: 14, champion: 'fenn' },
      { kind: 'played', place: 'hunt', mark: 'Briarheart' },
    ]);
    expect(w.whole(2).rows[1]?.n).toBeUndefined();
  });

  it('tells of each match as it starts, once however often its page loads', () => {
    const w = setup();
    w.s.started(1, 'classic', 'fenn', T);
    // The page reloaded, not another match.
    w.s.started(1, 'classic', 'fenn', T + 20_000);
    w.s.started(1, 'hunt', 'dain', T + 30_000);
    w.s.started(1, 'classic', 'vesk', T + 3 * 60_000);
    w.pass(3 * 60_000);
    expect(w.whole(2).rows).toMatchObject([
      { kind: 'started', place: 'classic', champion: 'fenn' },
      { kind: 'started', place: 'hunt', champion: 'dain' },
      { kind: 'started', place: 'classic', champion: 'vesk' },
    ]);
  });

  it('tells of an opened lobby once in a while, and never its code', () => {
    const w = setup();
    w.s.openedLobby(1, T);
    w.s.openedLobby(1, T + 60_000);
    w.s.openedLobby(1, T + 11 * 60_000);
    w.pass(11 * 60_000);
    expect(w.texts(2)).toEqual(['lobby', 'lobby']);
  });
});

describe('reports and mutes', () => {
  it('hides a message for everyone after three people on three connections', () => {
    const w = setup();
    w.say(1, 'something awful');
    const { id } = w.last(2);
    w.report(2, id);
    // Gone at once for who reported it, there for the others.
    expect(w.texts(2)).toEqual([]);
    expect(w.texts(3)).toEqual(['something awful']);
    // The same person again changes nothing.
    w.report(2, id, 'elsewhere');
    w.report(3, id);
    expect(w.texts(4)).toEqual(['something awful']);
    const { cursor } = w.whole(-5);
    w.report(4, id);
    expect(w.since(-5, cursor)).toMatchObject({ full: true, rows: [] });
    expect(w.texts(1)).toEqual([]);
    expect(w.muted(1)).toBe(w.at() + MUTE_MS);
    const said = refusal(() => w.say(1, 'what'));
    expect(said.until).toBe(w.muted(1));
    expect(refusal(() => w.s.call(1, 'classic', 'a', w.at())).until).toBe(said.until);
    w.pass(MUTE_MS);
    w.say(1, 'sorry');
    expect(w.texts(2)).toEqual(['sorry']);
  });

  it('does not count three people of one connection as three', () => {
    const w = setup();
    w.say(1, 'I won');
    const { id } = w.last(2);
    for (const who of [2, 3, 4]) w.report(who, id, 'one house');
    expect(w.texts(-5)).toEqual(['I won']);
    expect(w.muted(1)).toBeUndefined();
    w.report(-5, id, 'b');
    w.report(-6, id, 'c');
    expect(w.muted(1)).toBeDefined();
  });

  it('counts the reports whose connections a restart forgot as one', () => {
    const file = tempStore();
    const before = setup({ file });
    before.say(1, 'hm');
    const { id } = before.last(2);
    before.report(2, id);
    before.report(3, id);
    const w = setup({ file });
    w.pass(60_000);
    w.report(4, id);
    expect(w.texts(-5)).toEqual(['hm']);
    w.report(-6, id);
    expect(w.texts(-5)).toEqual([]);
  });

  it('forgets after a day where a report came from', () => {
    const w = setup();
    w.say(1, 'hm');
    const { id } = w.last(2);
    w.report(2, id);
    w.report(3, id);
    w.pass(DAY);
    w.s.prune(w.at());
    w.report(4, id);
    expect(w.texts(-5)).toEqual(['hm']);
    w.report(-5, id);
    expect(w.texts(-6)).toEqual([]);
  });

  it('refuses a report of oneself, of a result, of nothing, and one after another', () => {
    const w = setup();
    w.say(1, 'mine');
    const { id } = w.last();
    w.s.openedLobby(2, w.at());
    expect(() => w.report(1, id)).toThrow(CommonsError);
    expect(() => w.report(1, w.last().id)).toThrow(CommonsError);
    for (const none of [999, 1.5, '1', undefined])
      expect(() => w.s.report(2, none, 'b', w.at())).toThrow(CommonsError);
    expect(() => w.s.report(0, id, 'b', w.at())).toThrow(CommonsError);
    w.say(3, 'another');
    w.report(2, id);
    expect(refusal(() => w.s.report(2, w.last(4).id, 'b', w.at() + 5000)).message).toMatch(
      /moment/,
    );
  });

  it('mutes for seven days whoever had five messages hidden in a week', () => {
    const w = setup();
    for (let i = 0; i < 5; i++) {
      w.pass(MUTE_MS);
      w.say(1, `awful ${i}`);
      expect(w.muted(1)).toBeUndefined();
      threeReports(w, w.last(-6).id);
    }
    expect(w.muted(1)).toBe(w.at() + BAR_MS);
    // One hidden long ago does not count.
    const other = setup();
    for (let i = 0; i < 5; i++) {
      other.pass(2 * DAY);
      other.say(1, `awful ${i}`);
      threeReports(other, other.last(-6).id);
    }
    expect(other.muted(1)).toBe(other.at() + MUTE_MS);
  });

  it('follows a muted Guest who clears the cookie, for the hour', () => {
    const w = setup();
    w.say(-6, 'awful', 'cafe');
    threeReports(w, w.last(1).id);
    w.people.set(-7, { id: -7, name: 'Wanderer 0007' });
    expect(() => w.say(-7, 'it is me again', 'cafe')).toThrow(CommonsError);
    w.say(-7, 'somebody else', 'library');
    w.say(-5, 'a regular of the cafe', 'cafe');
  });
});

describe('what the store keeps', () => {
  it('drops messages after seven days, and hidden ones thirty days after', () => {
    const file = tempStore();
    const w = setup({ file });
    const db = new DatabaseSync(file);
    open.push(db);
    const kept = () =>
      db
        .prepare('SELECT text FROM commons ORDER BY id')
        .all()
        .map((r) => r.text);
    w.say(1, 'awful');
    threeReports(w, w.last(-6).id);
    const hiddenAt = w.at();
    w.say(2, 'nice');
    w.s.prune(w.at() + LINE_KEPT_MS - 1);
    expect(kept()).toEqual(['awful', 'nice']);
    const { cursor } = w.whole(3);
    w.pass(LINE_KEPT_MS + 1);
    expect(w.texts(3)).toEqual([]);
    w.s.prune(w.at());
    expect(kept()).toEqual(['awful']);
    expect(w.since(3, cursor)).toMatchObject({ full: true, rows: [] });
    w.s.prune(hiddenAt + HIDDEN_KEPT_MS + 1);
    expect(kept()).toEqual([]);
    for (const table of ['commons_reports', 'commons_mutes'])
      expect(db.prepare(`SELECT count(*) n FROM ${table}`).get()).toEqual({ n: 0 });
  });

  it('writes no address, whatever is said, reported and muted', () => {
    const file = tempStore();
    const w = setup({ file });
    w.say(1, 'awful', '203.0.113.9');
    const { id } = w.last(2);
    [2, 3, 4].forEach((who, i) => {
      w.report(who, id, `203.0.113.${20 + i}`);
    });
    const db = new DatabaseSync(file);
    open.push(db);
    const all = ['commons', 'commons_reports', 'commons_mutes', 'commons_state'].map((t) =>
      db.prepare(`SELECT * FROM ${t}`).all(),
    );
    expect(all[1]).toHaveLength(3);
    expect(JSON.stringify(all)).not.toContain('203.0.113');
  });

  it('lets the lines of a player who is gone go with them', () => {
    const w = setup();
    w.say(-6, 'bye');
    w.s.call(1, 'classic', 'a', w.at());
    w.s.answer(-6, w.last(2).id, 'b', w.at() + 20_000);
    w.people.delete(-6);
    expect(w.texts(2)).toEqual(['call']);
    w.s.prune(w.at());
    w.people.set(-6, { id: -6, name: 'Somebody' });
    expect(w.texts(2)).toEqual(['call']);
  });

  it('moves a Guest to its new account: lines, answers, pace and mute', () => {
    const w = setup();
    w.say(-5, 'awful');
    threeReports(w, w.last(1).id);
    w.pass(MUTE_MS);
    w.say(-5, 'better now');
    w.s.call(-5, 'classic', 'net-5', w.at() + 5000);
    w.s.answer(1, w.last(2).id, 'a', w.at() + 6000);
    w.people.set(9, { id: 9, name: 'NewName', progress: played });
    w.s.claim(-5, 9);
    w.people.delete(-5);
    expect(w.whole(2).rows.map((r) => [r.name, r.to])).toEqual([
      ['NewName', undefined],
      ['NewName', undefined],
      ['Rain', 'NewName'],
    ]);
    expect(w.last(9).to).toBe('you');
    expect(refusal(() => w.s.say(9, 'fast', 'x', w.at() + 6000)).message).toMatch(/Wait/);

    const muted = setup();
    muted.say(-5, 'awful');
    threeReports(muted, muted.last(1).id);
    muted.people.set(9, { id: 9, name: 'NewName', progress: played });
    muted.s.claim(-5, 9);
    muted.people.delete(-5);
    expect(refusal(() => muted.say(9, 'free?')).until).toBeDefined();
  });

  it('upgrades a store in place and opens on the results it already held', () => {
    const file = tempStore();
    const community = new CommunityService(file, {
      find: (id) => ({ id, name: 'Rain' }),
      ladder: () => [],
      accountByName: () => undefined,
      accountFriends: () => undefined,
      accountAction: () => false,
      playing: () => false,
      reserve: () => null,
      recentAccounts: () => [],
    });
    open.push(community);
    const end = { champion: 'sylra', mode: 'classic', won: true, takedowns: 3, points: 9 } as const;
    community.finish(1, end, T - 5000);
    community.finish(2, { ...end, won: false, points: 0 }, T - 4000);
    community.finish(2, { ...end, won: false }, T - 3000);
    const views: CommonsView[] = [];
    for (let i = 0; i < 2; i++) views.push(setup({ file }).whole(3));
    for (const v of views)
      expect(v.rows.map((r) => [r.kind, r.name, r.at])).toEqual([
        ['won', 'Rain', T - 5000],
        ['played', 'Frost', T - 3000],
      ]);
  });
});
