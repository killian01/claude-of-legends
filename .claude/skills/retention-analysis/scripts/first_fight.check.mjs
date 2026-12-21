// Synthetic seat reports only. Run with node --test first_fight.check.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { day, summarize } from './first_fight.mjs';

const start = day('2026-12-15');
const end = day('2026-12-16');
const seat = (fields) =>
  JSON.stringify({
    v: 4,
    at: start,
    how: 'menu',
    queue: 'royale',
    variant: 'respawn',
    dropIn: true,
    heldS: 45,
    matchS: 145,
    loadS: 1,
    orders: 1,
    kinds: { move: 1 },
    firstHitS: null,
    firstHurtS: 10,
    diedS: null,
    ...fields,
  });

function timedSeat(offsetMs, matchS, heldS, loadS, fields = {}) {
  const at = start + offsetMs + Math.round(matchS * 1000);
  return seat({ at, matchS, heldS, loadS, firstHurtS: null, ...fields });
}

test('only Solo Respawn drop-ins strictly past ten match seconds in reported tenths', async () => {
  const rows = [
    timedSeat(0, 16.1, 6.1, 1),
    timedSeat(0, 16, 6.1, 1),
    timedSeat(0, 16.2, 6.1, 1, { firstOrderS: 3 }),
    seat({ matchS: undefined }),
    seat({ matchS: '145' }),
    seat({ matchS: 44.9 }),
    seat({ dropIn: false }),
    seat({ crew: 5 }),
    seat({ variant: 'one_life' }),
    seat({ queue: 'public' }),
    seat({ v: 6 }),
    seat({ at: end }),
  ];
  const { inPlayDropIns: c } = await summarize(rows, start, end, { version: 4 });
  assert.equal(c.seats, 1);
  assert.equal(c.by10s, 2);
  assert.equal(c.invalidClock, 3);
  assert.equal(c.byFirstOrder['[3,5)'].endedBefore30s, 1);
  assert.equal(c.byMatchAge['(10,170]'].seats, 1);
});

test('match age at assignment and first contact use separate clocks and inclusive upper bounds', async () => {
  const { inPlayDropIns: c } = await summarize([
    timedSeat(0, 40, 30, 1),
    timedSeat(0, 40.1, 30, 1, { firstHitS: 30 }),
    timedSeat(0, 170.1, 0.1, 0, { firstHurtS: 0 }),
    timedSeat(0, 200.1, 30, 1),
    timedSeat(0, 359.9, 29.9, 1),
    timedSeat(0, 360.2, 30.1, 1, { firstHitS: 30.1 }),
    timedSeat(0, 520, 30, null),
    timedSeat(0, 502.1, 12, 1, { firstHurtS: 12 }),
  ]);
  assert.equal(c.seats, 7);
  assert.equal(c.by10s, 1);
  const counts = (key) => {
    const b = c.byMatchAge[key];
    return [
      b.seats,
      b.contactBy30s,
      b.held30sWithoutContact,
      b.endedBefore30sWithoutContact,
      b.neither,
    ];
  };
  assert.deepEqual(counts('(10,170]'), [2, 2, 0, 0, 0]);
  assert.deepEqual(counts('(170,330]'), [2, 0, 1, 1, 2]);
  assert.deepEqual(counts('(330,490]'), [2, 0, 2, 0, 1]);
  assert.deepEqual(counts('>490'), [1, 1, 0, 0, 0]);
});

test('damage-free seats count each exact verb once and keep timing and cache coverage separate', async () => {
  const quiet = (fields) =>
    seat({ firstHurtS: null, firstOrderS: 4.1, heldS: 14.1, firstCacheS: null, ...fields });
  const { inPlayDropIns: c } = await summarize([
    quiet({ orders: 3, kinds: { move: 2, attack: 1 }, firstCacheS: 0 }),
    quiet({ kinds: { attack_move: 1 }, firstOrderS: 4.2 }),
    quiet({ orders: 0, kinds: {}, firstOrderS: null, firstCacheS: undefined }),
    quiet({ kinds: undefined, firstOrderS: undefined, firstCacheS: 15 }),
    quiet({ kinds: { move: 1, attack: 1 }, firstOrderS: 0, firstCacheS: 14.1 }),
    quiet({ kinds: { attack: 1 }, firstOrderS: 14.2 }),
    quiet({ firstHitS: 30.1, heldS: 45, firstCacheS: 22 }),
  ]);
  const b = c.byMatchAge['(10,170]'];
  assert.equal(b.seats, 7);
  assert.equal(b.neither, 6);
  assert.deepEqual(b.neitherActions, {
    kindsMeasured: 4,
    move: 1,
    attack: 2,
    withOrder: 5,
    timedOrder: 3,
    held10sAfterOrder: 2,
    cacheMeasured: 4,
    cache: 2,
  });
});

