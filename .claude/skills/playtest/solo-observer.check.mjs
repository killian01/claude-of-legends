// Run with Node. Exercise the offline observer form against synthetic
// choices, including undo and a changed result, without opening a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

function sheet() {
  const html = readFileSync(new URL('./solo-observer.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  function element() {
    return {
      value: '',
      parentElement: {},
      addEventListener(name, act) {
        this[name] = act;
      },
      append() {},
      replaceChildren() {},
      focus() {},
    };
  }
  const fields = Object.fromEntries(
    [...html.matchAll(/<select name="(\w+)"/g)].map(([, id]) => [id, element()]),
  );
  const attempt = {
    ...element(),
    elements: fields,
    reset: () => {
      for (const field of Object.values(fields)) field.value = '';
    },
  };
  const dom = { attempt, count: element(), rows: element(), undo: element() };
  for (const [, id] of html.matchAll(/id="(pair-[a-z]+)"/g)) dom[id] = element();
  const totals = runInNewContext(
    `${script}\n;(pair = false) => Object.fromEntries((pair ? pairTotals() : totals(observations)).map(([k,a,b]) => [k,a+'/'+b]))`,
    {
      document: { getElementById: (id) => dom[id], createElement: element },
      FormData: class {
        *[Symbol.iterator]() {
          for (const [k, v] of Object.entries(fields)) if (!v.disabled) yield [k, v.value];
        }
      },
    },
  );
  const submit = (values) => {
    for (const [k, v] of Object.entries(values)) fields[k].value = v;
    attempt.submit({ preventDefault() {} });
  };
  return { fields, submit, totals, undo: dom.undo, dom };
}

test('failed pair attempts stay out of seat observations and distinguish the two timeouts', () => {
  const { dom, totals, submit, undo } = sheet();
  const step = dom['pair-step'];
  const add = dom['pair-add'];
  const back = dom['pair-undo'];
  const pair = (key) => {
    step.value = key;
    add.click();
    add.click();
  };
  for (const key of [
    '',
    'invalid',
    'other',
    'picked',
    'link',
    'expired',
    'ready',
    'late',
    'started',
    'played',
  ])
    pair(key);
  assert.equal(dom.count.textContent, '0 observations');
  assert.equal(dom['pair-summary'].hidden, false);
  assert.deepEqual(
    { ...totals(true) },
    {
      'Chose Invite a friend': '7/8',
      'Link available after choosing': '6/7',
      'Guest ready with a link': '4/6',
      'Link expired before ready': '1/6',
      'Pressed Start together after ready': '2/4',
      'Start window expired': '1/4',
      'Both could play after Start': '1/2',
      'Both could play via picker invite': '1/8',
    },
  );
  submit({ input: 'mouse', invitation: 'met' });
  back.click();
  assert.equal(step.value, 'played');
  assert.equal(totals()['Guest saw an invite duel'], '1/1');
  undo.click();
  assert.equal(totals(true)['Both could play via picker invite'], '0/7');
  for (let i = 0; i < 8; i++) back.click();
  assert.equal(back.disabled, true);
  assert.equal(dom['pair-summary'].hidden, true);
});

test('only a guest with a result can report both decisions and reaching the next match', () => {
  const { fields, submit, totals, undo } = sheet();
  submit({ result: 'absent', rematch: 'played' });
  submit({ result: 'won' });
  assert.equal(totals()['Guest saw a shared replay option'], undefined);
  for (const rematch of ['absent', 'skip', 'one', 'failed', 'played'])
    submit({ result: 'lost', rematch });
  const counts = totals();
  assert.equal(counts['Guest saw a shared replay option'], '4/5');
  assert.equal(counts['Both accepted a shared replay'], '2/4');
  assert.equal(counts['Both played again after accepting'], '1/2');
  undo.click();
  assert.equal(fields.rematch.value, 'played');
  fields.result.value = 'absent';
  fields.result.change();
  assert.equal(fields.rematch.value, '');
  assert.equal(fields.rematch.disabled, true);
  assert.equal(totals()['Both played again after accepting'], '0/1');
});

test('count a walk with both outcomes once, with skipped and missing cues separate', () => {
  const { submit, totals, undo } = sheet();
  for (const quiet of ['', 'skip', 'walk', 'cache', 'combo', 'both']) submit({ quiet });
  assert.equal(totals()['Followed the cache cue'], '4/5');
  assert.equal(totals()['Opened a cache after walking by 30 s'], '2/4');
  assert.equal(totals()['Combo after walking by 30 s'], '2/4');
  assert.equal(totals()['Cache or combo after walking by 30 s'], '3/4');
  undo.click();
  assert.equal(totals()['Cache or combo after walking by 30 s'], '2/3');
});

test('distinguish opening the folded cards, seeing them automatically and confirming a pick', () => {
  const { submit, totals, undo } = sheet();
  submit({ input: 'touch', graft: 'manualPick', build: 'yes' });
  submit({ input: 'touch', graft: 'folded', build: 'no' });
  submit({ input: 'touch', graft: 'opened' });
  submit({ input: 'mouse', graft: 'autoPick', build: 'no' });
  submit({ input: 'mouse', graft: 'folded' });
  submit({ input: 'touch', build: 'yes' });
  submit({ input: 'touch', graft: 'auto' });
  assert.equal(totals()['Touch, opened folded cards'], '2/3');
  assert.equal(totals()['Picked after opening cards'], '1/2');
  assert.equal(totals()['Picked after automatic opening'], '1/2');
  assert.equal(totals()['Understood build'], '1/2');
  undo.click();
  assert.equal(totals()['Picked after automatic opening'], '1/1');
});

test('a follow-up attempt and the observed outcome use separate denominators', () => {
  const { submit, totals, fields, undo } = sheet();
  submit({ follow: '', finish: 'kill' });
  submit({ follow: 'e', finish: '' });
  submit({ follow: 'exit', finish: 'alive' });
  submit({ follow: 'hold', finish: 'lost' });
  submit({ follow: 'q', finish: 'fell' });
  submit({ follow: 'both', finish: 'kill' });
  const counts = totals();
  assert.equal(counts['Tried E or Q again after a cue'], '3/5');
  assert.equal(counts['Disengaged or switched after a cue'], '1/5');
  assert.equal(counts['Dain credited with the target within 5 s'], '1/4');
  assert.equal(counts['Dain fell first within 5 s'], '1/4');
  assert.equal(fields.finish.disabled, true);
  undo.click();
  assert.equal(totals()['Dain credited with the target within 5 s'], '0/3');
});

test('only count visible new cooldowns for the follow-up keys actually tried', () => {
  const { fields, submit, totals, undo } = sheet();
  submit({ follow: 'hold', eCd: 'yes', qCd: 'yes' });
  submit({ follow: 'e', eCd: '', qCd: 'yes' });
  submit({ follow: 'q', eCd: 'yes', qCd: 'no' });
  submit({ follow: 'both', eCd: 'yes', qCd: 'yes' });
  assert.equal(totals()['E started cooling down after attempt'], '1/1');
  assert.equal(totals()['Q started cooling down again after attempt'], '1/2');
  undo.click();
  assert.equal(fields.eCd.value, 'yes');
  assert.equal(fields.qCd.value, 'yes');
  fields.follow.value = 'q';
  fields.follow.change();
  assert.equal(fields.eCd.value, '');
  assert.ok(fields.eCd.disabled);
  assert.equal(fields.qCd.value, 'yes');
  fields.follow.value = 'exit';
  fields.follow.change();
  assert.equal(fields.qCd.value, '');
  assert.ok(fields.qCd.disabled);
  assert.equal(totals()['E started cooling down after attempt'], '0/0');
});

test('a crest, a voluntary start and a new champion at spawn are separate observations', () => {
  const { submit, totals, fields, undo } = sheet();
  const run = { result: 'absent', crest: 'stayed', withoutCard: 'start', crestPick: 'fresh' };
  submit({ ...run, crest: '' });
  submit({ ...run, result: 'won' });
  submit({ ...run, withoutCard: 'pick', crest: 'left' });
  submit({ ...run, withoutCard: 'resume' });
  submit({ ...run, crestPick: 'sub' });
  submit({ ...run, crestPick: 'same' });
  submit(run);
  const counts = totals();
  assert.equal(counts['Chose to leave within 10 s of a crest'], '1/6');
  assert.equal(counts['New Solo after a crest without result'], '3/5');
  assert.equal(counts['New champion missing a crest on that start'], '1/2');
  assert.equal(fields.crestPick.disabled, true);
  undo.click();
  assert.equal(totals()['New champion missing a crest on that start'], '0/1');
});

test('separate a visible link offer and its intended opponent from any public meeting', () => {
  const { submit, totals, undo } = sheet();
  submit({ duel: 'met' });
  submit({ invitation: 'absent' });
  submit({ invitation: 'declined' });
  submit({ invitation: 'wrong', duel: 'met' });
  submit({ invitation: 'missed' });
  submit({ invitation: 'met' });
  const counts = totals();
  assert.equal(counts['Guest saw an invite duel'], '4/5');
  assert.equal(counts['Agreed with host after visible offer'], '2/4');
  assert.equal(counts['Wrong opponent after invite agreement'], '1/3');
  assert.equal(counts['Guest and host both hit after agreeing'], '1/2');
  assert.equal(counts['Both hit after agreeing'], '2/2');
  undo.click();
  assert.equal(totals()['Guest and host both hit after agreeing'], '0/1');
});

test('only count known explanations of the first visible invite after the guest chose', () => {
  const { submit, totals, undo } = sheet();
  const fixed = 'Guest expected one fixed spot from both positions';
  const tracking = 'Guest expected continuous tracking';
  const unused = 'Guest thought neither position was used';
  const after = { result: 'won', again: 'no', invitePositions: 'fixed' };
  submit({ ...after, duel: 'met' });
  submit({ ...after, invitation: 'absent' });
  submit({ ...after, invitation: 'met', again: '' });
  assert.equal(totals()[fixed], undefined);
  submit({ ...after, invitation: 'missed', inviteRetry: 'met', invitePositions: '' });
  assert.equal(totals()[fixed], '0/0');
  submit({ ...after, invitation: 'declined' });
  submit({ ...after, invitation: 'wrong', again: 'shown', invitePositions: 'tracking' });
  submit({
    invitation: 'missed',
    result: 'absent',
    withoutCard: 'stop',
    invitePositions: 'unused',
  });
  submit({ invitation: 'met', result: 'absent', withoutCard: 'start', invitePositions: 'fixed' });
  assert.equal(totals()[fixed], '2/4');
  assert.equal(totals()[tracking], '1/4');
  assert.equal(totals()[unused], '1/4');
  assert.equal(totals()['New Solo match without result'], '1/2');
  undo.click();
  assert.equal(totals()[fixed], '1/3');
});

test('reveal the guest question after the choice, reset it and restore only eligible answers', () => {
  const { fields, submit, undo } = sheet();
  const question = fields.invitePositions;
  const check = (hidden, value = '') => {
    assert.equal(question.parentElement.hidden, hidden);
    assert.equal(question.disabled, hidden);
    assert.equal(question.value, value);
  };
  const change = (key, value) => {
    fields[key].value = value;
    fields[key].change();
  };
  check(true);
  change('invitation', 'declined');
  change('result', 'lost');
  check(true);
  change('again', 'click');
  check(false);
  submit({ invitePositions: 'tracking' });
  check(true);
  undo.click();
  check(false, 'tracking');
  change('result', 'absent');
  check(true);
  change('withoutCard', 'stop');
  check(false);
  question.value = 'unused';
  change('invitation', 'absent');
  check(true);
  change('invitation', 'met');
  check(false);
  question.value = 'fixed';
  change('withoutCard', '');
  check(true);
});

test('only count a voluntary retry after the first meeting was interrupted', () => {
  const { submit, totals, fields } = sheet();
  submit({ invitation: 'wrong', inviteRetry: 'met' });
  submit({ invitation: 'missed', inviteRetry: 'absent' });
  submit({ invitation: 'missed', inviteRetry: 'skip' });
  submit({ invitation: 'missed', inviteRetry: 'met' });
  submit({ invitation: 'missed', inviteRetry: 'fell' });
  assert.equal(totals()['New agreement after a visible retry'], '2/3');
  assert.equal(totals()['Both hit on a retry'], '1/2');
  assert.equal(totals()['Another death on the way'], '1/2');
  assert.equal(fields.inviteRetry.disabled, true);
});

test('count return walks by route with separate observation windows for benefit and risk', () => {
  const { fields, submit, totals, undo } = sheet();
  submit({ death: 'mark', returnWalk: 'absent' });
  submit({ death: 'mark', returnWalk: 'skip' });
  submit({ death: 'mark', returnWalk: 'useful', fellAgain: 'yes' });
  submit({ death: 'mark', returnWalk: 'walk' });
  submit({ death: 'mark', returnWalk: 'unclear', fellAgain: 'no' });
  submit({ death: 'lost', returnWalk: 'useful', fellAgain: 'yes' });
  submit({ death: 'back', returnWalk: 'useful', fellAgain: 'no' });
  assert.equal(totals()['Marked rival, used Walk when shown'], '3/4');
  assert.equal(totals()['Marked rival, hit or cache by 5 s after choosing Walk'], '1/2');
  assert.equal(totals()['Marked rival, fell again by 10 s after choosing Walk'], '1/2');
  assert.equal(totals()['Other return, used Walk when shown'], '1/1');
  undo.click();
  assert.equal(fields.returnWalk.value, 'useful');
  fields.death.value = 'left';
  fields.death.change();
  assert.ok(fields.returnWalk.disabled && fields.fellAgain.disabled);
  assert.equal(fields.returnWalk.value, '');
  assert.equal(fields.fellAgain.value, '');
});

test('distinguish a voluntary start without a result from a redial and a replay', () => {
  const { fields, submit, totals, undo } = sheet();
  submit({ result: 'absent', withoutCard: 'start', target: 'yes' });
  submit({ result: 'absent', withoutCard: 'resume' });
  submit({ result: 'absent', target: 'mixed' });
  submit({ result: 'won', again: 'shown' });
  assert.equal(totals()['New Solo match without result'], '1/2');
  assert.equal(totals()['Resumed same match without result'], '1/2');
  assert.equal(totals()['Named saved target'], '1/2');
  assert.equal(totals()['Confused target with record or mastery'], '1/2');
  assert.equal(totals()['Replay click after win'], '1/1');
  undo.click();
  assert.equal(fields.again.value, 'shown');
  assert.ok(fields.withoutCard.disabled);
  fields.result.value = 'absent';
  fields.result.change();
  assert.equal(fields.again.value, '');
  assert.ok(!fields.withoutCard.disabled);
  submit({ withoutCard: 'stop' });
  assert.equal(totals()['New Solo match without result'], '1/3');
  assert.equal(totals()['Replay click after win'], '0/0');
});
