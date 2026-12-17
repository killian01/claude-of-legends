// The Arena's running half (docs/design/bots.md, ADR 0013): a planned match
// goes to the runner, its outcome moves the Arena ratings through the same
// arithmetic a live match uses (server/match_rating.ts), the replay is
// saved and the match recorded like any other, queue 'arena'. Rounds run
// when due, on-demand matches from the daily allocation. Every dependency
// is injected, so a test runs the whole path inline with a canned result.

import type { FastMatchRequest, FastMatchResult } from '../src/fast_match';
import type { TeamId } from '../src/sim/types';
import {
  ARENA_PLAY_NOW_PER_DAY,
  ARENA_ROUND_MS,
  type ArenaMatchPlan,
  arenaPicks,
  dueRound,
  planPlayNow,
  planRound,
  playNowAllowed,
} from './arena';
import { addEntry } from './bot_records';
import type { BotStore } from './bot_store';
import type { BotOutcome } from './bots';
import { type OwnedSeat, type RatingBook, rateMatch } from './match_rating';
import { buildMatchRecord, type MatchRecord } from './records';

// A full match at 20 Hz runs 18 to 25 minutes; past this the Arena calls
// it a draw and records nothing.
export const ARENA_MAX_TICKS = 20 * 60 * 40;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ArenaDeps {
  store: BotStore;
  runner: { run: (req: FastMatchRequest) => Promise<FastMatchResult> };
  nameOf: (accountId: number) => string | null;
  // Match ids are shared with live matches, so replay ids never collide.
  nextMatchId: () => number;
  // May throw; the match is then recorded without a replay.
  saveReplay: (id: number, record: FastMatchResult['record']) => void;
  recordMatch: (rec: MatchRecord) => void;
  now?: () => number;
  maxTicks?: number;
  roundMs?: number;
  playNowPerDay?: number;
  log?: (line: string) => void;
}

export interface ArenaSeatResult {
  accountId: number;
  botId: string;
  team: TeamId;
  delta: number;
  rating: number;
}

export interface ArenaMatchSummary {
  matchId: number;
  winner: TeamId | null;
  ticks: number;
  rated: boolean;
  replayId?: number;
  seats: ArenaSeatResult[];
}

function poolOf(deps: ArenaDeps) {
  return {
    ratingOf: (botId: string) => deps.store.botRating(botId, 'arena').rating,
    nameOf: deps.nameOf,
  };
}

