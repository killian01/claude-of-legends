// The Commons (CONTEXT.md): the public chat of the landing and the home.
// One list of what people write and what they do, in the community's store
// (community.sqlite3), and beside it, in memory, who stands somewhere a
// newcomer may enter right now. Everything about who may write and who sees
// what is decided here: the page only draws the answer.
//
// Who people are, their blocks and their public references stay the
// community's (server/social.ts), asked for and never copied.

import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import {
  ANSWER_MS,
  CALL_MS,
  type ChatRow,
  type CommonsView,
  type Face,
  keepRows,
  type LineKind,
  type LiveRow,
  MESSAGES_KEPT,
  type Place,
  written,
} from '../src/net/commons';
import type { Progress } from '../src/net/progress';
import { CommonsPace, type Writer } from './commons_pace';
import { readLine } from './commons_words';
import type { Finish } from './progress';

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
// How long a line is kept, and a hidden one, for review.
export const LINE_KEPT_MS = 7 * DAY;
export const HIDDEN_KEPT_MS = 30 * DAY;
// Reports from this many people, on this many connections, hide a message.
export const REPORTS_TO_HIDE = 3;
// How long that mutes its writer, and how many hidden in a week make it long.
export const MUTE_MS = HOUR;
export const HIDDEN_TO_BAR = 5;
export const BAR_MS = 7 * DAY;
export const REPORT_GAP_MS = 10_000;
export const REPORTS_PER_DAY = 20;
// A lobby opened again within this is not told again, nor the same game
// entered again: a page reloaded, not another match.
const LOBBY_GAP_MS = 10 * MINUTE;
const STARTED_GAP_MS = MINUTE;
// People open to a 5v5, and places in all, shown at once.
const DUELS_SHOWN = 6;
// The last lines a whole list is picked among; a page further behind than
// that starts over.
const ROWS_READ = 200;

export interface CommonsPerson {
  id: number;
  name: string;
  progress?: Progress;
}

// Somebody, or several, in one place a newcomer may enter. Only the first
// the reader may see is ever named, never how many there are.
export interface OpenPlace {
  place: Place;
  owners: readonly number[];
  duel?: true;
  playing?: true;
}

export interface CommonsDeps {
  find(id: number): CommonsPerson | undefined;
  profile(id: number): { ref: string; avatar: string };
  blocked(a: number, b: number): boolean;
  // Another value each time somebody blocks or unblocks somebody.
  blockMark(): number;
  // A Guest who writes is worth keeping (server/guests.ts).
  keepGuest?(id: number): void;
  open(now: number): readonly OpenPlace[];
  // The places a call may name.
  callable: readonly Place[];
  // Off, the list shows what people do and nobody writes (CHAT_WRITING).
  writing: boolean;
  log?(line: string): void;
}

interface Line {
  id: number;
  owner: number;
  at: number;
  kind: LineKind;
  text: string | null;
  champion: string | null;
  place: Place | null;
  mark: string | null;
  n: number | null;
  until: number | null;
  toward: number | null;
}

// A refusal the page shows as it is. until: when a mute ends.
export class CommonsError extends Error {
  constructor(
    message: string,
    readonly until?: number,
  ) {
    super(message);
  }
}
function check(ok: unknown, message = 'This is not available any more.'): asserts ok {
  if (!ok) throw new CommonsError(message);
}

const VISIBLE =
  'SELECT id,owner,at,kind,text,champion,place,mark,n,until,toward FROM commons WHERE hidden IS NULL';

export function waitWords(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `Wait ${s} ${s === 1 ? 'second' : 'seconds'}, then send it.`;
  const m = Math.ceil(s / 60);
  return `That is a lot at once. Wait ${m} ${m === 1 ? 'minute' : 'minutes'}.`;
}

export class CommonsService {
  private readonly db: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();
  private readonly pace = new CommonsPace();
  // A page kept open across a restart starts over from a whole list.
  private readonly boot = randomBytes(3).toString('hex');
  // Since when each person was seen in an open place.
  private stands = new Map<string, number>();
  // The connections each message's reports came from, for a day and never
  // written.
  private readonly reportedFrom = new Map<number, Map<number, { place: string; at: number }>>();
  private readonly reported = new Map<number, number[]>();
  // The connection each writer last wrote from, never written either.
  private readonly wroteFrom = new Map<number, { place: string; at: number }>();

