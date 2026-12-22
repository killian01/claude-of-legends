// Every score is told, one line at a time (src/ui/fray_told.ts).

import { describe, expect, it } from 'vitest';
import { boutKindOf } from '../src/sim/content/bouts';
import { frayGoals } from '../src/ui/fray_goals';
import {
  FrayLines,
  type FrayTick,
  type FrayTold,
  FrayWatch,
  LEAD_QUIET_S,
  STALE_S,
} from '../src/ui/fray_told';
import { SELF, snapOf } from './fray_fixture';

const tick = (over: Partial<FrayTick> = {}): FrayTick => ({
  time: 20,
  left: 200,
  own: null,
  mine: null,
  theirs: null,
  rival: null,
  leadBy: 1,
  closing: false,
  goals: [],
  hunter: null,
  selfId: SELF,
  ...over,
});
const texts = (lines: readonly FrayTold[]) => lines.map((l) => l.text);
const goalsWith = (holder: 0 | 1 | null) =>
  frayGoals('points', snapOf('points', { gp: Array(3).fill([holder, null, 0, 0]) }), SELF, 0).slice(
    0,
    1,
  );

describe('what a game tells', () => {
  it('says the own takedown as a plus', () => {
    const w = new FrayWatch();
    expect(w.step(tick({ own: 2 }))).toEqual([]);
    expect(texts(w.step(tick({ own: 3 })))).toEqual(['+1']);
    expect(w.step(tick({ own: 3 }))).toEqual([]);
    expect(texts(w.step(tick({ own: 5 })))).toEqual(['+2']);
  });

  it('says a point taken, lost and taken from the viewer, with its sound', () => {
    const w = new FrayWatch();
    expect(w.step(tick({ goals: goalsWith(null) }))).toEqual([]);
    expect(w.step(tick({ goals: goalsWith(0) }))).toMatchObject([
      { text: 'We took A', tone: 'mine', sfx: 'objective_won' },
    ]);
    expect(w.step(tick({ goals: goalsWith(null) }))).toMatchObject([
      { text: 'We lost A', tone: 'theirs', sfx: 'objective_lost' },
    ]);
    expect(texts(w.step(tick({ goals: goalsWith(1) })))).toEqual(['They took A']);
    // Theirs let go: the ring says it.
    expect(w.step(tick({ goals: goalsWith(null) }))).toEqual([]);
  });

  it('says the lead when it changes hands, never a see-saw', () => {
    const w = new FrayWatch();
    expect(w.step(tick({ time: 1, mine: 0, theirs: 0 }))).toEqual([]);
    expect(texts(w.step(tick({ time: 2, mine: 1, theirs: 0 })))).toEqual(['We lead']);
    expect(w.step(tick({ time: 3, mine: 1, theirs: 1 }))).toEqual([]);
    expect(w.step(tick({ time: 4, mine: 1, theirs: 2, rival: 'Wren' }))).toEqual([]);
    const later = 2 + LEAD_QUIET_S;
    expect(texts(w.step(tick({ time: later, mine: 1, theirs: 2, rival: 'Wren' })))).toEqual([
      'Wren leads',
    ]);
    expect(texts(w.step(tick({ time: later + 20, mine: 3, theirs: 2, rival: 'Wren' })))).toEqual([
      'You lead',
    ]);
    expect(texts(w.step(tick({ time: later + 40, mine: 3, theirs: 9 })))).toEqual(['They lead']);
  });

  it('holds the lead back until it is wide enough to be one', () => {
    const w = new FrayWatch();
    expect(w.step(tick({ time: 1, mine: 9, theirs: 0, leadBy: 10 }))).toEqual([]);
    expect(texts(w.step(tick({ time: 2, mine: 12, theirs: 2, leadBy: 10 })))).toEqual(['We lead']);
    expect(w.step(tick({ time: 20, mine: 12, theirs: 21, leadBy: 10 }))).toEqual([]);
  });

  it('says each time the ring starts to close, once', () => {
    const w = new FrayWatch();
    expect(w.step(tick({}))).toEqual([]);
    expect(texts(w.step(tick({ closing: true })))).toEqual(['The ring is closing']);
    expect(w.step(tick({ closing: true }))).toEqual([]);
    expect(w.step(tick({}))).toEqual([]);
    expect(texts(w.step(tick({ closing: true })))).toEqual(['The ring is closing']);
  });

  it('says the new hunter, the viewer first of all', () => {
    const w = new FrayWatch();
    const wren = { unitId: 14, name: 'Wren' };
    expect(texts(w.step(tick({ hunter: wren })))).toEqual(['Wren is the hunter']);
    expect(w.step(tick({ hunter: wren }))).toEqual([]);
    expect(w.step(tick({ hunter: null }))).toEqual([]);
    expect(texts(w.step(tick({ hunter: { unitId: SELF, name: 'Me' } })))).toEqual([
      'You are the hunter',
    ]);
    expect(w.step(tick({ hunter: wren }))[0]?.sfx).toBe('objective_lost');
  });

  it('says what the role is worth to who has it and to the rest', () => {
    const { points } = boutKindOf('hunt')!.hunter!;
    const w = new FrayWatch();
    const [theirs] = w.step(tick({ hunter: { unitId: 14, name: 'Wren' }, own: 1 }));
    expect(theirs?.sub).toBe(`Bring it down: +${points.felled}`);
    // Bringing it down: the points first, then the role they came with.
    const both = w.step(tick({ hunter: { unitId: SELF, name: 'Me' }, own: 1 + points.felled }));
    const lines = new FrayLines();
    lines.say(both, 0);
    expect(lines.at(0)?.text).toBe('+3');
    expect(lines.at(1.2)).toMatchObject({
      text: 'You are the hunter',
      sub: `Catch them: +${points.caught} each`,
    });
  });

  it('says thirty seconds left once, and never on a page that comes after', () => {
    const w = new FrayWatch();
    w.step(tick({ left: 31 }));
    expect(texts(w.step(tick({ left: 30 })))).toEqual(['30 seconds left']);
    expect(w.step(tick({ left: 29 }))).toEqual([]);
    const late = new FrayWatch();
    expect(late.step(tick({ left: 12 }))).toEqual([]);
    expect(late.step(tick({ left: 11 }))).toEqual([]);
  });
});

describe('the one line', () => {
  const line = (text: string, rank: number, holdS = 2): FrayTold => ({
    text,
    sub: null,
    tone: 'none',
    sfx: null,
    gain: 1,
    holdS,
    rank,
  });

  it('shows one at a time, the pressing one first', () => {
    const q = new FrayLines();
    q.say([line('low', 1), line('high', 5)], 10);
    expect(q.at(10)?.text).toBe('high');
    expect(q.at(11.9)?.text).toBe('high');
    expect(q.at(12)?.text).toBe('low');
    expect(q.at(14)).toBeNull();
  });

  it('waits while something else has its place, and lets go of old news', () => {
    const q = new FrayLines();
    q.say([line('news', 1)], 10);
    expect(q.at(10, true)).toBeNull();
    expect(q.at(12)?.text).toBe('news');
    q.clear();
    q.say([line('old', 1)], 20);
    expect(q.at(20 + STALE_S + 0.1)).toBeNull();
  });
});
