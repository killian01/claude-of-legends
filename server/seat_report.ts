// The seat report (PRIVACY.md): one line per seat a person held in an
// online match, written when the seat ends, in seats.jsonl under the data
// directory. It says whether a seat moved, waited on a slow load, or
// fought a laggy connection, and nothing more. No name, no account
// id, no address: whether the seat was a Guest's, what the seat did, how
// long the match took to load, the measured round trip to the server, the
// country Cloudflare names for the connection, whether the browser said
// it was a phone and which family of browser and of system it said it
// was, the seat's first moments (a blow given and taken, a
// takedown, a fall, a cache), the frames a second the page drew and how
// finely it drew them. Pure, so a test reads every field without a socket.

import type { DrawnQualityWire } from '../src/net/protocol';
import type { RoyaleVariant } from '../src/net/royale_wire';
import type { FrayGameId } from '../src/sim/content/bouts/games';
import { DT } from '../src/sim/types';
import type { SeatStats } from './match';
import type { HumanMoments } from './royale_encounters';
import type { ReturnReport } from './royale_recovery';

// 2: the seat's first moments and the page's frame rate (2026-10-03).
// 3: how finely the page drew, its quality step and pixels (2026-10-06).
// 4: a Thornfray's seat, with its bouts' replay ids (2026-10-20).
// 5: the browser's family and the system's (2026-12-21).
// 6: the frames a second and the page's standstill are the match's alone
// (before, a short seat's were also the menus' before it, drawn at the
// screen's own rate, and the seat before it on the same connection), and
// a frame that took over a second with the tab in view is counted
// (2026-12-21). Lines from 6 on read lower than those before for the same
// play. With it: whether the browser draws in software, and the player's
// own choice of graphics.
export const SEAT_REPORT_VERSION = 6;

// How the seat ended: the pause menu's Leave or the end screen's way out
// ('menu'), the socket closing with no word (a closed tab, a lost network:
// 'closed'), the AFK sweep ('idle'), or the match ending with the seat
// still held ('ended').
export type SeatEnd = 'menu' | 'closed' | 'idle' | 'ended';
// 'royale': a battle royale seat (server/royale_service.ts), its variant
// beside it. 'thornfray': a Thornfray's seat over its bouts
// (server/thornfray_service.ts), its bouts' replay ids beside it.
export type SeatQueue = 'public' | 'lobby' | 'forge' | 'royale' | 'thornfray';
// The family of browser a seat was held in and the family of system under
// it, as the browser said: what a slow seat is read beside, never a
// version. Every browser on an iPhone or an iPad draws with Safari's
// engine, so it is told as Safari; a page shown inside another app is a
// 'webview'.
export type SeatBrowser =
  | 'firefox'
  | 'chrome'
  | 'edge'
  | 'safari'
  | 'opera'
  | 'samsung'
  | 'webview'
  | 'other';
export type SeatSystem = 'windows' | 'mac' | 'linux' | 'android' | 'ios' | 'chromeos' | 'other';