test('first order windows start at seat assignment, including missing and inconsistent times', async () => {
  const { inPlayDropIns: c } = await summarize([
    ...[0, 2.9, 3, 4.9, 5, 7.9, 8, 14.9, 15, 45].map((firstOrderS) => seat({ firstOrderS })),
    seat({ firstOrderS: null, orders: 0, kinds: {} }),
    seat({ firstOrderS: null }),
    seat({ firstOrderS: 1, orders: 0 }),
    seat({ firstOrderS: -1 }),
    seat({ firstOrderS: 45.1 }),
    seat({ firstOrderS: '3' }),
    seat({}),
  ]);
  assert.equal(c.seats, 17);
  assert.deepEqual(
    Object.fromEntries(Object.entries(c.byFirstOrder).map(([k, b]) => [k, b.seats])),
    { '[0,3)': 2, '[3,5)': 2, '[5,8)': 2, '[8,15)': 2, '>=15': 2, absent: 1, invalid: 6 },
  );
});

test('keep first draw evidence apart from legacy loads, early exits and damage outcomes', async () => {
  const slow = (fields) => seat({ firstOrderS: 9, ...fields });
  const { inPlayDropIns: c } = await summarize([
    slow({ v: 5, doorS: 60, loadS: 8, firstHitS: 30 }),
    slow({ v: 6, doorS: 0, loadS: 0, firstHitS: 30.1 }),
    slow({ v: 6, doorS: null, firstHurtS: null, heldS: 29.9 }),
    slow({ v: 5, doorS: 601 }),
    slow({ firstHurtS: null, firstHitS: 8 }),
    slow({ loadS: null, firstHurtS: null }),
  ]);
  assert.deepEqual(c.byFirstOrder['[8,15)'], {
    seats: 6,
    neither: 2,
    hitBy30s: 2,
    endedBefore30s: 1,
    drawConfirmed: 2,
    loadOnly: 3,
    unconfirmed: 1,
  });
});

test('bound Graft attempts per seat by device and time held, including second 30', async () => {
  const attempt = (fields) =>
    seat({ mobile: true, firstOrderS: 2, kinds: { graft: 1 }, ...fields });
  const mixed = { orders: 2, kinds: { move: 1, graft: 1 } };
  const { inPlayDropIns: c } = await summarize([
    attempt({ ...mixed, heldS: 29.9 }),
    attempt({ ...mixed, heldS: 30 }),
    attempt({ ...mixed, heldS: 30.1 }),
    attempt({ mobile: false, orders: 3, kinds: { graft: 3 }, firstOrderS: 30 }),
    attempt({ mobile: false, firstOrderS: 30.1 }),
    attempt({ mobile: false, heldS: 15, firstOrderS: null, orders: 0, kinds: {} }),
    attempt({ mobile: false, heldS: 20, kinds: { cast: 1 } }),
    attempt({ mobile: 'private-value', firstOrderS: undefined }),
    attempt({ matchS: 55 }),
    attempt({ crew: 3 }),
    attempt({ dropIn: false }),
  ]);
  const g = c.graftAttempts;
  assert.deepEqual(g.all, {
    measured: 8,
    missing: 0,
    invalid: 0,
    zero: 2,
    one: 5,
    twoPlus: 1,
    by30sMin: 3,
    by30sMax: 5,
    firstGraft: { measured: 0, missing: 8, invalid: 0, accepted: 0, by30s: 0 },
  });
  assert.equal(g['mobile/<30s'].one, 1);
  assert.equal(g['mobile/>=30s'].by30sMin, 1);
  assert.equal(g['mobile/>=30s'].by30sMax, 2);
  assert.equal(g['desktop/<30s'].zero, 2);
  assert.equal(g['desktop/>=30s'].twoPlus, 1);
  assert.equal(g['desktop/>=30s'].by30sMax, 1);
  assert.equal(g['unknown/>=30s'].by30sMax, 1);
  assert.doesNotMatch(JSON.stringify(g), /private-value/);
});

test('missing or inconsistent order counts never turn into zero Graft attempts', async () => {
  const kinds = [
    undefined,
    null,
    [],
    {},
    { graft: 2 },
    { graft: null },
    { move: -1, graft: 2 },
    { move: 0.5, graft: 0.5 },
    { move: 1, graft: 1 },
    { graft: '1' },
  ];
  const { inPlayDropIns: c } = await summarize(kinds.map((kinds) => seat({ kinds })));
  const g = c.graftAttempts.all;
  assert.equal(c.seats, 10);
  assert.equal(g.missing, 2);
  assert.equal(g.invalid, 8);
  assert.equal(g.measured, 0);
  assert.equal(g.zero, 0);
});

