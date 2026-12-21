// A seat, its first life and its first contact with any other champion.
// Stream the log so neither a raw row nor a player identifier goes to stdout.
import { createReadStream, existsSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const queues = new Set(['royale', 'public', 'lobby', 'forge', 'thornfray']);
const endings = new Set(['menu', 'closed', 'idle', 'ended']);
const moment = (v, held) => v === null || (Number.isFinite(v) && v >= 0 && v <= held);
const validTime = (t) => Number.isSafeInteger(t) && t >= 0;

export function day(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Error('Use YYYY-MM-DD.');
  const t = Date.parse(`${s}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== s)
    throw Error('Invalid UTC date.');
  return t;
}

function cohort(r) {
  // A reconnect may have dropIn=false even in a match already under way.
  const entry = r.dropIn === true ? 'drop-in' : r.dropIn === false ? 'non-drop-in' : 'unknown';
  if (r.queue !== 'royale') return [r.queue, entry].join('/');
  const variant = ['one_life', 'respawn'].includes(r.variant) ? r.variant : 'unknown';
  const crew =
    r.crew === undefined || r.crew === 1
      ? 'solo'
      : r.crew === 3
        ? 'trios'
        : r.crew === 5
          ? 'fives'
          : 'unknown';
  return [r.queue, variant, crew, entry].join('/');
}

function count(histogram, key) {
  histogram[key] = (histogram[key] ?? 0) + 1;
}

function orderWindow({ firstOrderS: t, heldS, orders }) {
  if (!moment(t, heldS) || (t === null) !== (orders === 0)) return 'invalid';
  if (t === null) return 'absent';
  if (t < 3) return '[0,3)';
  if (t < 5) return '[3,5)';
  if (t < 8) return '[5,8)';
  if (t < 15) return '[8,15)';
  return '>=15';
}

// A missing verb means zero only when the counts cover the whole seat.
function orderKinds({ kinds, orders }) {
  if (kinds == null) return 'missing';
  if (typeof kinds !== 'object' || Array.isArray(kinds)) return 'invalid';
  let total = 0;
  for (const n of Object.values(kinds)) {
    if (!Number.isSafeInteger(n) || n < 0) return 'invalid';
    total += n;
  }
  return total === orders ? kinds : 'invalid';
}

function firstGraft({ firstGraftS: t, firstOrderS, heldS, orders }, attempts, order) {
  if (t === undefined) return 'missing';
  if (t === null) return null;
  if (!moment(t, heldS) || typeof attempts !== 'number' || attempts === 0) return 'invalid';
  // The server applies the pick in the command's tick.
  if (order === 'invalid' || t < firstOrderS || (orders === 1 && t !== firstOrderS))
    return 'invalid';
  return t;
}

function countGraftAttempts(groups, r, order, kinds) {
  const device = r.mobile === true ? 'mobile' : r.mobile === false ? 'desktop' : 'unknown';
  const attempts = typeof kinds === 'string' ? kinds : (kinds.graft ?? 0);
  const first = firstGraft(r, attempts, order);
  const accepted = typeof first === 'number';
  for (const key of ['all', `${device}/${r.heldS < 30 ? '<30s' : '>=30s'}`]) {
    groups[key] ??= {
      measured: 0,
      missing: 0,
      invalid: 0,
      zero: 0,
      one: 0,
      twoPlus: 0,
      by30sMin: 0,
      by30sMax: 0,
      firstGraft: { measured: 0, missing: 0, invalid: 0, accepted: 0, by30s: 0 },
    };
    const b = groups[key];
    if (typeof first === 'string') b.firstGraft[first]++;
    else {
      b.firstGraft.measured++;
      if (accepted) {
        b.firstGraft.accepted++;
        if (first <= 30) b.firstGraft.by30s++;
      }
    }
    if (typeof attempts === 'string') {
      b[attempts]++;
      continue;
    }
    b.measured++;
    b[attempts === 0 ? 'zero' : attempts === 1 ? 'one' : 'twoPlus']++;
    if (!attempts) continue;
    // An accepted pick dates an attempt. Earlier attempts may have failed.
    if (accepted && attempts === 1 && first > 30) continue;
    const early = order !== 'invalid' && r.firstOrderS <= 30;
    if (r.heldS <= 30 || (accepted && first <= 30) || (early && attempts === r.orders))
      b.by30sMin++;
    if (early || order === 'invalid') b.by30sMax++;
  }
}

// Equal thirds of the normal admission window in reported tenths.
function countMatchAge(groups, age, r, order, kinds) {
  const key =
    age <= 1700 ? '(10,170]' : age <= 3300 ? '(170,330]' : age <= 4900 ? '(330,490]' : '>490';
  groups[key] ??= {
    seats: 0,
    contactBy30s: 0,
    held30sWithoutContact: 0,
    endedBefore30sWithoutContact: 0,
    neither: 0,
  };
  const b = groups[key];
  b.seats++;
  const first = Math.min(r.firstHitS ?? Infinity, r.firstHurtS ?? Infinity);
  if (first <= 30) b.contactBy30s++;
  else if (r.heldS >= 30) b.held30sWithoutContact++;
  else b.endedBefore30sWithoutContact++;

  // Damage after second 30 still removes a seat from this subset.
  if (first !== Infinity) return;
  b.neither++;
  b.neitherActions ??= {
    kindsMeasured: 0,
    move: 0,
    attack: 0,
    withOrder: 0,
    timedOrder: 0,
    held10sAfterOrder: 0,
    cacheMeasured: 0,
    cache: 0,
  };
  const a = b.neitherActions;
  if (typeof kinds !== 'string') {
    a.kindsMeasured++;
    if (kinds.move > 0) a.move++;
    if (kinds.attack > 0) a.attack++;
  }
  if (r.orders > 0) a.withOrder++;
  if (order !== 'absent' && order !== 'invalid') {
    a.timedOrder++;
    if (Math.round(r.heldS * 10) - Math.round(r.firstOrderS * 10) >= 100) a.held10sAfterOrder++;
  }
  if (moment(r.firstCacheS, r.heldS)) {
    a.cacheMeasured++;
    if (r.firstCacheS !== null) a.cache++;
  }
}

function countDropIn(c, r) {
  // Both server clocks are rounded to tenths. Exclude the drop boundary.
  const end = Number.isFinite(r.matchS) ? Math.round(r.matchS * 10) : NaN;
  if (!Number.isSafeInteger(end) || r.matchS < r.heldS) {
    c.invalidClock++;
    return;
  }
  const age = end - Math.round(r.heldS * 10);
  if (age <= 100) {
    c.by10s++;
    return;
  }
  c.seats++;
  const key = orderWindow(r);
  const kinds = orderKinds(r);
  countMatchAge(c.byMatchAge, age, r, key, kinds);
  countGraftAttempts(c.graftAttempts, r, key, kinds);
  c.byFirstOrder[key] ??= {
    seats: 0,
    neither: 0,
    hitBy30s: 0,
    endedBefore30s: 0,
    drawConfirmed: 0,
    loadOnly: 0,
    unconfirmed: 0,
  };
  const b = c.byFirstOrder[key];
  b.seats++;
  if (r.firstHitS === null && r.firstHurtS === null) b.neither++;
  if (r.firstHitS !== null && r.firstHitS <= 30) b.hitBy30s++;
  if (r.heldS < 30) b.endedBefore30s++;
  // The client's wait can start before the seat. The wire caps it at 10 min.
  if (r.loadS === null) b.unconfirmed++;
  else if (Number.isFinite(r.doorS) && r.doorS >= 0 && r.doorS <= 600) b.drawConfirmed++;
  else b.loadOnly++;
}

function humanCoverage({
  firstPeerS: peer,
  firstHumanContactS: contact,
  firstHumanExchangeS: reply,
  heldS,
}) {
  const times = [peer, contact, reply];
  if (times.every((t) => t === undefined)) return 'missing';
  if (!times.every((t) => moment(t, heldS))) return 'invalid';
  if (contact !== null && (peer === null || contact < peer)) return 'invalid';
  if (reply !== null && (contact === null || reply < contact)) return 'invalid';
  return 'measured';
}

// Only the invitee reports the furthest stage reached on this connection.
// Count each stage once. A later public encounter has no invitation.
const linkStages = ['admitted', 'offered', 'paired', 'contact', 'exchange'];
const linkOrigins = ['before', 'live', 'rematch'];
function countLinkDuel(c, stage, field = 'linkDuel') {
  c[field] ??= {
    seats: 0,
    missing: 0,
    unknown: 0,
    admitted: 0,
    offered: 0,
    paired: 0,
    contact: 0,
    exchange: 0,
  };
  const b = c[field];
  b.seats++;
  const furthest = linkStages.indexOf(stage);
  if (furthest < 0) b[stage === undefined ? 'missing' : 'unknown']++;
  for (let i = 0; i <= furthest; i++) b[linkStages[i]]++;
}

// Only the server knows the respawn tick. Rounded seat clocks cannot tell
// a seat that left during the wait from one that just returned.
function returnCoverage({ firstReturn: r, diedS, orders, kinds }) {
  if (r === undefined) return 'missing';
  if (r === null) return diedS === null ? 'noFall' : 'invalid';
  if (diedS === null || !['waiting', 'short', 'fell', 'full'].includes(r.window)) return 'invalid';
  const signals = [r.order, r.hit, r.rival, r.cache];
  if (![r.picked, ...signals].every((v) => typeof v === 'boolean')) return 'invalid';
  if ((r.rival && !r.hit) || (r.window === 'waiting' && signals.some(Boolean))) return 'invalid';
  // Whole-seat attempts can contradict the flag, never establish it.
  if (r.order) {
    const verbs = ['move', 'attack_move', 'attack', 'cast', 'sigil'];
    if (!orders || (kinds && !verbs.some((key) => kinds[key] > 0))) return 'invalid';
  }
  return 'measured';
}

function countReturn(c, seat, coverage, ending) {
  c.firstReturn ??= { seats: 0, falls: 0, missing: 0, invalid: 0, noFall: 0, measured: 0 };
  const b = c.firstReturn;
  b.seats++;
  if (seat.diedS !== null) b.falls++;
  b[coverage]++;
  if (coverage !== 'measured') return;

  const r = seat.firstReturn;
  const choice = r.picked ? 'picked' : 'unpicked';
  b[choice] ??= { falls: 0, waiting: 0, returned: { seats: 0 } };
  const group = b[choice];
  group.falls++;
  if (r.window === 'waiting') {
    group.waiting++;
    group.waitingEndings ??= {};
    count(group.waitingEndings, ending);
    return;
  }
  if (r.window === 'short') {
    group.shortEndings ??= {};
    count(group.shortEndings, ending);
  }
  // Keep the all-return denominator alongside each observed window.
  group[r.window] ??= { seats: 0 };
  for (const w of [group.returned, group[r.window]]) {
    w.seats++;
    for (const key of ['order', 'hit', 'rival', 'cache']) if (r[key]) count(w, key);
    if (r.hit || r.cache) {
      count(w, 'hitOrCache');
      if (r.order) count(w, 'orderAndHitOrCache');
    }
  }
}

// Each seat belongs to one Rush window by estimated load, even if its
// overlap or human exchange crosses the boundary. Keep only counts.
function loadProfile() {
  const paris = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  });
  const bucket = () => ({
    seats: 0,
    days: 0,
    daysWith2: 0,
    shared10s: 0,
    measured: 0,
    missing: 0,
    invalid: 0,
    exchange: 0,
  });
  const rushParis = { start: bucket(), later: bucket(), rest: bucket() };
  const byHourUTC = {};
  const seen = new Set();
  const ordered = new Set();
  const days = { start: {}, later: {}, rest: {} };
  function add(ms, r, coverage) {
    const h = new Date(ms).getUTCHours();
    if (!Number.isFinite(h)) return null;
    const hour = Math.floor(ms / 3_600_000);
    byHourUTC[h] ??= { seats: 0, days: 0, withOrder: 0, daysWithOrder: 0 };
    const b = byHourUTC[h];
    b.seats++;
    if (!seen.has(hour)) b.days++;
    seen.add(hour);
    if (r.orders > 0) {
      b.withOrder++;
      if (!ordered.has(hour)) b.daysWithOrder++;
      ordered.add(hour);
    }
    const local = Object.fromEntries(
      paris.formatToParts(ms).map(({ type, value }) => [type, value]),
    );
    const day = `${local.year}-${local.month}-${local.day}`;
    const key = local.hour !== '18' ? 'rest' : Number(local.minute) < 10 ? 'start' : 'later';
    const slot = rushParis[key];
    slot.seats++;
    count(days[key], day);
    if (days[key][day] === 1) slot.days++;
    if (days[key][day] === 2) slot.daysWith2++;
    slot[coverage]++;
    if (coverage === 'measured' && r.firstHumanExchangeS !== null) slot.exchange++;
    return slot;
  }
  return { add, byHourUTC, rushParis };
}

// Compare seats directly, without merging chains of nearby match starts.
// Times are integer milliseconds. Only startMs is on the wall clock.
function sharedTime(seats, toleranceMs, onShared10s) {
  const counts = { atLeast10s: 0, atLeast30s: 0 };
  let first = 0;
  for (const seat of seats) {
    if (seat.endMs - seat.loadedMs < 10_000) continue;
    while (seat.startMs - seats[first].startMs > toleranceMs) first++;
    // Count each seat once per threshold. Several short visits cannot
    // together make a single sustained window with another seat.
    let longest = 0;
    for (let j = first; j < seats.length; j++) {
      const peer = seats[j];
      if (peer.startMs - seat.startMs > toleranceMs) break;
      if (peer === seat) continue;
      const from = Math.max(seat.loadedMs, peer.loadedMs);
      const until = Math.min(seat.endMs, peer.endMs);
      longest = Math.max(longest, until - from);
      if (longest >= 30_000) break;
    }
    if (longest >= 10_000) {
      counts.atLeast10s++;
      onShared10s?.(seat);
    }
    if (longest >= 30_000) counts.atLeast30s++;
  }
  return counts;
}

// Keep the first failed condition so the exclusions plus eligible equal seats.
function exclusion({ firstHurtS: hurt, firstHitS: hit, diedS: fall, loadS, heldS }) {
  if (hurt === null) return 'neverHurt';
  if (hurt > 30) return 'hurtAfter30s';
  if (loadS === null) return 'loadUnconfirmed';
  if (hurt < loadS) return 'hurtBeforeLoad';
  if (hurt === loadS) return 'hurtLoadTie';
  if (hit !== null && hit < hurt) return 'dealtFirst';
  if (hit === hurt) return 'hitHurtTie';
  if (fall !== null && fall < hurt) return 'diedEarlier';
  if (fall === hurt) return 'deathHurtTie';
  if (heldS === hurt) return 'endHurtTie';
  return null;
}

// The seat clock is rounded to tenths. Compare in those units at the 5 s
// boundary. A tied earliest event has no reliable ordering in seat reports.
function firstAfterHurt({ firstHurtS: hurt, firstHitS: hit, diedS: fall, heldS }, ending) {
  const first = Math.min(hit ?? Infinity, fall ?? Infinity, heldS);
  if (first * 10 > hurt * 10 + 50) return 'none';
  if ([hit, fall, heldS].filter((t) => t === first).length > 1) return 'tie';
  if (first === hit) return 'dealt';
  if (first === fall) return 'died';
  return ending;
}

// A recorded null is different from old reports without this measurement.
// The two blows may be automatic, or involve entirely different champions.
function countWithoutTakedown(totals, r, ending) {
  if (r.firstTakedownS !== null) {
    if (!moment(r.firstTakedownS, r.heldS)) totals.unmeasured++;
    return;
  }
  totals.observed++;
  const hit = r.firstHitS !== null;
  const hurt = r.firstHurtS !== null;
  const kind = hit ? (hurt ? 'both' : 'dealtOnly') : hurt ? 'receivedOnly' : 'neither';
  totals.byDamage[kind] ??= {
    seats: 0,
    loaded: 0,
    withOrder: 0,
    held30s: 0,
    held60s: 0,
    died: 0,
    within10sOfFall: {},
    endings: {},
  };
  const group = totals.byDamage[kind];
  group.seats++;
  if (r.loadS !== null) group.loaded++;
  if (r.orders > 0) group.withOrder++;
  if (r.heldS >= 30) group.held30s++;
  if (r.heldS >= 60) group.held60s++;
  if (r.diedS !== null) {
    group.died++;
    if (Math.round(r.heldS * 10) - Math.round(r.diedS * 10) <= 100)
      count(group.within10sOfFall, ending);
  }
  count(group.endings, ending);
}

function minuteGroup() {
  return { seats: 0, takedownBy60s: 0, deathBy60s: 0, cacheBy60s: 0, missing: {} };
}

// Compare the same first minute on both sides, including the boundary.
function secondMinute(c, r, ending) {
  if (r.heldS < 60) return;
  c.held60s++;
  const b = r.heldS >= 120 ? c.held120s : c.endedBefore120s;
  b.seats++;
  if (r.heldS < 120) count(b.endings, ending);
  if (r.diedS !== null && r.diedS <= 60) b.deathBy60s++;
  if (!moment(r.firstTakedownS, r.heldS)) count(b.missing, 'takedown');
  else if (r.firstTakedownS !== null && r.firstTakedownS <= 60) b.takedownBy60s++;
  if (!moment(r.firstCacheS, r.heldS)) count(b.missing, 'cache');
  else if (r.firstCacheS !== null && r.firstCacheS <= 60) b.cacheBy60s++;
}

function counters() {
  return {
    seats: 0,
    humanOpponents: {
      measured: 0,
      missing: 0,
      invalid: 0,
      withPeer: 0,
      joinedByLink: 0,
      exchangeAfterLink: 0,
      contact: 0,
      exchange: 0,
      exchangeBy30s: 0,
    },
    firstTakedown: { observed: 0, endings: {}, within10sOfEnd: {}, held30sAfter: 0 },
    withoutTakedown: { observed: 0, unmeasured: 0, byDamage: {} },
    secondMinute: {
      held60s: 0,
      held120s: minuteGroup(),
      endedBefore120s: { ...minuteGroup(), endings: {} },
    },
    versions: {},
    endings: {},
    loaded: 0,
    loadedWithOrder: 0,
    castOrder: 0,
    missingCastData: 0,
    neither: 0,
    noChampionDamage: {
      loaded: 0,
      loadedWithOrder: 0,
      castOrder: 0,
      endedBefore30s: 0,
      endings: {},
    },
    onlyReceived: 0,
    onlyDealt: 0,
    both: 0,
    bothOrder: {},
    hitBy30s: 0,
    firstDeath: 0,
    respawnAfterFall: { within5s: {}, over5Through10s: {}, over10s: {} },
    diedBeforeDealing: 0,
    sameTickOrRoundedTie: 0,
    endedBefore30s: 0,
    held30s: 0,
    hitAmongHeld30s: 0,
    missingPing: 0,
    missingFps: 0,
    response5s: { eligible: 0, excluded: {}, first: {} },
  };
}

export async function summarize(lines, from = -Infinity, until = Infinity, filters = {}) {
  if (until <= from) throw Error('The end date must follow the start.');
  const intervals = filters.overlap ? [] : null;
  const profile = intervals ? loadProfile() : null;
  let invalidClock = 0;
  const out = {
    malformed: 0,
    outside: 0,
    unsupported: 0,
    filtered: 0,
    all: counters(),
    groups: {},
    inPlayDropIns: {
      seats: 0,
      by10s: 0,
      invalidClock: 0,
      byFirstOrder: {},
      byMatchAge: {},
      graftAttempts: {},
    },
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      out.malformed++;
      continue;
    }
    if (!validTime(r?.at)) {
      out.malformed++;
      continue;
    }
    if (r.at < from || r.at >= until) {
      out.outside++;
      continue;
    }
    if (!Number.isSafeInteger(r.v) || r.v < 2 || !queues.has(r.queue)) {
      out.unsupported++;
      continue;
    }
    const { firstHitS: hit, firstHurtS: hurt, diedS: fall } = r;
    if (
      !Number.isFinite(r.heldS) ||
      r.heldS < 0 ||
      ![hit, hurt, fall, r.loadS].every((v) => moment(v, r.heldS)) ||
      !Number.isSafeInteger(r.orders) ||
      r.orders < 0
    ) {
      out.malformed++;
      continue;
    }
    const name = cohort(r);
    if (
      (filters.group !== undefined && name !== filters.group) ||
      (filters.version !== undefined && r.v !== filters.version)
    ) {
      out.filtered++;
      continue;
    }
    out.groups[name] ??= counters();
    const solo = name.startsWith('royale/respawn/solo/');
    const coverage = solo ? humanCoverage(r) : null;
    const returns = solo ? returnCoverage(r) : null;
    if (solo && r.dropIn === true) countDropIn(out.inPlayDropIns, r);
    if (intervals && solo && r.loadS !== null) {
      const endMs = Number.isFinite(r.matchS) ? Math.round(r.matchS * 1000) : NaN;
      if (!Number.isSafeInteger(endMs) || r.matchS < r.heldS) {
        invalidClock++;
      } else {
        const startMs = r.at - endMs;
        const loadedMs = endMs - Math.round(r.heldS * 1000) + Math.round(r.loadS * 1000);
        const slot = profile.add(startMs + loadedMs, r, coverage);
        if (slot) intervals.push({ startMs, loadedMs, endMs, slot });
        else invalidClock++;
      }
    }
    const ending = endings.has(r.how) ? r.how : 'unknown';
    const excluded = exclusion(r);
    const first = excluded ? null : firstAfterHurt(r, ending);
    for (const c of [out.all, out.groups[name]]) {
      c.seats++;
      secondMinute(c.secondMinute, r, ending);
      countWithoutTakedown(c.withoutTakedown, r, ending);
      if (solo) {
        countReturn(c, r, returns, ending);
        if (r.joinedByLink === true) {
          countLinkDuel(c, r.linkDuel);
          c.byLinkOrigin ??= {};
          const origin = linkOrigins.includes(r.linkOrigin) ? r.linkOrigin : 'unspecified';
          countLinkDuel(c.byLinkOrigin, r.linkDuel, origin);
        }
        const human = c.humanOpponents;
        const { firstPeerS: peer, firstHumanContactS: contact, firstHumanExchangeS: reply } = r;
        human[coverage]++;
        if (coverage === 'measured') {
          if (r.joinedByLink === true) human.joinedByLink++;
          if (peer !== null) human.withPeer++;
          if (contact !== null) human.contact++;
          if (reply !== null) {
            human.exchange++;
            if (r.joinedByLink === true) human.exchangeAfterLink++;
            if (reply <= 30) human.exchangeBy30s++;
          }
        }
      }
      if (r.firstTakedownS !== null && moment(r.firstTakedownS, r.heldS)) {
        const gap = Math.round(r.heldS * 10) - Math.round(r.firstTakedownS * 10);
        c.firstTakedown.observed++;
        count(c.firstTakedown.endings, ending);
        if (gap <= 100) count(c.firstTakedown.within10sOfEnd, ending);
        if (gap >= 300) c.firstTakedown.held30sAfter++;
      }
      count(c.versions, r.v);
      count(c.endings, ending);
      if (r.loadS !== null) {
        c.loaded++;
        if (r.orders > 0) c.loadedWithOrder++;
      }
      const casts = r.kinds?.cast;
      const missingCasts =
        !r.kinds ||
        typeof r.kinds !== 'object' ||
        Array.isArray(r.kinds) ||
        (casts !== undefined && (!Number.isInteger(casts) || casts < 0 || casts > r.orders));
      if (missingCasts) c.missingCastData++;
      else if (casts > 0) c.castOrder++;
      if (hit === null && hurt === null) {
        c.neither++;
        const n = c.noChampionDamage;
        count(n.endings, ending);
        if (r.loadS !== null) n.loaded++;
        if (r.loadS !== null && r.orders > 0) n.loadedWithOrder++;
        if (!missingCasts && casts > 0) n.castOrder++;
        if (r.heldS < 30) n.endedBefore30s++;
      } else if (hit === null) c.onlyReceived++;
      else if (hurt === null) c.onlyDealt++;
      else {
        c.both++;
        count(c.bothOrder, hit === hurt ? 'tie' : hit < hurt ? 'dealtFirst' : 'hurtFirst');
      }
      if (hit !== null && hit <= 30) c.hitBy30s++;
      if (fall !== null) {
        c.firstDeath++;
        if (r.queue === 'royale' && r.variant === 'respawn') {
          // The seat clock is rounded to tenths. Retain the ending kind
          // so a completed match cannot be counted as an early departure.
          const gap = Math.round(r.heldS * 10) - Math.round(fall * 10);
          const window = gap <= 50 ? 'within5s' : gap <= 100 ? 'over5Through10s' : 'over10s';
          count(c.respawnAfterFall[window], ending);
        }
        if (hit === null || fall < hit) c.diedBeforeDealing++;
        if (hit === fall) c.sameTickOrRoundedTie++;
      }
      if (r.heldS < 30) c.endedBefore30s++;
      else {
        c.held30s++;
        if (hit !== null && hit <= 30) c.hitAmongHeld30s++;
      }
      if (!Number.isFinite(r.pingMs)) c.missingPing++;
      if (!Number.isFinite(r.fps)) c.missingFps++;
      if (excluded) count(c.response5s.excluded, excluded);
      else {
        c.response5s.eligible++;
        count(c.response5s.first, first);
      }
    }
  }
  if (intervals) {
    intervals.sort((a, b) => a.startMs - b.startMs);
    out.overlap = {
      loaded: intervals.length + invalidClock,
      invalidClock,
      eligible: intervals.length,
      within500ms: sharedTime(intervals, 500, ({ slot }) => slot.shared10s++),
      within2000ms: sharedTime(intervals, 2000),
      byHourUTC: profile.byHourUTC,
      rushParis: profile.rushParis,
    };
  }
  return out;
}

const usage =
  'Usage: node first_fight.mjs seats.jsonl [from-day] [until-day] [--group NAME] [--version N] [--overlap]';

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      group: { type: 'string' },
      version: { type: 'string' },
      overlap: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(usage);
  const [file, start, end, ...rest] = positionals;
  if (!file || rest.length || values.group === '') throw Error(usage);
  const from = start === undefined ? -Infinity : day(start);
  const until = end === undefined ? Infinity : day(end);
  if (until <= from) throw Error('The end date must follow the start.');
  const version = values.version === undefined ? undefined : Number(values.version);
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 2))
    throw Error('Use an integer report version of 2 or later.');
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  const { groups, ...report } = await summarize(lines, from, until, {
    group: values.group,
    version,
    overlap: values.overlap,
  });
  // The detailed counts live under all. Use --group for any one breakdown.
  const overview = {};
  for (const [name, { seats, response5s }] of Object.entries(groups)) {
    overview[name] = { seats, eligible: response5s.eligible, first: response5s.first };
  }
  console.log(
    JSON.stringify(
      {
        fromUTC: start ?? null,
        untilUTCExclusive: end ?? null,
        ...report,
        groups: overview,
      },
      null,
      2,
    ),
  );
}

// Node resolves a linked skill directory in import.meta.url but keeps the
// caller's spelling in argv. Importing the helpers must never start the CLI.
const script = process.argv[1];
if (script && existsSync(script) && import.meta.url === pathToFileURL(realpathSync(script)).href) {
  main().catch((e) => {
    const badArgs = e.code?.startsWith('ERR_PARSE_ARGS') || e.message === usage;
    console.error(badArgs ? usage : e.code ? `Cannot read seat file (${e.code}).` : e.message);
    process.exitCode = badArgs ? 2 : 1;
  });
}
