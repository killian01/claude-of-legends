import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeReturns } from './solo_returns.mjs';

const midnight = Date.parse('2026-12-10T00:00:00Z');
const end = Date.parse('2026-12-15T00:00:00Z');
const card = (t) => [t, 'solo_card'];
const again = (t) => [t, 'solo_again'];
const shown = (t, replay = false) => [t, 'solo_shown', replay];
const entry = (t, via = 'pick', replay = false) => [...shown(t, replay), via];
const halfHour = 30 * 60_000;

async function report(groups) {
  const input = groups.map((r) => (typeof r === 'string' ? r : JSON.stringify(r)));
  const summary = await summarizeReturns(input, '2026-11-28', '2026-12-15');
  assert.ok(!JSON.stringify(summary).includes('private'));
  return summary;
}

test('count a single click and draw across UTC midnight at both inclusive limits', async () => {
  const r = await report([
    [
      shown(midnight - 500000),
      card(midnight - 121000),
      again(midnight - 1000),
      again(midnight),
      shown(midnight + 119000, true),
      shown(midnight + 120000, true),
    ],
    [card(midnight), again(midnight + 120001), shown(midnight + 122000, true)],
    [card(midnight), again(midnight + 1), shown(midnight + 120002, true)],
    [card(midnight), again(midnight + 2), shown(midnight + 4), shown(midnight + 5, true)],
  ]);
  assert.equal(r.eligibleCards, 4);
  assert.equal(r.clicks, 3);
  assert.equal(r.drawsAfterClick, 1);
  assert.equal(r.unpairedClicks, 2);
  assert.equal(r.unpairedReplayDraws, 4);
  assert.equal(r.d1Eligible, 4);
  assert.equal(r.d1Returned, 1);
});

test('exclude incomplete card windows and next days, including monthly salt changes', async () => {
  const turn = Date.parse('2026-12-01T00:00:00Z');
  const r = await report([
    [shown(end - 500000), card(end - 240000), again(end - 120000), shown(end - 1, true)],
    [shown(turn - 500000), card(turn - 1)],
    [shown(turn - 86400001), shown(turn - 20)],
    [shown(end - 86400001), shown(end - 1)],
    [card(end - 240001), again(end - 120001), shown(end - 1, true)],
  ]);
  assert.equal(r.visibleCards, 3);
  assert.equal(r.eligibleCards, 1);
  assert.equal(r.clicks, 1);
  assert.equal(r.drawsAfterClick, 1);
  assert.equal(r.firstDraws, 5);
  assert.equal(r.d1Eligible, 2);
  assert.equal(r.d1Returned, 2);
  assert.deepEqual(r.d1ByFirstDay.noCardSeen, { eligible: 2, returned: 2 });
  assert.equal(r.d1ByFirstDay.cardSeen.eligible, 0);
});

test('split next-day returns by results observed after the first draw that day', async () => {
  const next = midnight + 86400000;
  const r = await report([
    [shown(midnight), shown(midnight + 1), card(next - 1), shown(next), shown(next + 1)],
    [shown(midnight), card(midnight + 5000), card(midnight + 6000)],
    [shown(midnight), card(next), shown(next + 1000)],
    [card(midnight), shown(midnight + 1)],
    [shown(midnight), shown(midnight + 10000)],
    [card(midnight)],
  ]);
  assert.deepEqual(r.d1ByFirstDay, {
    cardSeen: { eligible: 2, returned: 1 },
    noCardSeen: { eligible: 3, returned: 1 },
  });
  assert.equal(r.d1Eligible, 5);
  assert.equal(r.d1Returned, 2);
});

test('one later entry and one second selection at most within the full 30 minutes', async () => {
  const t = midnight;
  const r = await report([
    [card(t - 1), entry(t), entry(t + 1, 'resume'), entry(t + 2), card(t + 3), entry(t + 4)],
    [
      entry(t),
      card(t + 1),
      again(t + 2),
      entry(t + 3, 'again', true),
      entry(t + 4, 'other'),
      entry(t + halfHour),
    ],
    [entry(t), card(t + 1), again(t + 2), entry(t + 120003, 'again')],
    [entry(t), entry(t + 1, 'resume')],
    [entry(t), entry(t), entry(t + halfHour + 1)],
    [entry(t, 'other'), entry(t + 1), entry(t + 2, 'other')],
  ]);
  assert.deepEqual(r.entries, { pick: 11, again: 2, other: 3, resume: 2, unknown: 0 });
  assert.equal(r.firstPicks, 6);
  assert.deepEqual(r.afterPick30m, {
    eligible: 6,
    anyEntry: 4,
    secondPick: 2,
    beforeCard: 1,
    afterCard: 1,
  });
  assert.equal(r.clicks, 2);
  assert.equal(r.drawsAfterClick, 1);
});

test('screen D1 includes resumptions and replays, pick D1 requires another selection', async () => {
  const t = midnight;
  const r = await report([
    [entry(t - 10), card(t - 5), again(t - 1), entry(t, 'again', true)],
    [entry(t - 1), entry(t, 'resume')],
    [entry(t - 1), entry(t, 'other')],
    [entry(t - 1), entry(t), entry(t + 1)],
    [entry(t - 1), entry(t + 86400000)],
    [entry(t - 1, 'resume'), entry(t), entry(t + 86400000)],
  ]);
  assert.equal(r.d1Eligible, 6);
  assert.equal(r.d1Returned, 5);
  assert.deepEqual(r.d1Pick, { eligible: 6, returned: 2 });
  assert.equal(r.drawsAfterClick, 1);
});

test('apply observation and month cutoffs independently for 30 minutes and pick D1', async () => {
  for (const stop of [end, Date.parse('2026-12-01T00:00:00Z')]) {
    const r = await report([
      [entry(stop - halfHour), entry(stop - 1)],
      [entry(stop - halfHour - 1), entry(stop - 1)],
      [entry(stop - 86400001), entry(stop - 1)],
    ]);
    assert.equal(r.firstPicks, 3);
    assert.equal(r.afterPick30m.eligible, 2);
    assert.equal(r.afterPick30m.secondPick, 1);
    assert.deepEqual(r.d1Pick, { eligible: 1, returned: 1 });
  }
});

test('legacy groups still count in the screen and replay reports only', async () => {
  const t = midnight;
  const r = await report([
    [entry(t - 10), card(t - 5), again(t - 1), shown(t, true), entry(t + 1)],
    [shown(t), shown(t + 86400000)],
  ]);
  assert.equal(r.legacyGroups, 2);
  assert.equal(r.entries.unknown, 3);
  assert.equal(r.entries.pick, 2);
  assert.equal(r.d1Returned, 2);
  assert.equal(r.drawsAfterClick, 1);
  assert.equal(r.firstPicks + r.d1Pick.eligible + r.afterPick30m.eligible, 0);
});

test('invalid lines never partially count or expose data', async () => {
  const turn = Date.parse('2026-12-01T00:00:00Z');
  const r = await report([
    [card(midnight), [midnight, 'private']],
    [shown(midnight), shown(midnight - 1)],
    [shown(turn - 10), shown(turn)],
    [shown(end)],
    [shown(midnight, 1)],
    [entry(midnight), entry(midnight + 1, 'private')],
    ...['pick', 'other', 'resume'].map((via) => [entry(midnight, via, true)]),
    [[...entry(midnight), 'private']],
    'private malformed',
  ]);
  assert.equal(r.invalidGroups, 11);
  assert.equal(r.entries.pick + r.firstPicks + r.legacyGroups, 0);
  assert.equal(r.groups + r.visibleCards + r.firstDraws, 0);
});