test('Graft acceptance coverage is independent of historical attempts and includes zero seconds', async () => {
  const mixed = (fields) =>
    seat({ mobile: true, firstOrderS: 2, orders: 2, kinds: { move: 1, graft: 1 }, ...fields });
  const { inPlayDropIns: c } = await summarize([
    mixed({}),
    mixed({ firstGraftS: null }),
    seat({ firstGraftS: null, firstOrderS: null, orders: 0, kinds: {} }),
    seat({ mobile: false, heldS: 12, kinds: { graft: 1 }, firstOrderS: 0, firstGraftS: 0 }),
    mixed({ firstGraftS: 30, v: 6 }),
    mixed({ firstGraftS: 30.1 }),
    mixed({ firstGraftS: 30.1, orders: 3, kinds: { move: 1, graft: 2 } }),
  ]);
  const g = c.graftAttempts;
  assert.deepEqual(g.all.firstGraft, {
    measured: 6,
    missing: 1,
    invalid: 0,
    accepted: 4,
    by30s: 2,
  });
  assert.equal(g['desktop/<30s'].firstGraft.by30s, 1);
  const mobile = g['mobile/>=30s'];
  assert.equal(mobile.firstGraft.accepted, 3);
  assert.equal(mobile.firstGraft.by30s, 1);
  // Only the single attempt accepted at 30.1 surely happened too late.
  assert.equal(mobile.by30sMin, 1);
  assert.equal(mobile.by30sMax, 4);
});

test('impossible first Graft moments leave the separate attempt counts intact', async () => {
  const fields = [
    { kinds: { cast: 1 } },
    { kinds: undefined },
    { orders: 0, kinds: {}, firstOrderS: null },
    { firstOrderS: 3, orders: 2, kinds: { move: 1, graft: 1 } },
    { firstOrderS: undefined },
    { firstOrderS: 1, orders: 1, kinds: { graft: 1 } },
    { firstGraftS: -1 },
    { firstGraftS: 45.1 },
    { firstGraftS: '2' },
  ];
  const rows = fields.map((f) =>
    seat({ firstOrderS: 2, firstGraftS: 2, kinds: { graft: 1 }, ...f }),
  );
  const { inPlayDropIns: c } = await summarize(rows);
  const g = c.graftAttempts.all;
  assert.equal(g.firstGraft.invalid, fields.length);
  assert.equal(g.firstGraft.measured, 0);
  assert.equal(g.measured, fields.length - 1);
  assert.equal(g.zero, 2);
});

test('estimate overlap after both loads, once per seat and threshold, across entry types', async () => {
  const rows = [
    // On the match clock, two seats overlap by exactly 30 s. The third
    // shares 10 s with both, and must count only once.
    timedSeat(500, 100.1, 40.1, 1, { dropIn: false }),
    timedSeat(0, 110.2, 45.1, 5, { v: 6 }),
    timedSeat(250, 80.1, 20, 10),
    // 29.9 s together at the outer tolerance.
    timedSeat(1_002_000, 110, 40, 0.1),
    timedSeat(1_000_000, 100, 40, 1),
    // Too far apart on the wall clock.
    timedSeat(2_000_000, 110, 40, 0),
    timedSeat(2_002_001, 110, 40, 0),
    // A long wait to load leaves just 9.9 s together.
    timedSeat(3_000_000, 110, 60, 40.1),
    timedSeat(3_000_000, 100, 60, 1),
  ];
  const plain = await summarize(rows, start, end);
  assert.equal('overlap' in plain, false);
  const { overlap, ...rest } = await summarize(rows, start, end, { overlap: true });
  assert.deepEqual(rest, plain);
  const { byHourUTC, rushParis, ...counts } = overlap;
  assert.equal(byHourUTC[0].seats, 9);
  assert.equal(rushParis.rest.shared10s, 3);
  assert.deepEqual(counts, {
    loaded: 9,
    invalidClock: 0,
    eligible: 9,
    within500ms: { atLeast10s: 3, atLeast30s: 2 },
    within2000ms: { atLeast10s: 5, atLeast30s: 2 },
  });
});