export interface SeatReport {
  v: number;
  at: number;
  how: SeatEnd;
  queue: SeatQueue;
  // A battle royale's variant (ADR 0031); absent on every other seat.
  variant?: RoyaleVariant;
  // A battle royale's crew size in Crews (ADR 0034); absent in Solo.
  crew?: 3 | 5;
  // Which of the Thornfray's games (content/bouts/games.ts); absent on
  // every other seat.
  game?: FrayGameId;
  // A Thornfray's bouts played so far, by their replay ids, in order
  // (ADR 0035); absent on every other seat.
  replays?: number[];
  guest: boolean;
  dropIn: boolean;
  mobile: boolean;
  // The browser's family and the system's (version 5 lines on).
  browser: SeatBrowser;
  system: SeatSystem;
  country: string | null;
  // Seconds the seat was held, and the match clock when it ended.
  heldS: number;
  matchS: number;
  // Seconds from the seat's start to the client saying its match was on
  // screen; null when it never said so.
  loadS: number | null;
  // Seconds from the seat's start to its first command; null for none.
  firstOrderS: number | null;
  orders: number;
  // The orders by kind (server/match.ts SEAT_ORDER_KINDS).
  kinds: Record<string, number>;
  // The first steps the player did in this seat, in the order they did
  // them, and 'off' when they hid the guide (src/ui/first_steps.ts); a
  // browser that did a step in an earlier match does not tell it again.
  steps: string[];
  walkedM: number;
  points: number;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  // The measured round trip (the game's own probe, echoed by the page),
  // median and worst, in ms.
  pingMs: number | null;
  pingMaxMs: number | null;
  // What the worst round trip was made of (version 5 lines on): the
  // longest the page said it stood still between two paints, and the worst
  // round trip among the echoes the page answered without standing still
  // (under STILL_MS), which is the line's own. Null when the page never
  // said, or never answered one that way.
  hitchMs: number | null;
  lineMaxMs: number | null;
  // Seconds the player waited for the match's first picture, by their
  // page's clock, from the moment they were sent to wait for it, the
  // downloads before the seat included; null when the page never said.
  doorS: number | null;
  // The seat's first moments, in seconds from its start (server/match.ts
  // noteMoments): a blow given to a champion, one taken from a champion, a
  // takedown, the champion's first fall, the first cache it opened; null
  // for one that never came. What a visitor who left had met by then.
  firstHitS: number | null;
  firstHurtS: number | null;
  firstTakedownS: number | null;
  diedS: number | null;
  firstCacheS: number | null;
  // Elapsed time to the first successful human pick. Missing in older
  // reports, null for a measured connection without a successful pick.
  firstGraftS?: number | null;
  // The actual return after this connection's first fall in Solo Respawn.
  // Null without a fall. Missing in older reports and in other modes.
  firstReturn?: ReturnReport | null;
  // Solo Respawn only, seconds from the seat's start. Another person in
  // the match, positive damage in either direction at impact, then damage
  // returned by the same pair on a later tick within five seconds of a hit.
  // Null for a moment that never came, absent on older reports.
  firstPeerS?: number | null;
  joinedByLink?: true;
  linkOrigin?: HumanMoments['linkOrigin'];
  linkDuel?: HumanMoments['linkDuel'];
  firstHumanContactS?: number | null;
  firstHumanExchangeS?: number | null;
  // The frames a second the page drew, as the probe's echo said, median
  // and lowest; null when it never said.
  fps: number | null;
  fpsLow: number | null;
  // How finely the page drew, as the probe's echo said
  // (src/game/quality_ladder.ts): the step it last stood on (0 the
  // device's best) and the deepest any echo of the seat named, the lean
  // level its context was made with (src/game/quality_memory.ts), its
  // pixels per CSS pixel, the picture's size in pixels ('1920x1080') and
  // whether the ground showed shadows; null when it never said.
  step: number | null;
  stepDeep: number | null;
  lean: number | null;
  ratio: number | null;
  px: string | null;
  shadows: boolean | null;
  // Whether the browser said it draws its 3D without a graphics card
  // (src/game/page_start.ts), and the graphics the player chose in the
  // settings, 'auto' when they left it to the page
  // (src/game/quality_start.ts); null when the page never said how it drew.
  soft: boolean | null;
  graphics: 'auto' | 'low' | 'high' | null;
}

// Cloudflare's country header, a two-letter code; its own codes for
// "unknown" (XX) and Tor (T1) say nothing about where anyone is.
export function countryOf(header: unknown): string | null {
  const v = Array.isArray(header) ? header[0] : header;
  if (typeof v !== 'string' || !/^[A-Z]{2}$/.test(v)) return null;
  return v === 'XX' || v === 'T1' ? null : v;
}

// What the browser says it is: a phone or a tablet, or not.
export function isMobileAgent(userAgent: unknown): boolean {
  return typeof userAgent === 'string' && /Mobi|Android|iPhone|iPad|iPod/i.test(userAgent);
}

const APPLE_HANDHELD = /iPhone|iPad|iPod/;

