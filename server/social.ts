import { randomUUID } from 'node:crypto';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import type { Friends } from '../src/net/friends';
import type { Progress } from '../src/net/progress';
import {
  AVATARS,
  BANNERS,
  type Community,
  EVENT_BANNER,
  eventSetComplete,
  HONORS,
  type Honor,
  type Note,
  type Person,
  type PlayerCard,
  type PublicFinish,
  REPORTS,
  type SocialAnswer,
} from '../src/net/social';
import { nameWordsBlocked, validateName } from './account_name';
import type { PointsEntry } from './points_ladder';
import type { Finish } from './progress';
import { eventBadge, gatherings } from './social_events';

interface Identity {
  id: number;
  name: string;
  points?: number;
  progress?: Progress;
}
export interface SocialDeps {
  find: (id: number) => Identity | undefined;
  ladder: () => PointsEntry[];
  accountByName: (name: string) => number | undefined;
  remindersAllowed?: (id: number) => boolean;
  keepGuest?: (id: number) => void;
  onBlock?: () => void;
  transferLink?: (a: number, b: number, accepted: boolean) => boolean;
  accountFriends: (owner: number, now: number) => Friends | undefined;
  accountAction: (id: number, other: number, action: string, now: number) => boolean;
  playing: (owner: number) => boolean;
  reserve: (a: Identity, b: Identity, key: string, now: number) => string | null;
  recentAccounts: (owner: number) => number[];
}
type Invitation = { from: number; to: number; expires: number; code?: string; joined: Set<number> };
type ResultRow = Omit<PublicFinish, 'won'> & { won: number };
type Pair = { a: number; b: number };
const DAY = 86400000;
export class SocialError extends Error {}
function check(ok: unknown, message = 'This action is unavailable.'): asserts ok {
  if (!ok) throw new SocialError(message);
}
function clean(s: unknown, max: number): string {
  return typeof s === 'string'
    ? s
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .trim()
        .slice(0, max)
    : '';
}
export function chatLine(raw: unknown, publicOnly: boolean) {
  const line = clean(raw, 200);
  const all = /^\/all(?:\s|$)/i.test(line);
  const text = all ? line.slice(4).trim() : line;
  return text ? { text, all: all || publicOnly } : null;
}