test('UTC hours, Paris Rush boundaries and Paris dates in winter and summer', async () => {
  const winter = start + 17 * 3_600_000;
  const summer = day('2026-07-14') + 16 * 3_600_000;
  const noOrder = { orders: 0, kinds: {}, firstOrderS: null };
  const measured = { firstPeerS: 1, firstHumanContactS: 4, firstHumanExchangeS: null };
  // Ten seconds of play after loading. The end may fall in another hour or day.
  const load = (ms, fields) =>
    seat({
      at: ms + 10_000,
      matchS: 100,
      heldS: 13,
      loadS: 3,
      firstOrderS: 5,
      ...fields,
    });
  const { overlap } = await summarize(
    [
      load(winter - 1, noOrder),
      load(winter, { ...measured, ...noOrder }),
      load(winter + 599_999, { ...measured, firstHumanExchangeS: 8 }),
      load(winter + 600_000, { ...measured, firstHumanExchangeS: 1 }),
      load(winter + 3_599_999, noOrder),
      load(winter + 3_600_000),
      load(summer, noOrder),
      load(summer + 501, noOrder),
      load(summer + 600_000),
      load(summer + 3_600_000),
      // Same UTC day, opposite sides of midnight in Paris.
      load(summer + 6 * 3_600_000 - 1),
      load(summer + 6 * 3_600_000),
    ].reverse(),
    day('2026-07-14'),
    end,
    { overlap: true },
  );
  assert.deepEqual(overlap.byHourUTC, {
    16: { seats: 4, days: 2, withOrder: 1, daysWithOrder: 1 },
    17: { seats: 5, days: 2, withOrder: 3, daysWithOrder: 2 },
    18: { seats: 1, days: 1, withOrder: 1, daysWithOrder: 1 },
    21: { seats: 1, days: 1, withOrder: 1, daysWithOrder: 1 },
    22: { seats: 1, days: 1, withOrder: 1, daysWithOrder: 1 },
  });
  assert.deepEqual(overlap.rushParis, {
    start: {
      seats: 4,
      days: 2,
      daysWith2: 2,
      shared10s: 2,
      measured: 2,
      missing: 2,
      invalid: 0,
      exchange: 1,
    },
    later: {
      seats: 3,
      days: 2,
      daysWith2: 1,
      shared10s: 2,
      measured: 0,
      missing: 2,
      invalid: 1,
      exchange: 0,
    },
    rest: {
      seats: 5,
      days: 3,
      daysWith2: 2,
      shared10s: 4,
      measured: 0,
      missing: 5,
      invalid: 0,
      exchange: 0,
    },
  });
  assert.equal(overlap.within500ms.atLeast10s, 8);
  assert.equal(overlap.within2000ms.atLeast10s, 10);
  assert.doesNotMatch(JSON.stringify(overlap), /2026|startMs|loadedMs|endMs/);
});

test('nearby starts do not chain through another seat or combine short visits', async () => {
  const { overlap } = await summarize(
    [
      timedSeat(0, 100, 50, 0),
      timedSeat(1500, 160, 30, 0),
      timedSeat(3000, 100, 50, 0),
      timedSeat(1_000_000, 100, 50, 0),
      timedSeat(1_000_000, 60, 10, 4),
      timedSeat(1_000_000, 80, 10, 4),
    ],
    start,
    end,
    { overlap: true },
  );
  assert.equal(overlap.eligible, 6);
  assert.deepEqual(overlap.within2000ms, { atLeast10s: 0, atLeast30s: 0 });
});

test('overlap uses only selected loaded Solo Respawn seats with a usable match clock', async () => {
  const rows = [
    seat({ name: 'private-value' }),
    seat({ matchS: undefined }),
    seat({ matchS: 44.9 }),
    seat({ matchS: '145' }),
    seat({ loadS: null }),
    seat({ crew: 3 }),
    seat({ variant: 'one_life' }),
    seat({ queue: 'public' }),
    seat({ at: start - 1 }),
    seat({ v: 6 }),
    seat({ dropIn: false }),
  ];
  const options = { overlap: true, version: 4 };
  const report = await summarize(rows, start, end, options);
  assert.equal(report.overlap.eligible, 2);
  assert.equal(report.overlap.within500ms.atLeast30s, 2);
  const group = 'royale/respawn/solo/drop-in';
  const selected = await summarize(rows, start, end, { ...options, group });
  const { byHourUTC, rushParis, ...counts } = selected.overlap;
  assert.deepEqual(byHourUTC, { 23: { seats: 1, days: 1, withOrder: 1, daysWithOrder: 1 } });
  assert.equal(rushParis.rest.seats, 1);
  assert.deepEqual(counts, {
    loaded: 4,
    invalidClock: 3,
    eligible: 1,
    within500ms: { atLeast10s: 0, atLeast30s: 0 },
    within2000ms: { atLeast10s: 0, atLeast30s: 0 },
  });
  assert.doesNotMatch(JSON.stringify(selected), /private-value|startMs|loadedMs|endMs/);
});

test('only instrumented Solo Respawn seats measure human exchanges', async () => {
  const trio = { firstPeerS: 0, firstHumanContactS: 5, firstHumanExchangeS: 9 };
  const { all } = await summarize([
    seat({}),
    seat({ ...trio, crew: 3 }),
    seat({ ...trio, variant: 'one_life' }),
    seat({ ...trio, firstPeerS: null, firstHumanContactS: null, firstHumanExchangeS: null }),
    seat({ ...trio, firstHumanContactS: null, firstHumanExchangeS: null }),
    seat({ ...trio, firstHumanExchangeS: null, joinedByLink: true }),
    seat({ ...trio, joinedByLink: true }),
    seat({ ...trio, firstHumanExchangeS: 33 }),
    seat({ ...trio, firstHumanExchangeS: 2 }),
    seat({ firstPeerS: 4 }),
    seat({ ...trio, firstHumanExchangeS: 46 }),
  ]);
  assert.deepEqual(all.humanOpponents, {
    measured: 5,
    missing: 1,
    invalid: 3,
    withPeer: 4,
    joinedByLink: 2,
    exchangeAfterLink: 1,
    contact: 3,
    exchange: 2,
    exchangeBy30s: 1,
  });
});

