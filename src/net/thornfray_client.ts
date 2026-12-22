// The client's side of a Thornfray on the wire (net/fray_wire.ts, ADR
// 0035): entering a game over the session's socket with the pick, the
// gathering's Start now, and reading back what the server sends for it: the
// gathering's card, each round's start (match_start's royale.tf), the
// snapshot's block of the round and the result after the last. The reading
// is tolerant, on the pattern of net/royale_client.ts: a message that is
// not one comes back null or false.

import { type FrayGameId, frayGameOf } from '../sim/content/bouts/games';
import { BOUT_SEATS } from '../sim/content/bouts/match';
import type { Vec3 } from '../sim/geo';
import type {
  FrayClientMsg,
  FrayEndRow,
  FrayGather,
  FrayResult,
  FraySeatRow,
  FraySide,
  FraySnap,
  FrayStart,
  SnapClaim,
} from './fray_wire';
import { goalOffWire, type WireGoal } from './goal_wire';

export interface ThornfrayEntry {
  game: FrayGameId;
  championId: string;
  sigils: [string, string];
  skin: number;
}

// Enter a game: a seat held for the person in a match of it, or its
// gathering. The server answers with the gathering's card, then each
// round's match_start.
export function thornfrayEnterMsg(
  pick: ThornfrayEntry,
): Extract<FrayClientMsg, { t: 'thornfray' }> {
  return {
    t: 'thornfray',
    game: pick.game,
    championId: pick.championId,
    sigils: [pick.sigils[0], pick.sigils[1]],
    skin: pick.skin,
  };
}

// What a Thornfray's socket says on opening: its entry alone, which takes
// back a seat held for the person too (server/thornfray_service.ts enter).
// Never the session's hello: the server answers one with any other seat
// the account holds (a 5v5's, a battle royale's), whose match would then
// play on the Thornfray's screen while the entry, from a client already in
// a match, was ignored.
export function thornfrayOpenMsgs(pick: ThornfrayEntry): FrayClientMsg[] {
  return [thornfrayEnterMsg(pick)];
}

// The gathering's Start now, its opener's.
export function thornfrayStartMsg(): Extract<FrayClientMsg, { t: 'thornfray_start' }> {
  return { t: 'thornfray_start' };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown): v is number => num(v) && Number.isInteger(v);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const side = (v: unknown): v is FraySide => v === 0 || v === 1;
const sideOrNone = (v: unknown): v is FraySide | null => v === null || side(v);

function gameId(v: unknown): FrayGameId | null {
  return frayGameOf(v)?.id ?? null;
}

function scores(v: unknown): [number, number] | null {
  return Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]) ? [v[0], v[1]] : null;
}

// Every row of a list read by `read`, or null when one of them is not one.
function rows<T>(v: unknown, read: (row: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const raw of v) {
    const row = read(raw);
    if (row === null) return null;
    out.push(row);
  }
  return out;
}

export function isThornfrayGather(msg: unknown): msg is FrayGather {
  if (!obj(msg) || msg.t !== 'thornfray_gather' || gameId(msg.game) === null) return false;
  return int(msg.people) && int(msg.of) && num(msg.startsIn) && typeof msg.opener === 'boolean';
}

function seatRow(v: unknown): FraySeatRow | null {
  if (!Array.isArray(v) || v.length !== 6) return null;
  const [unit, name, champion, bot, of, points] = v as unknown[];
  if (!int(unit) || typeof name !== 'string' || typeof champion !== 'string') return null;
  if (!sideOrNone(of) || !num(points)) return null;
  return [unit, name, champion, bot === 1 ? 1 : 0, of, points];
}

// A round's start as match_start's royale block carries it, or null for a
// battle royale's (no tf) or one that cannot be read. The rows are in seat
// order, so one unreadable row refuses the whole.
export function boutStartOf(royale: unknown): FrayStart | null {
  if (!obj(royale) || !obj(royale.tf)) return null;
  const { b, n, s } = royale.tf;
  const g = gameId(royale.tf.g);
  const t = rows(royale.tf.t, seatRow);
  if (g === null || !int(b) || !int(n) || b < 0 || b >= n || !int(s)) return null;
  if (!t || t.length === 0 || t.length > BOUT_SEATS || s < 0 || s >= t.length) return null;
  return { g, b, n, s, t };
}