  constructor(
    file: string,
    private readonly deps: CommonsDeps,
  ) {
    this.db = new DatabaseSync(file);
    const fresh = !this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='commons'")
      .get();
    // The maintainer's tool (scripts/chat_admin.mjs) writes here too.
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=1000;
      CREATE TABLE IF NOT EXISTS commons(id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL,
        at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT, champion TEXT, place TEXT, mark TEXT,
        n INTEGER, until INTEGER, toward INTEGER, hidden INTEGER);
      CREATE INDEX IF NOT EXISTS commons_owner ON commons(owner,at);
      CREATE INDEX IF NOT EXISTS commons_kind ON commons(kind,id);
      CREATE TABLE IF NOT EXISTS commons_reports(line INTEGER, owner INTEGER, at INTEGER, PRIMARY KEY(line,owner));
      CREATE TABLE IF NOT EXISTS commons_mutes(owner INTEGER PRIMARY KEY, until INTEGER, at INTEGER, why TEXT);
      CREATE TABLE IF NOT EXISTS commons_state(one INTEGER PRIMARY KEY CHECK(one=1), rev INTEGER NOT NULL);
      INSERT OR IGNORE INTO commons_state VALUES(1,1);
    `);
    if (fresh) this.adopt();
  }

  // A store from before the Commons opens on the results it already shows.
  private adopt(): void {
    if (!this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='results'")) return;
    this.run(`INSERT INTO commons(owner,at,kind,champion,place,mark,n)
      SELECT owner,at,CASE won WHEN 1 THEN 'won' ELSE 'played' END,champion,mode,
        CASE highlight WHEN 'First victory' THEN 'first' WHEN 'Personal best' THEN 'best' ELSE highlight END,
        CASE highlight WHEN 'Personal best' THEN takedowns END
      FROM (SELECT * FROM results WHERE points>0 OR won=1 OR highlight IS NOT NULL ORDER BY at DESC LIMIT 60)
      ORDER BY at`);
  }

  close(): void {
    this.db.close();
  }

  private sql(query: string): StatementSync {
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
  private run(query: string, ...values: SQLInputValue[]): number {
    return Number(this.sql(query).run(...values).changes);
  }

  // What a page already holds is no longer right: every page starts over
  // from a whole list at its next read.
  private restate(): void {
    this.run('UPDATE commons_state SET rev=rev+1');
  }
  private marks(): string {
    const { rev } = this.one<{ rev: number }>('SELECT rev FROM commons_state')!;
    return `${this.boot}-${rev}-${this.deps.blockMark()}`;
  }

  // --- reading ---

  private face(id: number, me: number, champion: string | null): Face | null {
    const who = this.deps.find(id);
    if (!who) return null;
    const { ref, avatar } = this.deps.profile(id);
    const favorite =
      champion ??
      Object.entries(who.progress?.champions ?? {}).sort((a, b) => b[1].games - a[1].games)[0]?.[0];
    return {
      ref,
      name: who.name,
      ...(favorite ? { champion: favorite } : { avatar }),
      ...(id === me ? { mine: true as const } : {}),
    };
  }

  private seen(me: number, l: Line): boolean {
    if (this.deps.blocked(me, l.owner)) return false;
    if (!this.deps.writing && (written(l) || l.kind === 'answer')) return false;
    if (l.toward !== null && this.deps.blocked(me, l.toward)) return false;
    // A message its reader reported is gone for them at once.
    return (
      !written(l) || !this.one('SELECT 1 FROM commons_reports WHERE line=? AND owner=?', l.id, me)
    );
  }

  private row(me: number, l: Line): ChatRow | null {
    const face = this.face(l.owner, me, l.champion);
    if (!face) return null;
    const to = l.toward === null ? null : l.toward === me ? 'you' : this.deps.find(l.toward)?.name;
    if (to === undefined) return null;
    return {
      ...face,
      id: l.id,
      at: l.at,
      kind: l.kind,
      ...(l.text !== null ? { text: l.text } : {}),
      ...(l.place !== null ? { place: l.place } : {}),
      ...(l.mark !== null ? { mark: l.mark } : {}),
      ...(l.n !== null ? { n: l.n } : {}),
      ...(l.until !== null ? { until: l.until } : {}),
      ...(to !== null ? { to } : {}),
    };
  }

  private shown(me: number, lines: readonly Line[]): ChatRow[] {
    return lines.flatMap((l) => (this.seen(me, l) ? (this.row(me, l) ?? []) : []));
  }

  private whole(me: number, now: number): ChatRow[] {
    const since = now - LINE_KEPT_MS;
    const lines = new Map<number, Line>();
    for (const l of [
      ...this.rows<Line>(`${VISIBLE} AND at>? ORDER BY id DESC LIMIT ${ROWS_READ}`, since),
      ...this.rows<Line>(
        `${VISIBLE} AND at>? AND kind IN ('say','call') ORDER BY id DESC LIMIT ${MESSAGES_KEPT * 3}`,
        since,
      ),
    ])
      lines.set(l.id, l);
    return keepRows(this.shown(me, [...lines.values()]));
  }

  // Who stands somewhere open, as this reader sees it: one row a place,
  // under the first name in it they may see.
  private live(me: number, now: number): LiveRow[] {
    const open = this.deps.open(now);
    const stands = new Map<string, number>();
    const out: LiveRow[] = [];
    let duels = 0;
    for (const p of open) {
      const keyOf = (id: number): string => `${p.place}${p.duel ? '!' : ''}${id}`;
      for (const id of p.owners) stands.set(keyOf(id), this.stands.get(keyOf(id)) ?? now);
      const first = p.owners.find(
        (id) => (id !== me || p.duel) && !this.deps.blocked(me, id) && this.deps.find(id),
      );
      const face = first === undefined ? null : this.face(first, me, null);
      if (!face || first === undefined) continue;
      if (p.duel && ++duels > DUELS_SHOWN) continue;
      out.push({
        ...face,
        at: stands.get(keyOf(first))!,
        place: p.place,
        ...(p.duel ? { duel: true as const } : {}),
        ...(p.playing ? { playing: true as const } : {}),
      });
    }
    this.stands = stands;
    return out;
  }

  // The list as one reader sees it, or null while what their cursor names
  // still holds. me: 0 for a browser with no Guest yet, who only reads.
  read(me: number, since: string | null, now: number): CommonsView | null {
    const live = this.live(me, now);
    const mutedUntil = me ? this.mutedUntil(me, now) : undefined;
    const writing = this.deps.writing;
    const state = createHash('sha1')
      .update(JSON.stringify([me, live, mutedUntil ?? 0, writing]))
      .digest('hex')
      .slice(0, 10);
    const last = this.one<{ id: number }>('SELECT COALESCE(max(id),0) id FROM commons')!.id;
    const marks = this.marks();
    const [wasLast, wasMarks, wasState] = (since ?? '').split('.');
    const from = Number(wasLast);
    const full =
      wasMarks !== marks ||
      wasLast === '' ||
      !Number.isInteger(from) ||
      from > last ||
      last - from > ROWS_READ;
    if (!full && from === last && wasState === state) return null;
    return {
      cursor: `${last}.${marks}.${state}`,
      ...(full ? { full: true as const } : {}),
      rows: full
        ? this.whole(me, now)
        : keepRows(this.shown(me, this.rows<Line>(`${VISIBLE} AND id>? ORDER BY id`, from))),
      live,
      writing,
      ...(mutedUntil !== undefined ? { mutedUntil } : {}),
    };
  }

  // --- writing ---

  private mutedUntil(id: number, now: number): number | undefined {
    return this.one<{ until: number }>(
      'SELECT until FROM commons_mutes WHERE owner=? AND until>?',
      id,
      now,
    )?.until;
  }

  private mayWrite(id: number, now: number): CommonsPerson {
    check(this.deps.writing, 'Nobody can write here for now.');
    const who = this.deps.find(id);
    check(who, 'Reload the page to write.');
    const until = this.mutedUntil(id, now);
    if (until !== undefined) throw new CommonsError('You cannot write for now.', until);
    return who;
  }

  private writer(who: CommonsPerson, place: string): Writer {
    const played = Object.values(who.progress?.champions ?? {}).some((c) => c.games > 0);
    return { id: who.id, guest: who.id < 0, newcomer: !played, place };
  }

  private insert(l: Partial<Line> & Pick<Line, 'owner' | 'at' | 'kind'>): void {
    this.run(
      'INSERT INTO commons(owner,at,kind,text,champion,place,mark,n,until,toward) VALUES(?,?,?,?,?,?,?,?,?,?)',
      l.owner,
      l.at,
      l.kind,
      l.text ?? null,
      l.champion ?? null,
      l.place ?? null,
      l.mark ?? null,
      l.n ?? null,
      l.until ?? null,
      l.toward ?? null,
    );
  }

  private wrote(w: Writer, text: string | null, now: number): void {
    this.pace.note(w, text, now);
    this.wroteFrom.set(w.id, { place: w.place, at: now });
    if (w.guest) this.deps.keepGuest?.(w.id);
  }

  // place: the connection's key (server/code_guess.ts budgetKey).
  say(id: number, raw: unknown, place: string, now: number): void {
    const w = this.writer(this.mayWrite(id, now), place);
    const line = readLine(raw);
    if (!line.ok) throw new CommonsError(line.why);
    const wait = this.pace.waitMs(w, now);
    check(wait === 0, waitWords(wait));
    check(!this.pace.repeats(w, line.text, now), 'You just said that.');
    this.insert({ owner: id, at: now, kind: 'say', text: line.text });
    this.wrote(w, line.text, now);
  }

  // "wants to play": one standing call a person, the last one.
  call(id: number, at: unknown, place: string, now: number): void {
    const w = this.writer(this.mayWrite(id, now), place);
    const where = this.deps.callable.find((p) => p === at);
    check(where, 'This game is not open.');
    check(
      !this.one(
        "SELECT 1 FROM commons WHERE owner=? AND kind='call' AND place=? AND until>? AND hidden IS NULL",
        id,
        where,
        now,
      ),
      'You already asked. It stays up for ten minutes.',
    );
    const wait = this.pace.waitMs(w, now);
    check(wait === 0, waitWords(wait));
    // The ones before leave the list; one reported stays for its review.
    const ended =
      this.run(
        `DELETE FROM commons WHERE owner=? AND kind='call' AND hidden IS NULL
         AND id NOT IN (SELECT line FROM commons_reports)`,
        id,
      ) +
      this.run(
        "UPDATE commons SET until=? WHERE owner=? AND kind='call' AND until>?",
        now,
        id,
        now,
      );
    if (ended > 0) this.restate();
    this.insert({ owner: id, at: now, kind: 'call', place: where, until: now + CALL_MS });
    this.wrote(w, null, now);
  }

  // Join was pressed on a call: its caller, and everyone, sees who comes.
  answer(id: number, line: unknown, place: string, now: number): void {
    const w = this.writer(this.mayWrite(id, now), place);
    const call = this.line(line);
    check(call?.kind === 'call' && (call.until ?? 0) > now && !this.deps.blocked(id, call.owner));
    if (call.owner === id) return;
    if (
      this.one(
        "SELECT 1 FROM commons WHERE owner=? AND kind='answer' AND toward=? AND at>=?",
        id,
        call.owner,
        call.at,
      ) ||
      this.pace.waitMs(w, now) > 0
    )
      return;
    this.insert({
      owner: id,
      at: now,
      kind: 'answer',
      place: call.place,
      toward: call.owner,
      until: now + ANSWER_MS,
    });
    this.wrote(w, null, now);
  }

  private line(id: unknown): Line | undefined {
    return typeof id === 'number' && Number.isInteger(id)
      ? this.one<Line>(`${VISIBLE} AND id=?`, id)
      : undefined;
  }

  // Three people on three connections hide a message for everyone. The
  // connections are only ever in memory: the reports whose own are forgotten
  // count as one.
  report(id: number, line: unknown, place: string, now: number): void {
    check(this.deps.find(id), 'Reload the page to report.');
    const l = this.line(line);
    check(l && written(l) && l.owner !== id && !this.deps.blocked(id, l.owner));
    const mine = (this.reported.get(id) ?? []).filter((t) => now - t < DAY);
    check(now - (mine.at(-1) ?? -Infinity) >= REPORT_GAP_MS, 'Wait a moment, then report it.');
    check(mine.length < REPORTS_PER_DAY, 'That is all for today. Block them instead.');
    this.reported.set(id, [...mine, now]);
    this.run('INSERT OR IGNORE INTO commons_reports VALUES(?,?,?)', l.id, id, now);
    const from = this.reportedFrom.get(l.id) ?? new Map<number, { place: string; at: number }>();
    from.set(id, { place, at: now });
    this.reportedFrom.set(l.id, from);
    const people = this.rows<{ owner: number }>(
      'SELECT owner FROM commons_reports WHERE line=?',
      l.id,
    );
    const known = new Set(people.flatMap((p) => from.get(p.owner)?.place ?? []));
    const places = known.size + (people.some((p) => !from.has(p.owner)) ? 1 : 0);
    if (people.length >= REPORTS_TO_HIDE && places >= REPORTS_TO_HIDE) this.hide(l, now);
    // The reader's own list loses it at once.
    this.restate();
  }

  private hide(l: Line, now: number): void {
    this.run('UPDATE commons SET hidden=? WHERE id=?', now, l.id);
    this.reportedFrom.delete(l.id);
    const { n } = this.one<{ n: number }>(
      'SELECT count(*) n FROM commons WHERE owner=? AND hidden>?',
      l.owner,
      now - 7 * DAY,
    )!;
    const barred = n >= HIDDEN_TO_BAR;
    const until = now + (barred ? BAR_MS : MUTE_MS);
    this.run(
      `INSERT INTO commons_mutes VALUES(?,?,?,?)
       ON CONFLICT(owner) DO UPDATE SET until=max(until,excluded.until),at=excluded.at,why=excluded.why`,
      l.owner,
      until,
      now,
      barred ? 'hidden messages' : 'reports',
    );
    const from = this.wroteFrom.get(l.owner);
    if (from) this.pace.quieten(from.place, now + MUTE_MS);
    this.deps.log?.(
      `chat: message ${l.id} hidden after ${REPORTS_TO_HIDE} reports, its writer muted for ${
        barred ? '7 days' : '1 hour'
      }`,
    );
  }

  // --- what people do ---

  // Somebody's match is on their screen: most of what is played is never
  // played to its end, and a list of ends alone would look empty.
  started(owner: number, place: Place, champion: string | null, now: number): void {
    if (
      this.one(
        "SELECT 1 FROM commons WHERE owner=? AND kind='started' AND place=? AND at>?",
        owner,
        place,
        now - STARTED_GAP_MS,
      )
    )
      return;
    this.insert({ owner, at: now, kind: 'started', champion, place });
  }

  // told: what the community made of the result (server/social.ts finish).
  finished(owner: number, result: Finish, told: string | null, now: number): void {
    if (!result.won && !(result.points > 0) && told === null) return;
    const mark = told === 'First victory' ? 'first' : told === 'Personal best' ? 'best' : told;
    this.insert({
      owner,
      at: now,
      kind: result.won ? 'won' : 'played',
      champion: result.champion,
      place: result.game ?? result.mode,
      mark,
      n: mark === 'best' ? result.takedowns : null,
    });
  }

  openedLobby(owner: number, now: number): void {
    if (
      this.one(
        "SELECT 1 FROM commons WHERE owner=? AND kind='lobby' AND at>?",
        owner,
        now - LOBBY_GAP_MS,
      )
    )
      return;
    this.insert({ owner, at: now, kind: 'lobby' });
  }

  // --- keeping ---

  // Called only on creation of a new account with the same guest cookie.
  claim(guest: number, account: number): void {
    if (guest >= 0 || account <= 0) return;
    this.run('UPDATE commons SET owner=? WHERE owner=?', account, guest);
    this.run('UPDATE commons SET toward=? WHERE toward=?', account, guest);
    this.run('UPDATE OR REPLACE commons_reports SET owner=? WHERE owner=?', account, guest);
    this.run('UPDATE OR REPLACE commons_mutes SET owner=? WHERE owner=?', account, guest);
    this.pace.claim(guest, account);
    for (const map of [this.reported, this.wroteFrom] as Map<number, unknown>[]) {
      if (map.has(guest)) map.set(account, map.get(guest));
      map.delete(guest);
    }
    for (const from of this.reportedFrom.values()) {
      const place = from.get(guest);
      if (place !== undefined) from.set(account, place);
      from.delete(guest);
    }
    this.restate();
  }

  prune(now: number): void {
    let gone = this.run('DELETE FROM commons WHERE hidden IS NULL AND at<?', now - LINE_KEPT_MS);
    gone += this.run('DELETE FROM commons WHERE hidden<?', now - HIDDEN_KEPT_MS);
    // An account or a Guest that is no more takes its lines along.
    for (const { owner } of this.rows<{ owner: number }>(
      `SELECT owner FROM commons UNION SELECT toward FROM commons WHERE toward IS NOT NULL
       UNION SELECT owner FROM commons_reports UNION SELECT owner FROM commons_mutes`,
    )) {
      if (this.deps.find(owner)) continue;
      gone += this.run('DELETE FROM commons WHERE owner=? OR toward=?', owner, owner);
      this.run('DELETE FROM commons_reports WHERE owner=?', owner);
      this.run('DELETE FROM commons_mutes WHERE owner=?', owner);
    }
    this.run('DELETE FROM commons_reports WHERE line NOT IN (SELECT id FROM commons)');
    this.run('DELETE FROM commons_mutes WHERE until<=?', now);
    if (gone > 0) this.restate();
    this.pace.prune(now);
    for (const [id, at] of this.reported)
      if (now - (at.at(-1) ?? 0) >= DAY) this.reported.delete(id);
    for (const [id, w] of this.wroteFrom) if (now - w.at >= DAY) this.wroteFrom.delete(id);
    for (const [id, from] of this.reportedFrom) {
      for (const [who, r] of from) if (now - r.at >= DAY) from.delete(who);
      if (from.size === 0) this.reportedFrom.delete(id);
    }
  }
}