test('count each invitee once per reached stage, separately from replies by any human', async () => {
  const joined = (linkDuel, fields = {}) =>
    seat({
      joinedByLink: true,
      firstPeerS: 0,
      firstHumanContactS: 5,
      firstHumanExchangeS: 9,
      linkDuel,
      ...fields,
    });
  const { all } = await summarize(
    [
      joined('admitted'),
      joined('offered'),
      joined('paired'),
      joined('contact'),
      joined('exchange'),
      joined(undefined),
      joined(null),
      joined('private-value'),
      joined('exchange', { crew: 3 }),
      joined('exchange', { variant: 'one_life' }),
      joined('exchange', { joinedByLink: undefined }),
      joined('exchange', { joinedByLink: 'true' }),
      joined('exchange', { at: end }),
    ],
    start,
    end,
  );
  assert.deepEqual(all.linkDuel, {
    seats: 8,
    missing: 1,
    unknown: 2,
    admitted: 5,
    offered: 4,
    paired: 3,
    contact: 2,
    exchange: 1,
  });
  assert.equal(all.humanOpponents.joinedByLink, 8);
  assert.equal(all.humanOpponents.exchangeAfterLink, 8);
  assert.doesNotMatch(JSON.stringify(all), /private-value/);
});

test('keep link stages independent of the human contact clocks and exclude ordinary seats', async () => {
  const { all, groups } = await summarize([
    seat({ joinedByLink: true, linkDuel: 'exchange' }),
    seat({ joinedByLink: true, linkDuel: 'paired', firstPeerS: 0 }),
    seat({ dropIn: false }),
  ]);
  assert.equal(all.humanOpponents.joinedByLink, 0);
  assert.equal(all.humanOpponents.exchangeAfterLink, 0);
  assert.equal(all.linkDuel.seats, 2);
  assert.equal(all.linkDuel.paired, 2);
  assert.equal(all.linkDuel.exchange, 1);
  assert.equal(groups['royale/respawn/solo/non-drop-in'].linkDuel, undefined);
});

test('split the guest stages by invitation source even for drop-ins, without guessing old sources', async () => {
  const guest = { joinedByLink: true, dropIn: true };
  const { all } = await summarize([
    seat({ ...guest, linkOrigin: 'before', linkDuel: 'exchange' }),
    seat({ ...guest, linkOrigin: 'before', linkDuel: 'offered', dropIn: false }),
    seat({ ...guest, linkOrigin: 'live', linkDuel: 'paired' }),
    seat({ ...guest, linkDuel: 'paired' }),
    seat({ ...guest, linkOrigin: 'private-value', linkDuel: 'exchange' }),
    seat({ linkOrigin: 'before', linkDuel: 'contact' }),
  ]);
  const { before, live, unspecified } = all.byLinkOrigin;
  assert.equal(all.linkDuel.seats, 5);
  assert.deepEqual([before.seats, before.paired, before.exchange], [2, 1, 1]);
  assert.deepEqual([live.seats, live.paired, live.exchange], [1, 1, 0]);
  assert.deepEqual([unspecified.seats, unspecified.exchange], [2, 1]);
  assert.doesNotMatch(JSON.stringify(all), /private-value/);
});

test('count each seated rematch guest once, including drop-ins, with fresh duel stages', async () => {
  const guest = { joinedByLink: true, linkOrigin: 'rematch' };
  const reply = { firstPeerS: 0, firstHumanContactS: 5, firstHumanExchangeS: 9 };
  const out = await summarize([
    seat({ ...guest, ...reply, linkDuel: 'admitted' }),
    seat({ ...guest, linkDuel: 'offered' }),
    seat({ ...guest, linkDuel: 'paired' }),
    seat({ ...guest, linkDuel: 'contact' }),
    seat({ ...guest, ...reply, linkDuel: 'exchange', dropIn: false }),
    seat({ ...guest, name: 'private-value' }),
    seat({ ...guest, linkDuel: 'private-stage' }),
    seat({ ...guest, linkOrigin: 'before', linkDuel: 'offered' }),
    seat({ ...guest, linkOrigin: 'live', linkDuel: 'paired' }),
    seat({ ...guest, linkOrigin: 'private-source', linkDuel: 'admitted' }),
    seat({ linkOrigin: 'rematch', linkDuel: 'exchange' }),
    seat({ ...guest, crew: 3, linkDuel: 'exchange' }),
  ]);
  const { all, groups } = out;
  const { before, live, rematch, unspecified } = all.byLinkOrigin;
  assert.deepEqual(rematch, {
    seats: 7,
    missing: 1,
    unknown: 1,
    admitted: 5,
    offered: 4,
    paired: 3,
    contact: 2,
    exchange: 1,
  });
  assert.equal(groups['royale/respawn/solo/drop-in'].byLinkOrigin.rematch.seats, 6);
  assert.equal(groups['royale/respawn/solo/non-drop-in'].byLinkOrigin.rematch.exchange, 1);
  for (const [stage, total] of Object.entries(all.linkDuel)) {
    assert.equal(before[stage] + live[stage] + rematch[stage] + unspecified[stage], total);
  }
  assert.equal(all.humanOpponents.joinedByLink, 2);
  assert.equal(all.humanOpponents.exchangeAfterLink, 2);
  assert.doesNotMatch(JSON.stringify(out), /private-value|private-stage|private-source/);
});