// The family of browser the user agent names. The order matters: Edge,
// Opera and Samsung's browser all say Chrome as well, and Chrome says
// Safari.
export function browserOf(userAgent: unknown): SeatBrowser {
  if (typeof userAgent !== 'string') return 'other';
  if (APPLE_HANDHELD.test(userAgent)) return /Safari\//.test(userAgent) ? 'safari' : 'webview';
  if (/; wv\)/.test(userAgent)) return 'webview';
  if (/Edg(e|A)?\//.test(userAgent)) return 'edge';
  if (/OPR\/|Opera/.test(userAgent)) return 'opera';
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung';
  if (/Firefox\//.test(userAgent)) return 'firefox';
  if (/Chrom(e|ium)\//.test(userAgent)) return 'chrome';
  if (/Safari\//.test(userAgent)) return 'safari';
  return 'other';
}

// The family of system the user agent names. An Android says Linux and
// an iPhone says Mac OS X as well, so they are asked first.
export function systemOf(userAgent: unknown): SeatSystem {
  if (typeof userAgent !== 'string') return 'other';
  if (/Android/.test(userAgent)) return 'android';
  if (APPLE_HANDHELD.test(userAgent)) return 'ios';
  if (/Windows/.test(userAgent)) return 'windows';
  if (/CrOS/.test(userAgent)) return 'chromeos';
  if (/Mac OS X|Macintosh/.test(userAgent)) return 'mac';
  if (/Linux|X11/.test(userAgent)) return 'linux';
  return 'other';
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const seconds = (ticks: number): number => Math.round(ticks * DT * 10) / 10;

export interface SeatReportInput {
  at: number;
  how: SeatEnd;
  queue: SeatQueue;
  variant?: RoyaleVariant;
  crew?: 3 | 5;
  game?: FrayGameId;
  replays?: readonly number[];
  guest: boolean;
  dropIn: boolean;
  mobile: boolean;
  browser: SeatBrowser;
  system: SeatSystem;
  country: string | null;
  stats: Readonly<SeatStats>;
  tickCount: number;
  unit: { level: number; kills: number; deaths: number; assists: number; cs: number } | null;
  pings: readonly number[];
  // One for each of `pings`, GAP_UNKNOWN where the page did not say.
  gaps: readonly number[];
  fps: readonly number[];
  quality: SeenQuality | null;
}

export function buildSeatReport(i: SeatReportInput): SeatReport {
  const s = i.stats;
  const ping = median(i.pings);
  const fps = median(i.fps);
  const since = (tick: number | null): number | null =>
    tick === null ? null : seconds(tick - s.startTick);
  const q = i.quality?.last ?? null;
  const hitches = i.gaps.filter((g) => g >= 0);
  // The round trips the page answered while it was drawing along.
  const line = i.pings.filter((_, k) => {
    const g = i.gaps[k] ?? GAP_UNKNOWN;
    return g >= 0 && g < STILL_MS;
  });
  return {
    v: SEAT_REPORT_VERSION,
    at: i.at,
    how: i.how,
    queue: i.queue,
    ...(i.variant !== undefined ? { variant: i.variant } : {}),
    ...(i.crew !== undefined ? { crew: i.crew } : {}),
    ...(i.game !== undefined ? { game: i.game } : {}),
    ...(i.replays !== undefined ? { replays: [...i.replays] } : {}),
    guest: i.guest,
    dropIn: i.dropIn,
    mobile: i.mobile,
    browser: i.browser,
    system: i.system,
    country: i.country,
    heldS: seconds(i.tickCount - s.startTick),
    matchS: seconds(i.tickCount),
    loadS: s.loadedTick === null ? null : seconds(s.loadedTick - s.startTick),
    firstOrderS: s.firstOrderTick === null ? null : seconds(s.firstOrderTick - s.startTick),
    orders: s.orders,
    kinds: { ...s.kinds },
    steps: [...s.steps],
    walkedM: Math.round(s.walked),
    points: s.points,
    level: i.unit?.level ?? 0,
    kills: i.unit?.kills ?? 0,
    deaths: i.unit?.deaths ?? 0,
    assists: i.unit?.assists ?? 0,
    cs: i.unit?.cs ?? 0,
    pingMs: ping === null ? null : Math.round(ping),
    pingMaxMs: i.pings.length === 0 ? null : Math.round(Math.max(...i.pings)),
    hitchMs: hitches.length === 0 ? null : Math.round(Math.max(...hitches)),
    lineMaxMs: line.length === 0 ? null : Math.round(Math.max(...line)),
    doorS: s.doorMs === null ? null : Math.round(s.doorMs / 100) / 10,
    firstHitS: since(s.firstHitTick),
    firstHurtS: since(s.firstHurtTick),
    firstTakedownS: since(s.firstTakedownTick),
    diedS: since(s.firstDeathTick),
    firstCacheS: since(s.firstCacheTick),
    ...(i.queue === 'royale' && i.variant === 'respawn' && i.crew === undefined && s.human
      ? {
          firstGraftS: since(s.firstGraftTick ?? null),
          firstReturn: s.recovery?.report() ?? null,
          firstPeerS: since(s.human.peerTick),
          ...(s.human.joinedByLink
            ? {
                joinedByLink: true as const,
                ...(s.human.linkOrigin ? { linkOrigin: s.human.linkOrigin } : {}),
                ...(s.human.linkDuel ? { linkDuel: s.human.linkDuel } : {}),
              }
            : {}),
          firstHumanContactS: since(s.human.contactTick),
          firstHumanExchangeS: since(s.human.exchangeTick),
        }
      : {}),
    fps: fps === null ? null : Math.round(fps),
    fpsLow: i.fps.length === 0 ? null : Math.round(Math.min(...i.fps)),
    step: q?.step ?? null,
    stepDeep: i.quality?.deepest ?? null,
    lean: q?.lean ?? null,
    ratio: q?.ratio ?? null,
    px: q === null ? null : `${q.w}x${q.h}`,
    shadows: q?.shadows ?? null,
    soft: q === null ? null : q.soft === true,
    graphics: q === null ? null : (q.set ?? 'auto'),
  };
}

// A frame rate off the probe's echo: a number of frames a second a page
// can draw, or nothing.
// The page said nothing of how long it stood still before an echo.
export const GAP_UNKNOWN = -1;
// A page that went this long between two paints stood still: a round
// trip answered across it may be the page's wait, not the line's.
export const STILL_MS = 250;

// The longest wait between two paints as an echo carries it, in ms: a
// whole number up to two minutes, or null.
export function gapOnWire(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 120_000
    ? Math.round(v)
    : null;
}

// The wait for the first picture as the 'loaded' message carries it, in
// ms: up to ten minutes, or null.
export function doorOnWire(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 600_000
    ? Math.round(v)
    : null;
}

export function fpsOnWire(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1000 ? v : null;
}

// What one echo adds to a seat's samples. The frames and the standstill
// are a match's: an echo that names no drawn quality came from a menu,
// and tells neither, whatever it carries (a page loaded before the rule
// was the page's own sends its menus' frames).
export interface EchoSample {
  gap: number;
  fps: number | null;
  quality: DrawnQualityWire | null;
}

export function echoSample(fps: unknown, q: unknown, gap: unknown): EchoSample {
  const quality = qualityOnWire(q);
  if (quality === null) return { gap: GAP_UNKNOWN, fps: null, quality: null };
  return { gap: gapOnWire(gap) ?? GAP_UNKNOWN, fps: fpsOnWire(fps), quality };
}

// What a connection keeps for the seat it holds.
export interface SeatSamples {
  pings: number[];
  gaps: number[];
  fps: number[];
  quality: SeenQuality | null;
}

// A seat's line is written: the connection's next seat starts from
// nothing, not from the last echoes of this one.
export function clearSeatSamples(c: SeatSamples): void {
  c.pings.length = 0;
  c.gaps.length = 0;
  c.fps.length = 0;
  c.quality = null;
}

// How finely a page drew over a seat: what the last echo said, and the
// deepest step any of them named. A running record, not the last few
// echoes the round trips keep, so a step down in the first minute of a
// long match is still told at its end.
export interface SeenQuality {
  last: DrawnQualityWire;
  deepest: number;
}

export function seeQuality(seen: SeenQuality | null, q: DrawnQualityWire): SeenQuality {
  return { last: q, deepest: Math.max(seen?.deepest ?? 0, q.step) };
}

const whole = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

// How finely a page drew, off the probe's echo: a step and a lean level
// a ladder can have, a ratio a canvas can draw at, a picture a screen can
// hold, or nothing. Only these fields are kept, whatever else came along.
export function qualityOnWire(v: unknown): DrawnQualityWire | null {
  if (typeof v !== 'object' || v === null) return null;
  const { step, lean, ratio, w, h, shadows, soft, set } = v as Record<string, unknown>;
  if (!whole(step, 16) || !whole(lean, 4)) return null;
  if (typeof ratio !== 'number' || !(ratio >= 0.25 && ratio <= 4)) return null;
  if (!whole(w, 16384) || !whole(h, 16384) || w === 0 || h === 0) return null;
  if (typeof shadows !== 'boolean') return null;
  return {
    step,
    lean,
    ratio,
    w,
    h,
    shadows,
    ...(soft === true ? { soft: true as const } : {}),
    ...(set === 'low' || set === 'high' ? { set } : {}),
  };
}