// Who hunts and since when; with `at` still to come, who is about to.
// `weak`: its health burns until it catches someone.
export interface HunterLine {
  seat: number;
  at: number;
  weak: boolean;
}

function hunterOf(v: unknown): HunterLine | null {
  if (!obj(v) || !int(v.s) || !num(v.at)) return null;
  return { seat: v.s, at: v.at, weak: v.w === 1 };
}

function pointOf(v: unknown): Vec3 | null {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(num)) return null;
  const [x, y, z] = v as [number, number, number];
  return { x, y, z };
}

// The snapshot's block of the round as the mirror keeps it (the mode
// block's tf), its goals read back.
export interface BoutLine {
  cs: number[];
  pl: number;
  ss: [number, number] | null;
  goals: WireGoal[];
  // Each goal's claim, in the goals' order; empty when none is told.
  claims: SnapClaim[];
  // The Hunt: who hunts, or is about to; absent while nobody does, and
  // everywhere else.
  hunter?: HunterLine;
  // To the hunter alone, where the nearest of the others stands; to one of
  // the others, that the hunter is after it.
  prey?: Vec3;
  chased?: true;
  o: FraySnap['o'] | null;
}

function claimOf(v: unknown): SnapClaim | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const [held, taking, share, contested] = v as unknown[];
  if (!sideOrNone(held) || !sideOrNone(taking) || !num(share)) return null;
  return [held, taking, share, contested === 1 ? 1 : 0];
}

function outcomeOf(v: unknown): FraySnap['o'] | null {
  if (!obj(v)) return null;
  if (int(v.w)) return { w: v.w };
  return side(v.sd) ? { sd: v.sd } : null;
}

// Null outside a bout.
export function boutLineOf(view: { tf?: unknown } | null | undefined): BoutLine | null {
  const tf = view?.tf;
  if (!obj(tf) || !int(tf.pl)) return null;
  const cs = rows(tf.cs, (c) => (num(c) ? c : null));
  if (!cs) return null;
  const goals = rows(tf.g ?? [], goalOffWire) ?? [];
  const claims = rows(tf.gp ?? [], claimOf) ?? [];
  const hunter = hunterOf(tf.hu);
  const prey = pointOf(tf.pr);
  return {
    cs,
    pl: tf.pl,
    ss: scores(tf.ss),
    goals,
    claims: claims.length === goals.length ? claims : [],
    ...(hunter ? { hunter } : {}),
    ...(prey ? { prey } : {}),
    ...(tf.ch === 1 ? { chased: true as const } : {}),
    o: outcomeOf(tf.o),
  };
}

function endRow(v: unknown): FrayEndRow | null {
  if (!Array.isArray(v) || v.length < 8 || v.length > 9) return null;
  const [seat, name, champion, bot, of, count, takedowns, falls] = v as unknown[];
  if (!int(seat) || typeof name !== 'string' || typeof champion !== 'string') return null;
  if (!sideOrNone(of) || !num(count) || !int(takedowns) || !int(falls)) return null;
  const done = huntDone(v[8]);
  const row = [seat, name, champion, bot === 1 ? 1 : 0, of, count, takedowns, falls] as const;
  return done ? [...row, done] : [...row];
}

function huntDone(v: unknown): [number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const [caught, felled, helped] = v as unknown[];
  return int(caught) && int(felled) && int(helped) ? [caught, felled, helped] : null;
}

// A server message that is a Thornfray's result for this person.
export function thornfrayResultOf(msg: unknown): FrayResult | null {
  if (!obj(msg) || msg.t !== 'thornfray_result') return null;
  const { won, place, of, seat, points } = msg;
  const g = gameId(msg.g);
  const table = rows(msg.table, endRow);
  if (g === null || typeof won !== 'boolean' || !table) return null;
  if (!int(place) || !int(of) || !int(seat) || !num(points)) return null;
  const ss = scores(msg.ss);
  const replays = Array.isArray(msg.replays) ? msg.replays.filter(int) : [];
  return {
    t: 'thornfray_result',
    g,
    won,
    place,
    of,
    seat,
    ...(ss ? { ss } : {}),
    points,
    table,
    replays,
  };
}