test('first takedown uses ending kind and a full thirty seconds', async () => {
  const { all } = await summarize([
    seat({ firstTakedownS: 35, how: 'ended' }),
    seat({ firstTakedownS: 15 }),
    seat({ firstTakedownS: 15.1 }),
    seat({ firstTakedownS: null }),
    seat({}),
  ]);
  assert.deepEqual(all.firstTakedown, {
    observed: 3,
    endings: { ended: 1, menu: 2 },
    within10sOfEnd: { ended: 1 },
    held30sAfter: 1,
  });
});

test('partition measured seats without a takedown by damage and retain each ending', async () => {
  const zero = (overrides) => seat({ firstTakedownS: null, ...overrides });
  const { all, groups } = await summarize([
    zero({ firstHurtS: null, orders: 0, loadS: null, heldS: 29.9 }),
    zero({ firstHitS: 0, firstHurtS: null, heldS: 30 }),
    zero({ firstHitS: 20, diedS: 50.1, heldS: 60.1, how: 'closed' }),
    zero({ firstHitS: 1, diedS: 49.9, heldS: 60, how: 'menu' }),
    zero({ firstHitS: 1, diedS: 35, heldS: 45, how: 'ended' }),
    zero({ crew: 3 }),
    seat({ firstTakedownS: 0 }),
    seat({ firstTakedownS: 50 }),
    seat({}),
  ]);
  const { observed, unmeasured, byDamage } = all.withoutTakedown;
  assert.equal(observed + unmeasured + all.firstTakedown.observed, all.seats);
  assert.equal(observed, 6);
  assert.equal(unmeasured, 2);
  assert.equal(byDamage.neither.held30s, 0);
  assert.equal(byDamage.neither.loaded, 0);
  assert.equal(byDamage.neither.withOrder, 0);
  assert.equal(byDamage.dealtOnly.held30s, 1);
  assert.equal(byDamage.receivedOnly.seats, 1);
  assert.equal(byDamage.both.held60s, 2);
  assert.equal(byDamage.both.died, 3);
  assert.deepEqual(byDamage.both.within10sOfFall, { closed: 1, ended: 1 });
  assert.deepEqual(byDamage.both.endings, { closed: 1, menu: 1, ended: 1 });
  assert.equal(groups['royale/respawn/solo/drop-in'].withoutTakedown.observed, 5);
});

test('compare the first 60 seconds of selected seats ending before or reaching 120 seconds', async () => {
  const rows = [
    seat({ heldS: 59.9 }),
    seat({ heldS: 60, firstTakedownS: 60, diedS: 60, firstCacheS: 60, how: 'ended' }),
    seat({ heldS: 119.9, firstTakedownS: 60.1, diedS: 60.1, firstCacheS: 0, how: 'closed' }),
    seat({ heldS: 75, firstTakedownS: null, firstCacheS: null }),
    seat({ heldS: 86, firstTakedownS: 87, firstCacheS: '1', how: 'private-value' }),
    seat({ heldS: 120, firstTakedownS: 0, diedS: 0, firstCacheS: 60.1 }),
    seat({ heldS: 121, how: 'idle' }),
    seat({ heldS: 80, crew: 3 }),
    seat({ heldS: 122, dropIn: false }),
  ];
  const group = 'royale/respawn/solo/drop-in';
  const { all, groups } = await summarize(rows, start, end, { group });
  assert.equal(all.seats, 7);
  assert.deepEqual(groups[group].secondMinute, all.secondMinute);
  assert.deepEqual(all.secondMinute, {
    held60s: 6,
    held120s: {
      seats: 2,
      takedownBy60s: 1,
      deathBy60s: 1,
      cacheBy60s: 0,
      missing: { takedown: 1, cache: 1 },
    },
    endedBefore120s: {
      seats: 4,
      takedownBy60s: 1,
      deathBy60s: 1,
      cacheBy60s: 2,
      missing: { takedown: 1, cache: 1 },
      endings: { ended: 1, closed: 1, menu: 1, unknown: 1 },
    },
  });
});

test('one first outcome per eligible seat, including an exact five-second boundary', async () => {
  const { all } = await summarize([
    seat({ firstHurtS: 11.2, firstHitS: 16.2 }),
    seat({ firstHurtS: 30, firstHitS: 35.1 }),
    seat({ diedS: 11, firstHitS: 35 }),
    seat({ firstHitS: 12, diedS: 12 }),
    seat({ firstHitS: 12, heldS: 12 }),
    seat({ diedS: 12, heldS: 12 }),
    ...['menu', 'closed', 'idle', 'ended'].map((how) => seat({ how, heldS: 15 })),
  ]);
  assert.deepEqual(all.response5s, {
    eligible: 10,
    excluded: {},
    first: { dealt: 1, none: 1, died: 1, tie: 3, menu: 1, closed: 1, idle: 1, ended: 1 },
  });
  assert.deepEqual(all.endings, { menu: 7, closed: 1, idle: 1, ended: 1 });
  assert.equal(all.diedBeforeDealing, 2);
  assert.equal(all.sameTickOrRoundedTie, 1);
  assert.equal(all.castOrder, 0);
});