export async function runArenaMatch(
  deps: ArenaDeps,
  plan: ArenaMatchPlan,
  opts: { rated?: boolean } = {},
): Promise<ArenaMatchSummary> {
  const now = (deps.now ?? Date.now)();
  const matchId = deps.nextMatchId();
  const seed = (now % 2_000_000_000) + matchId;
  const picks = arenaPicks(plan, seed);
  const result = await deps.runner.run({
    seed,
    picks,
    maxTicks: deps.maxTicks ?? ARENA_MAX_TICKS,
  });
  const summary: ArenaMatchSummary = {
    matchId,
    winner: result.winner,
    ticks: result.ticks,
    rated: false,
    seats: plan.seats.map((s) => ({
      accountId: s.bot.accountId,
      botId: s.bot.id,
      team: s.team,
      delta: 0,
      rating: deps.store.botRating(s.bot.id, 'arena').rating,
    })),
  };
  if (result.winner === null) {
    deps.log?.(`arena match ${matchId}: no winner after ${result.ticks} ticks, not recorded`);
    return summary;
  }
  const winner = result.winner;
  // The rating: every bot seat is an owned seat, and on the Arena way the
  // subject is the bot itself (ADR 0016). House bots move nothing.
  const owned: OwnedSeat[] = plan.seats.map((s) => ({
    accountId: s.bot.accountId,
    team: s.team,
    way: 'bot',
    botId: s.bot.id,
  }));
  const book: RatingBook = {
    read: (seat) => deps.store.botRating(seat.botId ?? '', 'arena').rating,
    apply: (seat, delta) =>
      deps.store.applyBotRating(seat.botId ?? '', seat.accountId, 'arena', delta),
  };
  const outcome = rateMatch(owned, winner, opts.rated !== false, book);
  summary.rated = outcome.rated;
  // Keyed by bot, since two bots of one account could in principle sit in
  // one match even though the seating rule stops it today.
  const deltas = new Map<string, number>();
  // The match record still names accounts, so it needs the movement keyed
  // that way too (server/records.ts).
  const deltasByAccount = new Map<number, number>();
  for (const r of outcome.results) {
    if (r.botId !== undefined) deltas.set(r.botId, r.delta);
    deltasByAccount.set(r.accountId, r.delta);
  }
  summary.seats = plan.seats.map((s) => ({
    accountId: s.bot.accountId,
    botId: s.bot.id,
    team: s.team,
    delta: deltas.get(s.bot.id) ?? 0,
    rating: deps.store.botRating(s.bot.id, 'arena').rating,
  }));
  // The replay first, so the record can point at it.
  let replayId: number | undefined;
  try {
    deps.saveReplay(matchId, result.record);
    replayId = matchId;
  } catch (err) {
    deps.log?.(`arena match ${matchId}: replay save failed: ${(err as Error).message}`);
  }
  summary.replayId = replayId;
  // The record: bot seats carry their account and their way; house bots
  // their champion's name, like a live match.
  const accountIdByUnit = new Map<number, number>();
  const ways = new Map<number, 'bot'>();
  const nameByUnit = new Map<number, string>();
  picks.forEach((p, i) => {
    const unitId = result.unitIds[i];
    if (unitId === undefined) return;
    nameByUnit.set(unitId, p.name);
    const seat = plan.seats[i];
    if (i < plan.seats.length && seat) {
      accountIdByUnit.set(unitId, seat.bot.accountId);
      ways.set(unitId, 'bot');
    }
  });
  const rows = result.score.map((r) => ({ ...r, player: nameByUnit.get(r.unitId) ?? r.player }));
  // What each bot seat did, for its owner's Briefing and the night coach,
  // and one more entry on each bot's Record (server/bot_records.ts).
  plan.seats.forEach((s, i) => {
    deps.store.addBotReport({
      matchId,
      botId: s.bot.id,
      seatIndex: i,
      unitId: result.unitIds[i] ?? 0,
      picks,
      report: result.report,
      at: now,
    });
    const delta = deltas.get(s.bot.id);
    addEntry(deps.store, s.bot.id, s.bot.accountId, {
      kind: 'arena',
      at: now,
      seed: result.record.seed,
      team: s.team,
      winner,
      ticks: result.ticks,
      version: s.bot.version,
      edited: false,
      botUnitId: result.unitIds[i] ?? 0,
      score: rows,
      report: result.report,
      replayId: replayId ?? null,
      ...(outcome.rated && delta !== undefined ? { ratingDelta: delta } : {}),
    });
  });
  // The match has been played and rated: a log that cannot be written (a
  // full disk) costs its line, never the answer to Play now or the rest of
  // the round.
  try {
    deps.recordMatch(
      buildMatchRecord(
        rows,
        accountIdByUnit,
        winner,
        result.time,
        now,
        { rated: outcome.rated, deltas: deltasByAccount, ways, queue: 'arena' },
        replayId,
      ),
    );
  } catch (err) {
    deps.log?.(`arena match ${matchId}: match log append failed: ${(err as Error).message}`);
  }
  deps.log?.(
    `arena match ${matchId}: team ${winner + 1} won after ${Math.round(result.time)} s ` +
      `(${plan.seats.length} bot seat(s))`,
  );
  return summary;
}