// The room id and both players always come from live seats, never a browser request.
export class CommunityService {
  private db: DatabaseSync;
  private statements = new Map<string, StatementSync>();
  private seen = new Map<number, number>();
  private available = new Map<number, number>();
  private last = new Map<string, number>();
  private challenges = new Map<number, Invitation>();
  private rooms = new Map<number, { room: string; peers: Set<number>; at: number }>();
  private blocks = new Set<string>();
  // How often a block was made or lifted since the start.
  private blockChanges = 0;
  constructor(
    file: string,
    private deps: SocialDeps,
  ) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=1000;
      CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY, ref TEXT UNIQUE, avatar TEXT, banner TEXT);
      CREATE TABLE IF NOT EXISTS links(a INTEGER,b INTEGER,accepted INTEGER,PRIMARY KEY(a,b));
      CREATE INDEX IF NOT EXISTS incoming ON links(b);
      CREATE TABLE IF NOT EXISTS blocked(a INTEGER,b INTEGER,PRIMARY KEY(a,b));
      CREATE TABLE IF NOT EXISTS encounters(a INTEGER,b INTEGER,room TEXT,at INTEGER,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,PRIMARY KEY(a,b));
      CREATE INDEX IF NOT EXISTS met ON encounters(a,at);
      CREATE TABLE IF NOT EXISTS honors(a INTEGER,b INTEGER,room TEXT,label TEXT,at INTEGER,PRIMARY KEY(a,b,room));
      CREATE INDEX IF NOT EXISTS received ON honors(b);
      CREATE TABLE IF NOT EXISTS notes(a INTEGER,b INTEGER,text TEXT,at INTEGER,seen INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS thread ON notes(a,b,at);
      CREATE INDEX IF NOT EXISTS unread ON notes(b,seen);
      CREATE TABLE IF NOT EXISTS reports(a INTEGER,b INTEGER,reason TEXT,at INTEGER,room TEXT);
      CREATE TABLE IF NOT EXISTS results(owner INTEGER,mode TEXT,champion TEXT,won INTEGER,points INTEGER,at INTEGER);
      CREATE INDEX IF NOT EXISTS history ON results(owner,at);
      CREATE INDEX IF NOT EXISTS latest ON results(at);
      CREATE TABLE IF NOT EXISTS reminders(owner INTEGER,at INTEGER,PRIMARY KEY(owner,at));
      CREATE INDEX IF NOT EXISTS due ON reminders(at);
      CREATE TABLE IF NOT EXISTS badges(owner INTEGER,badge TEXT,PRIMARY KEY(owner,badge));
      CREATE TABLE IF NOT EXISTS clans(name TEXT COLLATE NOCASE PRIMARY KEY,leader INTEGER UNIQUE);
      CREATE TABLE IF NOT EXISTS members(owner INTEGER PRIMARY KEY,clan TEXT);
      CREATE INDEX IF NOT EXISTS roster ON members(clan);
      CREATE TABLE IF NOT EXISTS invites(owner INTEGER,leader INTEGER,at INTEGER,PRIMARY KEY(owner,leader));
    `);
    // Upgrade stores created before match highlights and head-to-head form.
    for (const [table, fields] of [
      ['results', ['takedowns INTEGER', 'highlight TEXT']],
      ['encounters', ["form TEXT NOT NULL DEFAULT ''", 'settled TEXT']],
    ] as const) {
      const columns = this.rows<{ name: string }>(`PRAGMA table_info(${table})`);
      for (const field of fields)
        if (!columns.some((c) => field.startsWith(`${c.name} `)))
          this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${field}`);
    }
    for (const { a, b } of this.rows<Pair>('SELECT * FROM blocked')) this.blocks.add(`${a}:${b}`);
  }
  // Called only on creation of a new account with the same guest cookie.
  claim(guest: number, account: number) {
    if (guest >= 0 || account <= 0 || !this.one('SELECT 1 FROM profiles WHERE id=?', guest)) return;
    this.transaction(() => {
      this.run('UPDATE profiles SET id=? WHERE id=?', account, guest);
      for (const table of ['badges', 'results'])
        this.run(`UPDATE ${table} SET owner=? WHERE owner=?`, account, guest);
      for (const table of ['links', 'blocked', 'encounters', 'honors', 'notes', 'reports']) {
        this.run(`UPDATE ${table} SET a=? WHERE a=?`, account, guest);
        this.run(`UPDATE ${table} SET b=? WHERE b=?`, account, guest);
      }
    });
    this.blocks.clear();
    for (const { a, b } of this.rows<Pair>('SELECT * FROM blocked')) this.blocks.add(`${a}:${b}`);
    const c = this.challenges.get(guest);
    if (c) this.cancel(c);
    const room = this.rooms.get(guest);
    if (room) this.rooms.set(account, room);
    this.rooms.delete(guest);
    for (const r of this.rooms.values()) if (r.peers.delete(guest)) r.peers.add(account);
    for (const link of this.rows<Pair & { accepted: number }>(
      'SELECT * FROM links WHERE (a=? OR b=?) AND a>0 AND b>0',
      account,
      account,
    )) {
      if (this.deps.transferLink?.(link.a, link.b, !!link.accepted))
        this.run('DELETE FROM links WHERE a=? AND b=?', link.a, link.b);
    }
  }
  // Delete before sending. A restart can never deliver the same reminder twice.
  takeReminder(now: number) {
    const row = this.one<{ owner: number; at: number }>(
      'SELECT owner,at FROM reminders WHERE at>? AND at<=? ORDER BY at LIMIT 1',
      now,
      now + 600000,
    );
    if (!row) return;
    this.run('DELETE FROM reminders WHERE owner=? AND at=?', row.owner, row.at);
    const event = gatherings(now).find((e) => e.at === row.at);
    if (event && this.deps.remindersAllowed?.(row.owner)) return { owner: row.owner, event };
  }
  minimumId() {
    return this.one<{ n: number }>('SELECT COALESCE(min(id),0) n FROM profiles')!.n;
  }
  close() {
    this.db.close();
  }
  private sql(query: string) {
    let st = this.statements.get(query);
    if (!st) {
      st = this.db.prepare(query);
      this.statements.set(query, st);
    }
    return st;
  }
  private rows<T>(query: string, ...values: SQLInputValue[]): T[] {
    return this.sql(query).all(...values) as T[];
  }
  private one<T>(query: string, ...values: SQLInputValue[]): T | undefined {
    return this.sql(query).get(...values) as T | undefined;
  }
  private run(query: string, ...values: SQLInputValue[]) {
    return this.sql(query).run(...values).changes;
  }
  private transaction(fn: () => void) {
    this.db.exec('BEGIN');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private profile(id: number) {
    const row = this.one<{ ref: string; avatar: string; banner: string }>(
      'SELECT * FROM profiles WHERE id=?',
      id,
    );
    if (row) return row;
    const value = { ref: randomUUID(), avatar: AVATARS[0], banner: BANNERS[0] };
    this.run('INSERT INTO profiles VALUES(?,?,?,?)', id, value.ref, value.avatar, value.banner);
    return value;
  }
  // The public side of a player, for the Commons (server/commons.ts).
  publicProfile(id: number): { ref: string; avatar: string } {
    const { ref, avatar } = this.profile(id);
    return { ref, avatar };
  }
  // Who is open to a 5v5 challenge right now.
  openToDuels(now: number): number[] {
    return [...this.available.keys()].filter((id) => this.openToDuel(id, now));
  }
  blockMark() {
    return this.blockChanges;
  }
  blocked(a: number, b: number) {
    return this.blocks.has(`${a}:${b}`) || this.blocks.has(`${b}:${a}`);
  }
  allow(id: number, kind: string, now: number, interval: number) {
    const key = `${id}:${kind}`;
    if (now - (this.last.get(key) ?? -Infinity) < interval) return false;
    this.last.set(key, now);
    return true;
  }
  private openToDuel(id: number, now: number) {
    return (
      (this.available.get(id) ?? 0) > now &&
      now - (this.seen.get(id) ?? -Infinity) < 40000 &&
      (this.challenges.get(id)?.expires ?? 0) <= now &&
      !this.deps.playing(id)
    );
  }
  leaveMenu(id: number) {
    this.available.delete(id);
  }
  prune(now: number) {
    for (const [id, t] of this.available) if (t <= now) this.available.delete(id);
    for (const [id, t] of this.seen) if (now - t > 60000) this.seen.delete(id);
    for (const [key, t] of this.last) if (now - t > 60000) this.last.delete(key);
    for (const [id, room] of this.rooms) if (now - room.at > 4 * 3600000) this.rooms.delete(id);
    for (const [id, c] of this.challenges) if (c.expires <= now) this.challenges.delete(id);
    // Expired guest cookies leave no orphan inbox or contact list.
    for (const { id } of this.rows<{ id: number }>('SELECT id FROM profiles WHERE id<0')) {
      if (this.deps.find(id)) continue;
      this.transaction(() => {
        for (const table of ['notes', 'links', 'blocked', 'encounters', 'honors'])
          this.run(`DELETE FROM ${table} WHERE a=? OR b=?`, id, id);
        for (const table of ['badges', 'results'])
          this.run(`DELETE FROM ${table} WHERE owner=?`, id);
        this.run('DELETE FROM profiles WHERE id=?', id);
      });
    }
    this.run('DELETE FROM reminders WHERE at<=?', now);
    this.run('DELETE FROM notes WHERE at<?', now - 7 * DAY);
    this.run('DELETE FROM invites WHERE at<?', now - 7 * DAY);
    this.run('DELETE FROM reports WHERE at<?', now - 30 * DAY);
    this.run('DELETE FROM encounters WHERE at<?', now - 90 * DAY);
    this.run('DELETE FROM results WHERE at<?', now - 90 * DAY);
  }
  meet(room: string, owner: number, others: number[], now: number) {
    this.leaveMenu(owner);
    const peers = others.filter((id) => id !== owner && !this.blocked(owner, id));
    if (this.rooms.get(owner)?.room !== room)
      this.rooms.set(owner, { room, peers: new Set(), at: now });
    if (!peers.length) return;
    this.transaction(() => {
      for (const id of peers) {
        for (const [a, b] of [
          [owner, id],
          [id, owner],
        ] as const) {
          if (this.rooms.get(a)?.room !== room)
            this.rooms.set(a, { room, peers: new Set(), at: now });
          const r = this.rooms.get(a)!;
          if (r.peers.has(b)) continue;
          this.profile(a);
          r.at = now;
          r.peers.add(b);
          this.run(
            'INSERT INTO encounters(a,b,room,at) VALUES (?,?,?,?) ON CONFLICT(a,b) DO UPDATE SET room=excluded.room,at=excluded.at',
            a,
            b,
            room,
            now,
          );
        }
      }
    });
  }
  settle(room: string, seats: { id: number; team: number }[], winner: number) {
    this.transaction(() => {
      for (const p of seats)
        for (const o of seats) {
          if (p.team === o.team || this.blocked(p.id, o.id)) continue;
          this.run(
            `UPDATE encounters SET wins=wins+?,losses=losses+?,form=substr(form||?,-5),settled=room
             WHERE a=? AND b=? AND room=? AND settled IS NOT room`,
            Number(p.team === winner),
            Number(o.team === winner),
            p.team === winner ? 'W' : 'L',
            p.id,
            o.id,
            room,
          );
        }
    });
  }
  // Answers what stands out in the result: a badge, a first victory, a best.
  finish(owner: number, result: Finish, now: number, last?: Progress['last']): string | null {
    this.profile(owner);
    const badge = eventBadge(now, result.mode);
    let highlight: string | null = null;
    this.transaction(() => {
      const reward =
        badge && this.run('INSERT OR IGNORE INTO badges VALUES(?,?)', owner, badge) ? badge : null;
      highlight =
        reward ??
        (last?.at === now && last.earned?.includes('First victory')
          ? 'First victory'
          : last?.at === now && last.record
            ? 'Personal best'
            : null);
      this.run(
        'INSERT INTO results(owner,mode,champion,won,points,at,takedowns,highlight) VALUES(?,?,?,?,?,?,?,?)',
        owner,
        result.mode,
        result.champion,
        Number(result.won),
        result.points,
        now,
        result.takedowns,
        highlight,
      );
      this.run(
        'DELETE FROM results WHERE owner=? AND rowid NOT IN (SELECT rowid FROM results WHERE owner=? ORDER BY at DESC,rowid DESC LIMIT 20)',
        owner,
        owner,
      );
    });
    return highlight;
  }
  private contacts(id: number, now: number) {
    const accounts = this.deps.accountFriends(id, now);
    const links = this.rows<Pair & { accepted: number }>(
      'SELECT * FROM links WHERE a=? OR b=?',
      id,
      id,
    );
    const unread = this.rows<{ a: number; n: number }>(
      'SELECT a,count(*) n FROM notes WHERE b=? AND seen=0 GROUP BY a',
      id,
    );
    const person = (other: number): Person | undefined => {
      const who = this.deps.find(other);
      if (!who) return;
      const name = who.name;
      if (other === id) return { name, ref: this.profile(other).ref, link: 'self' };
      const ref = this.profile(other).ref;
      if (this.blocks.has(`${id}:${other}`)) return { name, ref, link: 'blocked' };
      if (this.blocked(id, other)) return;
      const link = links.find((l) => l.a === other || l.b === other);
      const account = id > 0 && other > 0 ? accounts : undefined;
      const friend = account?.friends.find((f) => f.name === name);
      if (friend || link?.accepted)
        return {
          name,
          ref,
          link: 'friend',
          invite: friend?.invite,
          online: this.deps.playing(other)
            ? 'In game'
            : friend?.online || now - (this.seen.get(other) ?? -Infinity) < 50000
              ? 'Online'
              : undefined,
          unread: unread.find((n) => n.a === other)?.n,
        };
      if (link?.a === other || account?.incoming.includes(name))
        return { name, ref, link: 'received' };
      if (link || account?.outgoing.includes(name)) return { name, ref, link: 'sent' };
      return { name, ref, link: 'none' };
    };
    return { links, accounts, person };
  }
  private clan(id: number) {
    return this.one<{ name: string; leader: number }>(
      'SELECT name,leader FROM members JOIN clans ON clan=name WHERE owner=?',
      id,
    );
  }
  private duel(a: number, b: number) {
    return this.one<{ wins: number; losses: number; form: string; room: string; at: number }>(
      'SELECT wins,losses,form,room,at FROM encounters WHERE a=? AND b=?',
      a,
      b,
    );
  }
  private card(me: number, target: Identity, player: Person, now: number): PlayerCard {
    const id = target.id;
    const { avatar, banner } = this.profile(id);
    const games = Object.entries(target.progress?.champions ?? {}).sort(
      (a, b) => b[1].games - a[1].games,
    );
    const place = this.deps.ladder().findIndex((e) => e.key === id);
    const duel = this.duel(me, id);
    const recent = this.rows<ResultRow>(
      'SELECT mode,won,points,at,champion,takedowns,highlight FROM results WHERE owner=? ORDER BY at DESC,rowid DESC LIMIT 5',
      id,
    );
    const clan = this.clan(id);
    return {
      player,
      rank: place < 0 ? null : place + 1,
      points: target.points ?? 0,
      avatar,
      banner,
      clan: clan?.name,
      canRequest:
        player.link === 'none' &&
        ((me > 0 && id > 0) || !!duel || (!!clan && clan.name === this.clan(me)?.name)),
      champions: games.slice(0, 3).map(([id, c]) => ({ id, games: c.games, wins: c.wins })),
      milestones: target.progress?.milestones ?? [],
      games: games.reduce((s, [, g]) => s + g.games, 0),
      wins: games.reduce((s, [, g]) => s + g.wins, 0),
      favorite: games[0]?.[0],
      badges: this.rows<{ badge: string }>('SELECT badge FROM badges WHERE owner=?', id).map(
        (r) => r.badge,
      ),
      honors: this.rows<{ label: Honor; count: number }>(
        'SELECT label,count(*) count FROM honors WHERE b=? GROUP BY label',
        id,
      ),
      recent: recent.map((r) => ({ ...r, won: Boolean(r.won) })),
      duel:
        duel && duel.wins + duel.losses
          ? { person: player, wins: duel.wins, losses: duel.losses, form: duel.form }
          : undefined,
      met: !!duel && now - duel.at < DAY,
      honored: duel
        ? this.one<{ label: string }>(
            'SELECT label FROM honors WHERE a=? AND b=? AND room=?',
            me,
            id,
            duel.room,
          )?.label
        : undefined,
    };
  }
  private view(id: number, now: number): Community {
    const { accounts, links, person } = this.contacts(id, now);
    const ids = new Set(links.map((l) => (l.a === id ? l.b : l.a)));
    if (accounts)
      for (const name of [
        ...accounts.incoming,
        ...accounts.outgoing,
        ...accounts.friends.map((f) => f.name),
      ]) {
        const other = this.deps.accountByName(name);
        if (other) ids.add(other);
      }
    for (const { b } of this.rows<{ b: number }>('SELECT b FROM blocked WHERE a=?', id)) ids.add(b);
    const people = (keys: Iterable<number>) => Array.from(keys).flatMap((k) => person(k) ?? []);
    const recent = new Set(
      this.rows<{ b: number }>(
        'SELECT b FROM encounters WHERE a=? ORDER BY at DESC LIMIT 12',
        id,
      ).map((e) => e.b),
    );
    if (id > 0) for (const a of this.deps.recentAccounts(id)) recent.add(a);
    const clan = this.clan(id);
    const c = this.challenges.get(id);
    const invites: Community['invites'] = [];
    if (c && c.expires > now && !c.joined.has(id)) {
      const other = person(c.from === id ? c.to : c.from);
      if (other) invites.push({ person: other, outgoing: c.from === id, code: c.code });
    }
    const rival = this.rows<{ b: number; wins: number; losses: number; form: string }>(
      'SELECT b,wins,losses,form FROM encounters WHERE a=? AND wins+losses>0 ORDER BY wins+losses DESC,at DESC LIMIT 10',
      id,
    ).find((r) => !this.blocked(id, r.b) && !!person(r.b));
    const earned = this.rows<{ badge: string }>('SELECT badge FROM badges WHERE owner=?', id);
    const feed: Community['feed'] = [];
    const shown = new Set<number>();
    for (const result of this.rows<ResultRow & { owner: number }>(
      `SELECT owner,mode,champion,won,points,at,takedowns,highlight FROM results
      WHERE at>? AND at<=? AND (points>0 OR won=1 OR highlight IS NOT NULL) ORDER BY at DESC,rowid DESC LIMIT 50`,
      now - 2 * DAY,
      now,
    )) {
      const user = this.deps.find(result.owner);
      if (!user || user.id === id || shown.has(user.id) || this.blocked(id, user.id)) continue;
      shown.add(user.id);
      feed.push({
        name: user.name,
        ref: this.profile(user.id).ref,
        won: !!result.won,
        takedowns: result.takedowns,
        highlight: result.highlight,
        at: result.at,
        mode: result.mode,
        points: result.points,
        champion: result.champion,
      });
      if (feed.length === 4) break;
    }
    const room = this.rooms.get(id);
    const sentHonors: Record<string, string> = {};
    if (room)
      for (const h of this.rows<{ b: number; label: string }>(
        'SELECT b,label FROM honors WHERE a=? AND room=?',
        id,
        room.room,
      )) {
        if (room.peers.has(h.b) && !this.blocked(id, h.b))
          sentHonors[this.profile(h.b).ref] = h.label;
      }
    return {
      sentHonors,
      me: person(id)!,
      availableUntil: this.openToDuel(id, now) ? this.available.get(id) : undefined,
      available: people(
        [...this.available.keys()]
          .filter((k) => k !== id && !this.blocked(id, k) && this.openToDuel(k, now))
          .slice(0, 6),
      ),
      contacts: people(ids),
      recent: people(recent)
        .filter((p) => p.link !== 'blocked')
        .slice(0, 10),
      feed,
      together:
        room && now - room.at < 4 * 3600000
          ? people(room.peers)
              .filter((p) => p.link !== 'blocked')
              .slice(-50)
          : [],
      invites,
      rival: rival
        ? { person: person(rival.b)!, wins: rival.wins, losses: rival.losses, form: rival.form }
        : undefined,
      events: gatherings(now).map((e) => ({
        ...e,
        earned: earned.some((r) => r.badge === e.badge),
        reminder:
          this.deps.remindersAllowed?.(id) && e.at > now + 600000
            ? !!this.one('SELECT 1 FROM reminders WHERE owner=? AND at=?', id, e.at)
            : undefined,
      })),
      honors: this.one<{ n: number }>('SELECT count(*) n FROM honors WHERE b=?', id)!.n,
      clan: clan
        ? {
            name: clan.name,
            leader: clan.leader === id,
            members: people(
              this.rows<{ owner: number }>('SELECT owner FROM members WHERE clan=?', clan.name).map(
                (m) => m.owner,
              ),
            ),
          }
        : undefined,
      invitations: this.rows<{ name: string; leader: number }>(
        'SELECT name,leader FROM invites JOIN clans USING(leader) WHERE owner=? AND at>?',
        id,
        now - 7 * DAY,
      ).flatMap((i) => {
        const from = person(i.leader);
        return from?.link === 'friend' ? [{ name: i.name, from }] : [];
      }),
    };
  }
  private cancel(c: Invitation) {
    for (const key of [c.from, c.to])
      if (this.challenges.get(key) === c) this.challenges.delete(key);
  }
  private disconnect(a: number, b: number, now: number) {
    if (a > 0 && b > 0) this.deps.accountAction(a, b, 'remove', now);
    this.run('DELETE FROM links WHERE (a=? AND b=?) OR (a=? AND b=?)', a, b, b, a);
    this.run('DELETE FROM notes WHERE (a=? AND b=?) OR (a=? AND b=?)', a, b, b, a);
    this.run(
      'DELETE FROM invites WHERE (owner=? AND leader=?) OR (owner=? AND leader=?)',
      a,
      b,
      b,
      a,
    );
    const c = this.challenges.get(a);
    if (c && (c.from === b || c.to === b)) this.cancel(c);
  }
  handle(id: number, body: Record<string, unknown>, now: number, key: string): SocialAnswer {
    const me = this.deps.find(id);
    check(me);
    this.seen.set(id, now);
    for (const [k, t] of this.available) if (t <= now) this.available.delete(k);
    const { action, ref, rank } = body;
    const value = clean(body.value, 200);
    let target = id;
    if (typeof ref === 'string') {
      const found = this.one<{ id: number }>('SELECT id FROM profiles WHERE ref=?', ref);
      check(found, 'Player unavailable.');
      target = found.id;
    } else if (action === 'profile') {
      const name = clean(body.name, 64);
      if (typeof rank === 'number') {
        const row = this.deps.ladder()[rank - 1];
        check(row && row.name === name, 'Rank changed. Refresh the ladder.');
        target = row.key;
      } else if (name) {
        const recent = [...(this.rooms.get(id)?.peers ?? [])].find(
          (p) => this.deps.find(p)?.name === name,
        );
        const account =
          recent ??
          this.deps.accountByName(name) ??
          this.deps
            .ladder()
            .find((row) => row.guest && row.name.toLowerCase() === name.toLowerCase())?.key;
        check(account, 'Player unavailable.');
        target = account;
      }
    }
    const other = this.deps.find(target);
    check(other);
    if (action === 'list') return { view: this.view(id, now) };
    const who = this.contacts(id, now).person(target);
    check(who, 'Player unavailable.');
    const linked = who.link === 'friend';
    const met = this.duel(id, target);
    const checkRate = (group: string, ms: number) =>
      check(this.allow(id, group, now, ms), 'Please wait a moment.');
    if (action !== 'profile' && action !== 'notes' && action !== 'joined') checkRate('write', 350);
    if (action !== 'unblock') check(who.link !== 'blocked');
    if (
      ![
        'available',
        'away',
        'remind',
        'cancelReminder',
        'profile',
        'style',
        'createClan',
        'leaveClan',
        'joined',
      ].includes(String(action))
    )
      check(id !== target);
    let notes: Note[] | undefined;
    switch (action) {
      case 'available':
        check(!this.deps.playing(id), 'Finish your match first.');
        this.available.set(id, now + 300000);
        break;
      case 'away':
        this.leaveMenu(id);
        break;
      case 'profile':
        break;
      case 'remind':
      case 'cancelReminder': {
        const at = Number(value);
        check(
          id === target &&
            id > 0 &&
            this.deps.remindersAllowed?.(id) &&
            gatherings(now).some((e) => e.at === at) &&
            at > now + 600000,
          'Reminders close ten minutes before the event.',
        );
        if (action === 'remind') this.run('INSERT OR IGNORE INTO reminders VALUES (?,?)', id, at);
        else this.run('DELETE FROM reminders WHERE owner=? AND at=?', id, at);
        break;
      }
      case 'style': {
        check(AVATARS.some((a) => a === value));
        if (body.banner === EVENT_BANNER) {
          const owned = this.rows<{ badge: string }>('SELECT badge FROM badges WHERE owner=?', id);
          check(eventSetComplete(owned.map((r) => r.badge)), 'Earn all three event badges first.');
        } else check(BANNERS.some((b) => b === body.banner));
        this.run(
          'UPDATE profiles SET avatar=?,banner=? WHERE id=?',
          value,
          String(body.banner),
          id,
        );
        target = id;
        break;
      }
      case 'request':
      case 'accept': {
        check(action === 'request' ? who.link === 'none' : who.link === 'received');
        if (action === 'request') checkRate('friend', 5000);
        if (id > 0 && target > 0) check(this.deps.accountAction(id, target, action, now));
        else {
          if (action === 'request')
            check(
              met || (this.clan(id)?.name && this.clan(id)?.name === this.clan(target)?.name),
              'Meet in a match first.',
            );
          for (const k of [id, target])
            check(
              this.one<{ n: number }>('SELECT count(*) n FROM links WHERE a=? OR b=?', k, k)!.n <
                60 || action === 'accept',
            );
          if (id < 0) this.deps.keepGuest?.(id);
          if (target < 0) this.deps.keepGuest?.(target);
          if (action === 'request') this.run('INSERT INTO links VALUES(?,?,0)', id, target);
          else this.run('UPDATE links SET accepted=1 WHERE a=? AND b=?', target, id);
        }
        break;
      }
      case 'remove':
        check(who.link !== 'none');
        this.disconnect(id, target, now);
        break;
      case 'report':
      case 'block': {
        if (action === 'report') {
          check(REPORTS.some((r) => r === value));
          checkRate('report', 10000);
          this.run(
            'INSERT INTO reports VALUES(?,?,?,?,?)',
            id,
            target,
            value,
            now,
            met?.room ?? null,
          );
        }
        this.disconnect(id, target, now);
        this.run('INSERT OR IGNORE INTO blocked VALUES(?,?)', id, target);
        this.blocks.add(`${id}:${target}`);
        this.blockChanges++;
        this.deps.onBlock?.();
        break;
      }
      case 'unblock': {
        this.run('DELETE FROM blocked WHERE a=? AND b=?', id, target);
        this.blocks.delete(`${id}:${target}`);
        this.blockChanges++;
        break;
      }
      case 'notes':
      case 'message': {
        check(linked);
        if (action === 'message') {
          check(value);
          checkRate('note', 900);
          this.run('INSERT INTO notes(a,b,text,at) VALUES (?,?,?,?)', id, target, value, now);
          this.run(
            'DELETE FROM notes WHERE a=? AND b=? AND rowid NOT IN (SELECT rowid FROM notes WHERE a=? AND b=? ORDER BY at DESC LIMIT 50)',
            id,
            target,
            id,
            target,
          );
        }
        this.run('UPDATE notes SET seen=1 WHERE a=? AND b=? AND seen=0', target, id);
        notes = this.rows<{ a: number; text: string; at: number }>(
          'SELECT a,text,at FROM notes WHERE ((a=? AND b=?) OR (a=? AND b=?)) AND at>? ORDER BY at DESC LIMIT 50',
          id,
          target,
          target,
          id,
          now - 7 * DAY,
        )
          .reverse()
          .map((n) => ({ mine: n.a === id, text: n.text, at: n.at }));
        break;
      }
      case 'honor': {
        check(met && now - met.at < DAY && HONORS.some((h) => h === value));
        check(
          this.run(
            'INSERT OR IGNORE INTO honors VALUES(?,?,?,?,?)',
            id,
            target,
            met.room,
            value,
            now,
          ),
          'Already honored this match.',
        );
        break;
      }
      case 'challenge': {
        check(
          this.openToDuel(target, now) ||
            linked ||
            met ||
            (this.clan(id)?.name && this.clan(id)?.name === this.clan(target)?.name),
          'Meet in a match or add as a friend first.',
        );
        check(
          this.rooms.get(id)?.peers.has(target) ||
            who.online ||
            now - (this.seen.get(target) ?? -Infinity) < 50000,
          'Player unavailable.',
        );
        for (const k of [id, target])
          check((this.challenges.get(k)?.expires ?? 0) <= now, 'A challenge is already pending.');
        checkRate('challenge', 15000);
        const c: Invitation = { from: id, to: target, expires: now + 90000, joined: new Set() };
        this.leaveMenu(id);
        this.leaveMenu(target);
        this.challenges.set(id, c);
        this.challenges.set(target, c);
        break;
      }
      case 'decline':
      case 'rematch':
      case 'joined': {
        const c = this.challenges.get(id);
        check(
          c && c.expires > now && (c.from === id ? c.to : c.from) === target,
          'Invitation expired.',
        );
        if (action === 'decline') {
          this.cancel(c);
          break;
        }
        if (action === 'joined') {
          check(c.code);
          c.joined.add(id);
          if (c.joined.size === 2) this.cancel(c);
          break;
        }
        check(c.to === id && !c.code);
        const code = this.deps.reserve(other, me, key, now);
        check(code, 'No lobby available. Try again shortly.');
        c.code = code;
        c.expires = now + 55000;
        break;
      }
      case 'createClan': {
        check(
          id > 0 && !this.clan(id) && !validateName(value) && !nameWordsBlocked(value),
          'Use a unique 3–16 character clan name.',
        );
        this.transaction(() => {
          check(this.run('INSERT OR IGNORE INTO clans VALUES(?,?)', value, id), 'Clan name taken.');
          this.run('INSERT INTO members VALUES(?,?)', id, value);
          this.run('DELETE FROM invites WHERE owner=?', id);
        });
        break;
      }
      case 'inviteClan': {
        const clan = this.clan(id);
        check(
          clan?.leader === id && linked && target > 0 && !this.clan(target),
          'Invite a friend with an account and no clan.',
        );
        checkRate('invite', 3000);
        this.run('INSERT OR REPLACE INTO invites VALUES(?,?,?)', target, id, now);
        break;
      }
      case 'joinClan':
      case 'skipClan': {
        const c = this.clan(target);
        check(
          c?.leader === target &&
            this.one(
              'SELECT 1 FROM invites WHERE owner=? AND leader=? AND at>?',
              id,
              target,
              now - 7 * DAY,
            ),
        );
        if (action === 'skipClan') {
          this.run('DELETE FROM invites WHERE owner=? AND leader=?', id, target);
          break;
        }
        check(id > 0 && linked && !this.clan(id));
        check(
          this.one<{ n: number }>('SELECT count(*) n FROM members WHERE clan=?', c.name)!.n < 30,
          'Clan full.',
        );
        this.run('INSERT INTO members VALUES(?,?)', id, c.name);
        this.run('DELETE FROM invites WHERE owner=?', id);
        break;
      }
      case 'leaveClan':
      case 'kick': {
        const c = this.clan(id);
        check(c);
        if (action === 'kick') check(c.leader === id && this.clan(target)?.name === c.name);
        if (action === 'leaveClan') target = id;
        if (c.leader === target) {
          this.transaction(() => {
            this.run('DELETE FROM members WHERE clan=?', c.name);
            this.run('DELETE FROM invites WHERE leader=?', id);
            this.run('DELETE FROM clans WHERE leader=?', id);
          });
        } else this.run('DELETE FROM members WHERE owner=?', target);
        break;
      }
      default:
        throw new SocialError('Unknown action.');
    }
    const view = this.view(id, now);
    const profile =
      action === 'style'
        ? this.card(id, me, view.me, now)
        : action === 'profile' || action === 'honor'
          ? this.card(id, other, who, now)
          : undefined;
    return { view, notes, profile };
  }
}