test('a seat without damage can still have orders, including a cast attempt', async () => {
  const { all } = await summarize([
    seat({ firstHurtS: null, kinds: { cast: 1 }, heldS: 29.9 }),
    seat({ firstHurtS: null, how: 'closed', heldS: 30, orders: 0, kinds: { cast: 2 } }),
    seat({ firstHurtS: null, how: 'closed', loadS: null, orders: 0, kinds: {} }),
    seat({ firstHurtS: null, firstHitS: 5, kinds: { cast: 1 } }),
    seat({ firstHurtS: 5, how: 'idle' }),
  ]);
  assert.equal(all.neither, 3);
  assert.equal(all.castOrder, 2);
  assert.deepEqual(all.noChampionDamage, {
    loaded: 2,
    loadedWithOrder: 1,
    castOrder: 1,
    endedBefore30s: 1,
    endings: { menu: 1, closed: 2 },
  });
});

test('split Respawn seat endings after the first fall without treating match ends as exits', async () => {
  const { all } = await summarize([
    seat({ diedS: 10.1, heldS: 15.1 }),
    seat({ diedS: 10.1, heldS: 15.2, how: 'closed' }),
    seat({ diedS: 10.1, heldS: 20.1, how: 'ended' }),
    seat({ diedS: 10.1, heldS: 20.2, how: 'idle' }),
    seat({ diedS: null }),
    seat({ diedS: 10, variant: 'one_life' }),
  ]);
  assert.deepEqual(all.respawnAfterFall, {
    within5s: { menu: 1 },
    over5Through10s: { closed: 1, ended: 1 },
    over10s: { idle: 1 },
  });
});

function fall(window, flags = {}, fields = {}) {
  const firstReturn = {
    picked: false,
    window,
    order: false,
    hit: false,
    rival: false,
    cache: false,
    ...flags,
  };
  return seat({
    diedS: 10,
    firstReturn,
    firstHitS: firstReturn.hit ? 16 : null,
    firstCacheS: firstReturn.cache ? 17 : null,
    ...fields,
  });
}

test('use the recorded return window even at indistinguishable five and ten second boundaries', async () => {
  const { all } = await summarize([
    fall('waiting', { picked: true }, { heldS: 15, how: 'closed' }),
    fall('waiting', {}, { heldS: 15, how: 'ended' }),
    fall('short', { picked: true, order: true }, { heldS: 15 }),
    fall('short', { cache: true }, { heldS: 20, how: 'closed' }),
    fall('fell', { picked: true, order: true, hit: true, rival: true }, { heldS: 20 }),
    fall('full', { order: true, hit: true, cache: true }, { heldS: 20 }),
  ]);
  const { picked, unpicked } = all.firstReturn;
  assert.equal(all.firstReturn.measured, 6);
  assert.deepEqual(picked, {
    falls: 3,
    waiting: 1,
    waitingEndings: { closed: 1 },
    shortEndings: { menu: 1 },
    returned: { seats: 2, order: 2, hit: 1, rival: 1, hitOrCache: 1, orderAndHitOrCache: 1 },
    short: { seats: 1, order: 1 },
    fell: { seats: 1, order: 1, hit: 1, rival: 1, hitOrCache: 1, orderAndHitOrCache: 1 },
  });
  assert.deepEqual(unpicked, {
    falls: 3,
    waiting: 1,
    waitingEndings: { ended: 1 },
    shortEndings: { closed: 1 },
    returned: { seats: 2, order: 1, hit: 1, cache: 2, hitOrCache: 2, orderAndHitOrCache: 1 },
    short: { seats: 1, cache: 1, hitOrCache: 1 },
    full: { seats: 1, order: 1, hit: 1, cache: 1, hitOrCache: 1, orderAndHitOrCache: 1 },
  });
});

test('keep legacy seats, missing deaths and bad return flags out of both choice groups', async () => {
  const { all } = await summarize([
    seat({}),
    seat({ diedS: 10 }),
    seat({ firstReturn: null }),
    seat({ diedS: 10, firstReturn: null }),
    fall('full', {}, { diedS: null }),
    fall('private'),
    fall('full', { picked: 1 }),
    fall('full', { order: undefined }),
    fall('fell', { rival: true }),
    fall('waiting', { order: true }),
    fall('waiting', { hit: true }),
    fall('waiting', { cache: true }),
  ]);
  assert.deepEqual(all.firstReturn, {
    seats: 12,
    falls: 9,
    missing: 2,
    noFall: 1,
    invalid: 9,
    measured: 0,
  });
  assert.doesNotMatch(JSON.stringify(all), /private/);
});