// A challenge (CONTEXT.md): the account's bot against one ranked bot it
// chose, now, on the server, unrated, from the same daily allowance as
// play now; house bots around both. Both Records get the match.
export async function challenge(
  deps: ArenaDeps,
  accountId: number,
  botId: unknown,
  targetId: unknown,
): Promise<BotOutcome<ArenaMatchSummary & { myTeam: 0 }>> {
  if (typeof botId !== 'string' || typeof targetId !== 'string') {
    return { ok: false, error: 'malformed request' };
  }
  const bot = deps.store.getBot(botId);
  if (!bot || bot.accountId !== accountId) {
    return { ok: false, error: 'no such bot on this account' };
  }
  const target = deps.store.getBot(targetId);
  if (!target?.deposited) return { ok: false, error: 'that bot is not ranked' };
  if (target.accountId === accountId) {
    return { ok: false, error: 'challenge a bot of another account (spar your own)' };
  }
  const now = (deps.now ?? Date.now)();
  const cap = deps.playNowPerDay ?? ARENA_PLAY_NOW_PER_DAY;
  if (!playNowAllowed(deps.store.arenaEventsSince(accountId, now - DAY_MS), cap)) {
    return {
      ok: false,
      error: `daily limit reached (${cap} Arena matches per day); try again tomorrow`,
    };
  }
  const owner = deps.nameOf(accountId);
  const theirs = deps.nameOf(target.accountId);
  if (owner === null || theirs === null) return { ok: false, error: 'cannot enter the Arena' };
  deps.store.addArenaEvent(accountId, now);
  const plan: ArenaMatchPlan = {
    seats: [
      { bot, owner, team: 0 },
      { bot: target, owner: theirs, team: 1 },
    ],
  };
  try {
    const summary = await runArenaMatch(deps, plan, { rated: false });
    return { ok: true, ...summary, myTeam: 0 };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export function roundDue(deps: ArenaDeps): boolean {
  return dueRound(
    deps.store.arenaLastRoundAt(),
    (deps.now ?? Date.now)(),
    deps.roundMs ?? ARENA_ROUND_MS,
  );
}

// A round: every deposited bot plays once. The round's time is written
// first, so a crash mid-round does not replay it on every restart.
export async function runArenaRound(deps: ArenaDeps): Promise<{ matches: number }> {
  const now = (deps.now ?? Date.now)();
  deps.store.setArenaLastRoundAt(now);
  const plans = planRound(deps.store.listDeposited(), poolOf(deps));
  // One match that fails (a store write on a full disk) costs only itself.
  for (const plan of plans) {
    try {
      await runArenaMatch(deps, plan);
    } catch (err) {
      deps.log?.(`arena round: a match failed: ${(err as Error).message}`);
    }
  }
  if (plans.length > 0) deps.log?.(`arena round: ${plans.length} match(es)`);
  return { matches: plans.length };
}

// One on-demand match for the account's bot, from the daily allocation.
export async function playNow(
  deps: ArenaDeps,
  accountId: number,
  botId: unknown,
): Promise<BotOutcome<ArenaMatchSummary & { myTeam: 0 }>> {
  if (typeof botId !== 'string') return { ok: false, error: 'malformed request' };
  const bot = deps.store.getBot(botId);
  if (!bot || bot.accountId !== accountId)
    return { ok: false, error: 'no such bot on this account' };
  const now = (deps.now ?? Date.now)();
  const cap = deps.playNowPerDay ?? ARENA_PLAY_NOW_PER_DAY;
  if (!playNowAllowed(deps.store.arenaEventsSince(accountId, now - DAY_MS), cap)) {
    return {
      ok: false,
      error: `daily limit reached (${cap} Arena matches per day); try again tomorrow`,
    };
  }
  const plan = planPlayNow(bot, deps.store.listDeposited(), poolOf(deps));
  if (!plan) return { ok: false, error: 'this account cannot enter the Arena' };
  deps.store.addArenaEvent(accountId, now);
  try {
    const summary = await runArenaMatch(deps, plan);
    return { ok: true, ...summary, myTeam: 0 };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
