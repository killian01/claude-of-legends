// Every score is told, one line at a time (src/ui/fray_told.ts).

import { describe, expect, it } from 'vitest';
import { boutKindOf } from '../src/sim/content/bouts';
import { frayGoals } from '../src/ui/fray_goals';
import {
  FrayLines,
  type FrayTick,
  type FrayTold,
  FrayWatch,
  HUNTED_SUB,
  LEAD_QUIET_S,
  STALE_S,
  STRONGER,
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

  it('says with it that the takedown made the viewer stronger, when it did', () => {
    const w = new FrayWatch();
    w.step(tick({ own: 2, stature: 1 }));
    expect(w.step(tick({ own: 3, stature: 2 }))).toMatchObject([
      { text: '+1', also: STRONGER, big: true },
    ]);
    // A hand in one is seen on the champion, and not said.
    expect(w.step(tick({ time: 25, own: 3, stature: 2.5 }))).toEqual([]);
    // As strong as it gets, a takedown is a point and no more.
    w.step(tick({ time: 30, own: 3, stature: 5 }));
    expect(w.step(tick({ time: 35, own: 4, stature: 5 }))).toMatchObject([
      { text: '+1', also: null },
    ]);
    // A fall takes some back: nothing to say.
    expect(w.step(tick({ time: 40, own: 4, stature: 2 }))).toEqual([]);
  });

  it('says what a takedown made of the viewer where it is no point, else who is down', () => {
    const w = new FrayWatch();
    w.step(tick());
    // The death is heard a tick after the light on the champion grew.
    w.step(tick({ time: 20.05, stature: 1 }));
    expect(w.step(tick({ time: 20.1, stature: 1, downed: 'Wren' }))).toMatchObject([
      { text: '', also: STRONGER, big: true },
    ]);
    expect(w.step(tick({ time: 25, stature: 1, downed: 'Loam' }))).toMatchObject([
      { text: 'Loam is down', also: null, big: false },
    ]);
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
    expect(texts(w.step(tick({ hunter: wren })))).toEqual(['Wren is the giant']);
    expect(w.step(tick({ hunter: wren }))).toEqual([]);
    expect(w.step(tick({ hunter: null }))).toEqual([]);
    expect(texts(w.step(tick({ hunter: { unitId: SELF, name: 'Me' } })))).toEqual([
      'You are the giant',
    ]);
    expect(w.step(tick({ hunter: wren }))[0]?.sfx).toBe('objective_lost');
  });

  it('says what the role is worth to who has it and to the rest', () => {
    const { points } = boutKindOf('hunt')!.hunter!;
    const w = new FrayWatch();
    // Named, it is not hunting yet: said for as long as that lasts.
    const named = w.step(tick({ hunter: { unitId: 13, name: 'Loam', coming: 23 }, own: 1 }));
    expect(named).toMatchObject([{ text: 'Loam is the giant', sub: HUNTED_SUB, about: 13 }]);
    const line = new FrayLines();
    line.say(named, 20);
    expect(line.at(22.9)?.sub).toBe(HUNTED_SUB);
    expect(line.at(23)).toBeNull();
    const [theirs] = w.step(tick({ hunter: { unitId: 14, name: 'Wren' }, own: 1 }));
    expect(theirs?.sub).toBe(`Bring it down: +${points.felled}`);
    // Bringing it down: what it paid and the role it won, in one.
    const own = 1 + points.felled;
    const won = w.step(tick({ hunter: { unitId: SELF, name: 'Me' }, own }));
    expect(won).toMatchObject([
      { text: '+3 You are the giant', sub: `Catch them: +${points.caught} each`, big: true },
    ]);
    // A catch is a plain point.
    const me = { unitId: SELF, name: 'Me' };
    expect(texts(w.step(tick({ hunter: me, own: own + 1 })))).toEqual(['+1']);
  });

  it('thanks who struck the hunter another brought down', () => {
    const w = new FrayWatch();
    w.step(tick({ hunter: { unitId: 14, name: 'Wren' }, own: 2 }));
    const lines = new FrayLines();
    lines.say(w.step(tick({ hunter: { unitId: 15, name: 'Pine' }, own: 3 })), 0);
    expect(lines.at(0)?.text).toBe('+1 for your help');
    expect(lines.at(1.6)?.text).toBe('Pine is the giant');
    // It struck last and the role went to another: the points, plainly.
    const struck = w.step(tick({ hunter: { unitId: 14, name: 'Wren' }, own: 6 }));
    expect(texts(struck)).toEqual(['+3', 'Wren is the giant']);
  });

  it('lets go of what was said of a role once it passes on', () => {
    const w = new FrayWatch();
    const lines = new FrayLines();
    const wren = { unitId: 14, name: 'Wren' };
    lines.say(w.step(tick({ hunter: wren })), 20);
    expect(lines.at(20)?.text).toBe('Wren is the giant');
    lines.say(w.step(tick({ time: 21, hunter: wren, chased: true })), 21);
    expect(lines.at(21)?.text).toBe('Run');
    lines.say(w.step(tick({ time: 21.5, hunter: { unitId: SELF, name: 'Me' } })), 21.5);
    expect(lines.at(21.5)?.text).toBe('You are the giant');
    expect(lines.at(30)).toBeNull();
  });

  it('says Run each time the giant comes for the viewer, not at every waver', () => {
    const w = new FrayWatch();
    const at = (time: number, chased: boolean) => texts(w.step(tick({ time, chased })));
    expect(at(20, false)).toEqual([]);
    expect(at(21, true)).toEqual(['Run']);
    expect(at(22, true)).toEqual([]);
    expect(at(23, false)).toEqual([]);
    expect(at(24, true)).toEqual([]);
    expect(at(30, false)).toEqual([]);
    expect(at(31, true)).toEqual(['Run']);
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
    also: null,
    big: false,
    about: null,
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