test('first returns include both Solo entry types and respect report filters', async () => {
  const rows = [
    fall('full', {}, { dropIn: false }),
    fall('waiting', { picked: true }, { heldS: 12, v: 6 }),
    fall('full', {}, { crew: 3 }),
    fall('full', {}, { variant: 'one_life' }),
    fall('full', {}, { queue: 'public' }),
    fall('full', {}, { at: end }),
  ];
  const { all, groups } = await summarize(rows, start, end);
  assert.equal(all.firstReturn.seats, 2);
  assert.deepEqual(all.firstReturn.picked.returned, { seats: 0 });
  assert.deepEqual(all.firstReturn.unpicked.full, { seats: 1 });
  assert.equal(groups['royale/respawn/solo/drop-in'].firstReturn.seats, 1);
  assert.equal(groups['royale/respawn/trios/drop-in'].firstReturn, undefined);
  const filtered = await summarize(rows, start, end, { version: 4 });
  assert.equal(filtered.all.firstReturn.seats, 1);
  assert.equal(filtered.all.firstReturn.picked, undefined);
});

test('whole-seat attempts can never establish initiative after the return', async () => {
  const action = (kind) => fall('full', { order: true }, { kinds: { [kind]: 1 } });
  const { all } = await summarize([
    ...['move', 'attack_move', 'attack', 'cast', 'sigil', 'graft', 'stop'].map(action),
    fall('full', { order: true }, { orders: 0, kinds: {} }),
    fall('full', { hit: true }, { kinds: { cast: 1 } }),
  ]);
  assert.equal(all.firstReturn.invalid, 3);
  assert.deepEqual(all.firstReturn.unpicked.returned, {
    seats: 6,
    order: 5,
    hit: 1,
    hitOrCache: 1,
  });
});

test('exclude uncertain ordering once, retaining the whole-seat contact counts', async () => {
  const cases = {
    neverHurt: { firstHurtS: null, diedS: 7 },
    hurtAfter30s: { firstHurtS: 30.1 },
    loadUnconfirmed: { loadS: null },
    hurtBeforeLoad: { loadS: 12 },
    hurtLoadTie: { loadS: 10 },
    dealtFirst: { firstHitS: 8 },
    hitHurtTie: { firstHitS: 10 },
    diedEarlier: { diedS: 8, firstHitS: 20 },
    deathHurtTie: { diedS: 10, heldS: 10 },
    endHurtTie: { heldS: 10 },
  };
  const { all } = await summarize(Object.values(cases).map(seat));
  assert.equal(all.response5s.eligible, 0);
  assert.deepEqual(
    all.response5s.excluded,
    Object.fromEntries(Object.keys(cases).map((k) => [k, 1])),
  );
  assert.equal(all.neither, 1);
  assert.equal(all.onlyReceived, 6);
  assert.equal(all.both, 3);
  assert.deepEqual(all.bothOrder, { dealtFirst: 1, tie: 1, hurtFirst: 1 });
});

test('group by entry even outside royale and keep additive report versions', async () => {
  const rows = [
    seat({ v: 2, queue: 'public', dropIn: false }),
    seat({ v: 4, queue: 'public' }),
    seat({ v: 5, queue: 'thornfray', doorS: 90 }),
    seat({ v: 6, dropIn: false, crew: 3, soft: false, graphics: 'auto' }),
    seat({ v: 4, dropIn: false, crew: 3 }),
  ];
  const { all, groups } = await summarize(rows);
  assert.deepEqual(all.versions, { 2: 1, 4: 2, 5: 1, 6: 1 });
  assert.equal(groups['public/non-drop-in'].seats, 1);
  assert.equal(groups['public/drop-in'].seats, 1);
  assert.equal(groups['thornfray/drop-in'].seats, 1);
  const group = 'royale/respawn/trios/non-drop-in';
  assert.equal(groups[group].seats, 2);
  const selected = await summarize(rows, start, end, { group, version: 6 });
  assert.equal(selected.filtered, 4);
  assert.deepEqual(selected.all.versions, { 6: 1 });
});

test('UTC bounds, missing moments and unknown categories never print row text', async () => {
  assert.throws(() => day('2026-02-29'));
  await assert.rejects(summarize([], end, start));
  const out = await summarize(
    [
      '',
      '{',
      seat({ firstHitS: undefined }),
      seat({ firstHurtS: 46 }),
      seat({ loadS: -1 }),
      seat({ v: 1 }),
      seat({ queue: 'private-value' }),
      seat({ at: start - 1 }),
      seat({ at: end }),
      seat({ how: 'private-value', variant: 'private-value', heldS: 11, kinds: { cast: '1' } }),
    ],
    start,
    end,
  );
  assert.equal(out.malformed, 4);
  assert.equal(out.outside, 2);
  assert.equal(out.unsupported, 2);
  assert.equal(out.all.seats, 1);
  assert.equal(out.all.missingCastData, 1);
  assert.equal(out.all.response5s.first.unknown, 1);
  assert.doesNotMatch(JSON.stringify(out), /private-value/);
});
