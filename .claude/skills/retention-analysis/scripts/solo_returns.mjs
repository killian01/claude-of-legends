// Receive anonymous, time-ordered groups over stdin. Never print input,
// including when a line is malformed. Each group covers one visitor-month.
import { existsSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { day } from './first_fight.mjs';

const DAY = 86_400_000;
const WINDOW = 120_000;
const HALF_HOUR = 30 * 60_000;
const entries = new Set(['pick', 'again', 'other', 'resume']);
function counters() {
  return {
    groups: 0,
    invalidGroups: 0,
    entries: { pick: 0, again: 0, other: 0, resume: 0, unknown: 0 },
    legacyGroups: 0,
    firstPicks: 0,
    afterPick30m: { eligible: 0, anyEntry: 0, secondPick: 0, beforeCard: 0, afterCard: 0 },
    d1Pick: { eligible: 0, returned: 0 },
    visibleCards: 0,
    eligibleCards: 0,
    clicks: 0,
    drawsAfterClick: 0,
    unpairedClicks: 0,
    unpairedReplayDraws: 0,
    firstDraws: 0,
    d1Eligible: 0,
    d1Returned: 0,
    d1ByFirstDay: {
      noCardSeen: { eligible: 0, returned: 0 },
      cardSeen: { eligible: 0, returned: 0 },
    },
  };
}

function monthEnd(at) {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

// One anchor per fully classified browser-month. A second selection can
// land in the same public match. A socket resume is never a selection.
function countPicks(events, stop, summary) {
  const first = events.find((e) => e[3] === 'pick')?.[0];
  if (first === undefined) return;
  summary.firstPicks++;
  const deadline = first + HALF_HOUR;
  if (deadline < stop) {
    const c = summary.afterPick30m;
    c.eligible++;
    let seenCard = false;
    let entered = false;
    for (const [at, name, , entry] of events) {
      if (at <= first) continue;
      if (at > deadline) break;
      if (name === 'solo_card') seenCard = true;
      if (name !== 'solo_shown' || entry === 'resume') continue;
      if (!entered) c.anyEntry++;
      entered = true;
      if (entry === 'pick') {
        c.secondPick++;
        if (seenCard) c.afterCard++;
        else c.beforeCard++;
        break;
      }
    }
  }
  const tomorrow = (Math.floor(first / DAY) + 1) * DAY;
  if (tomorrow + DAY <= stop) {
    summary.d1Pick.eligible++;
    if (events.some(([at, , , entry]) => entry === 'pick' && at >= tomorrow && at < tomorrow + DAY))
      summary.d1Pick.returned++;
  }
}

function group(line, from, until, summary) {
  const events = JSON.parse(line);
  if (!Array.isArray(events) || !events.length) return false;
  let previous = from;
  let stop = until;
  let legacy = false;
  for (const e of events) {
    if (!Array.isArray(e)) return false;
    const [at, name, replay, entry] = e;
    if (!Number.isSafeInteger(at) || at < previous || at >= stop) return false;
    if (name === 'solo_shown') {
      if (typeof replay !== 'boolean') return false;
      if (e.length === 3) legacy = true;
      else if (e.length !== 4 || !entries.has(entry) || (replay && entry !== 'again')) return false;
    } else if (e.length !== 2 || (name !== 'solo_card' && name !== 'solo_again')) return false;
    previous = at;
    stop = Math.min(stop, monthEnd(at));
  }

  if (legacy) summary.legacyGroups++;
  else countPicks(events, stop, summary);

  let first = null;
  let firstDayCard = false;
  let returned = false;
  let card = null;
  let clicked = null;
  let eligible = false;
  for (const [at, name, replay, entry] of events) {
    if (name === 'solo_card') {
      summary.visibleCards++;
      // Only a result observed after the first draw on that UTC date.
      // A late result on the return day must not change the cohort.
      if (first !== null && at < first + DAY) firstDayCard = true;
      card = at;
      clicked = null;
      // Use the same fully observed base for both legs. Even a click
      // at the last possible moment needs the entire second window.
      eligible = at + 2 * WINDOW < stop;
      if (eligible) summary.eligibleCards++;
    } else if (name === 'solo_again') {
      if (card === null || at - card > WINDOW) {
        summary.unpairedClicks++;
        continue;
      }
      card = null;
      clicked = at;
      if (eligible) summary.clicks++;
    } else {
      summary.entries[entry ?? 'unknown']++;
      first ??= Math.floor(at / DAY) * DAY;
      if (at >= first + DAY && at < first + 2 * DAY) returned = true;
      if (replay) {
        if (clicked === null || at - clicked > WINDOW) summary.unpairedReplayDraws++;
        else if (eligible) summary.drawsAfterClick++;
      }
      // A fresh start or a replay closes the preceding opportunity.
      card = null;
      clicked = null;
    }
  }
  if (first !== null) {
    summary.firstDraws++;
    if (first + 2 * DAY <= stop) {
      summary.d1Eligible++;
      const cohort = firstDayCard ? summary.d1ByFirstDay.cardSeen : summary.d1ByFirstDay.noCardSeen;
      cohort.eligible++;
      if (returned) {
        summary.d1Returned++;
        cohort.returned++;
      }
    }
  }
  return true;
}

export async function summarizeReturns(lines, start, end) {
  const summary = counters();
  const from = day(start);
  const until = day(end);
  if (from >= until) throw Error();
  for await (const line of lines) {
    try {
      if (group(line, from, until, summary)) summary.groups++;
      else summary.invalidGroups++;
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      summary.invalidGroups++;
    }
  }
  return { fromUTC: start, untilUTCExclusive: end, ...summary };
}

const script = process.argv[1];
if (script && existsSync(script) && import.meta.url === pathToFileURL(realpathSync(script)).href) {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  try {
    if (day(process.argv[3]) > Date.now()) throw Error();
    const report = await summarizeReturns(input, process.argv[2], process.argv[3]);
    console.log(JSON.stringify(report, null, 2));
  } catch {
    console.error(
      'Use node solo_returns.mjs YYYY-MM-DD YYYY-MM-DD with ordered groups on stdin. The exclusive end date cannot be later than today UTC.',
    );
    process.exitCode = 2;
  } finally {
    input.close();
  }
}
