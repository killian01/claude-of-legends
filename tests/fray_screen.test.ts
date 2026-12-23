// The screen of a Thornfray's game at each moment (src/ui/fray_screen.ts).

import { describe, expect, it } from 'vitest';
import { bestRival, frayScreen, lineHeld, screenTexts } from '../src/ui/fray_screen';
import { momentOf, SELF, snapOf, startOf } from './fray_fixture';

describe('the panel at the top', () => {
  it("shows the two sides' numbers, the viewer's own first", () => {
    const p = frayScreen(momentOf('points')).panel!;
    expect(p).toMatchObject({ title: 'Hold the Points', goal: 'First to 400', left: null });
    expect(p.numbers).toMatchObject({ mine: '184', theirs: '151', rival: null });
    expect(p.numbers?.mineShare).toBeCloseTo(184 / 400);
    expect(p.clock).toBe('4:06');
    const red = frayScreen(momentOf('points', { side: 1 })).panel!;
    expect(red.numbers).toMatchObject({ mine: '151', theirs: '184' });
  });

  it('shows the own count and the best rival with its name, each alone', () => {
    const p = frayScreen(momentOf('hunt')).panel!;
    expect(p.numbers).toMatchObject({ mine: '4', theirs: '6', rival: 'Pinetinder' });
    expect(p.goal).toBe('First to 15');
    const snap = snapOf('hunt', { cs: [0, 0, 0, 0, 0, 0, 0, 0] });
    expect(frayScreen(momentOf('hunt', { snap })).panel!.numbers).toMatchObject({
      you: 'You',
      rival: '',
    });
    expect(bestRival(startOf('hunt'), [9, 0, 0])).toEqual({ count: 0, name: 'Wren' });
  });

  it('shows how many are left and the round in Last One Standing', () => {
    const start = startOf('last_standing', { b: 1 });
    const p = frayScreen(momentOf('last_standing', { start })).panel!;
    expect(p).toMatchObject({ numbers: null, left: '5 left', goal: 'Round 2 of 3' });
  });

  it('hurries its clock in the last ten seconds and stops at nothing', () => {
    const at = (time: number) => frayScreen(momentOf('points', { time })).panel!;
    expect(at(200).hurry).toBe(false);
    expect(at(297)).toMatchObject({ hurry: true, clock: '0:09' });
    expect(at(400).clock).toBe('0:00');
  });

  it('says what decides once the clock is out and the sides are level', () => {
    const level = (id: 'points' | 'team_takedowns', over = {}) =>
      frayScreen(momentOf(id, { time: 310, snap: snapOf(id, { ss: [21, 21], ...over }) })).panel!;
    expect(level('team_takedowns')).toMatchObject({ title: 'Next takedown wins', hurry: true });
    expect(level('points').title).toBe('Next point wins');
    // Each alone, the best two level; the count that no longer ends it goes.
    const alone = (cs: number[]) =>
      frayScreen(momentOf('hunt', { time: 250, snap: snapOf('hunt', { cs }) })).panel!;
    expect(alone([4, 9, 2, 9, 0, 0, 0, 0])).toMatchObject({ title: 'Next point wins', goal: '' });
    expect(alone([4, 9, 2, 8, 0, 0, 0, 0]).title).toBe('The Hunt');
    // Once decided, or with a side ahead, the game's own title.
    expect(level('points', { o: { sd: 0 } }).title).toBe('Hold the Points');
    expect(level('points', { ss: [22, 21] }).title).toBe('Hold the Points');
  });
});

describe('the start', () => {
  const at = (time: number, over = {}) =>
    frayScreen(momentOf('points', { time, stage: time < 6 ? 'drop' : 'play', ...over }));

  it('counts down over the yard, then calls the game as the countdown ends', () => {
    expect(at(1).call).toEqual({ title: null, line: null, count: '5', table: null });
    expect(at(3).call).toEqual({
      title: 'Hold the Points',
      line: 'Every point you hold scores',
      count: '3',
      table: null,
    });
    expect(at(5.9).call?.count).toBe('1');
    expect(at(6.1).call).toBeNull();
    expect(at(6.1).panel).not.toBeNull();
    expect(at(3).panel).toBeNull();
  });

  it('keeps the call three seconds for a page that draws late', () => {
    const late = { seenAt: 5 };
    expect(at(7.9, late).call).toMatchObject({ title: 'Hold the Points', count: null });
    expect(at(8, late).call).toBeNull();
    // A page that comes back in the middle of a round goes straight to it.
    expect(at(60.5, { seenAt: 60 }).call).toBeNull();
  });

  it('calls the later rounds by their number', () => {
    const start = startOf('last_standing', { b: 2 });
    const s = frayScreen(
      momentOf('last_standing', { start, time: 2, landsAt: 4, stage: 'drop', seenAt: 0 }),
    );
    expect(s.call).toMatchObject({ title: 'Last One Standing', line: 'Round 3 of 3', count: '2' });
  });
});

describe('the middle of the screen', () => {
  const told = {
    text: '+1',
    sub: null,
    also: null,
    big: true,
    about: null,
    tone: 'mine' as const,
    sfx: null,
    gain: 1,
    holdS: 1,
    rank: 5,
  };

  it('says one line, the way back inside before all', () => {
    expect(frayScreen(momentOf('team_takedowns', { told })).line).toEqual({
      text: '+1',
      sub: null,
      also: null,
      tone: 'mine',
      big: true,
      about: null,
    });
    const out = frayScreen(momentOf('team_takedowns', { told, outside: true }));
    expect(out.line?.text).toBe('Get back inside');
    expect(out.outside).toBe(true);
    expect(lineHeld(out)).toBe(true);
  });

  it('says the new role with what it is worth, the small line silent', () => {
    const line = { ...told, text: 'X is the giant', sub: 'Y', big: false, about: 14 };
    const s = frayScreen(momentOf('hunt', { told: line }));
    expect(s.line).toEqual({
      text: 'X is the giant',
      sub: 'Y',
      also: null,
      tone: 'mine',
      big: false,
      about: 14,
    });
    expect(s.panel?.quiet).toBe(true);
    expect(screenTexts(s)).not.toContain('First to 15');
    expect(s.panel?.boss).toMatchObject({ name: null, share: 0.6 });
    expect(frayScreen(momentOf('hunt', { told })).panel?.quiet).toBe(false);
  });

  it("shows the giant's health to everyone, its own to the giant", () => {
    const boss = (over: Parameters<typeof momentOf>[1]) =>
      frayScreen(momentOf('hunt', over)).panel?.boss;
    expect(boss({})).toEqual({ name: 'Pinetinder', share: 0.6, tone: 'theirs' });
    const mine = { unitId: SELF, name: 'Wanderer 1479', share: 0.25 };
    expect(boss({ giant: mine })).toEqual({ name: null, share: 0.25, tone: 'mine' });
    expect(boss({ giant: null })).toEqual({ name: null, share: 0, tone: 'theirs' });
    expect(frayScreen(momentOf('points')).panel?.boss).toBeNull();
  });

  it('beats at the edge while the giant is after the viewer, not outside', () => {
    expect(frayScreen(momentOf('hunt', { chased: true })).chased).toBe(true);
    expect(frayScreen(momentOf('hunt', { chased: true, outside: true })).chased).toBe(false);
    expect(frayScreen(momentOf('hunt')).chased).toBe(false);
  });

  it('tells a hunter that burns what stops it, the edge red', () => {
    const s = frayScreen(momentOf('hunt', { burning: true, told }));
    expect(s.line?.text).toBe('Catch someone');
    expect(s.outside).toBe(true);
    expect(lineHeld(s)).toBe(true);
  });

  it('counts the last five seconds', () => {
    const at = (time: number) => frayScreen(momentOf('team_takedowns', { time, told })).line?.text;
    expect(at(300)).toBe('+1');
    expect(at(301)).toBe('5');
    expect(at(305.5)).toBe('1');
    expect(at(306)).toBe('+1');
  });

  it('says who took the champion down and when it is back', () => {
    const killer = { name: 'Wren', championId: 'dain' };
    const s = frayScreen(
      momentOf('points', { dead: true, backAt: 62.4, killer, told, outside: true }),
    );
    expect(s.down).toEqual({
      who: 'Wren',
      championId: 'dain',
      text: 'Back in 3',
      place: null,
      leave: null,
    });
    expect(s.line).toBeNull();
    expect(s.outside).toBe(false);
    // Out for the round where there is one life, the way out beside it.
    const snap = snapOf('last_standing', { pl: 6 });
    expect(frayScreen(momentOf('last_standing', { dead: true, snap })).down).toEqual({
      who: null,
      championId: null,
      text: 'Out',
      place: '6th',
      leave: 'Leave',
    });
  });

  it('says the result over everything else', () => {
    const over = (id: 'points' | 'hunt', o: never) =>
      frayScreen(momentOf(id, { snap: snapOf(id, { o }), dead: true, told })).over;
    expect(over('points', { sd: 0 } as never)).toMatchObject({ text: 'Victory', tone: 'mine' });
    expect(over('points', { sd: 1 } as never)).toMatchObject({ text: 'Defeat', tone: 'theirs' });
    expect(over('hunt', { w: 0 } as never)?.text).toBe('Victory');
    expect(over('hunt', { w: 1 } as never)).toEqual({
      text: 'Wren wins',
      tone: 'theirs',
      note: null,
    });
  });

  it('ends a round of several on the own place and what it paid', () => {
    const over = (pl: number) => {
      const snap = snapOf('last_standing', { o: { w: 1 }, pl });
      return frayScreen(momentOf('last_standing', { snap })).over;
    };
    expect(over(3)).toEqual({ text: '3rd', tone: 'none', note: '+5 points' });
    expect(over(1)).toEqual({ text: '1st', tone: 'mine', note: '+7 points' });
    expect(over(7)?.note).toBe('+1 point');
  });

  it('shows where the match stands before a later round', () => {
    const start = startOf('last_standing', { b: 1 });
    start.t = start.t.map((row, i) => [...row.slice(0, 5), [2, 7, 5, 7, 1, 0, 3, 4][i]!] as never);
    const at = (time: number) =>
      frayScreen(momentOf('last_standing', { start, time, stage: 'drop' })).call;
    const rows = at(1)?.table?.map((r) => `${r.place} ${r.name} ${r.points}`);
    expect(rows).toEqual(['1 Wren 7', '2 Pinetinder 7', '3 Loamweaver 5', '6 You 2']);
    expect(at(4)?.table).toHaveLength(4);
    expect(frayScreen(momentOf('last_standing', { time: 1, stage: 'drop' })).call?.table).toBe(
      null,
    );
  });
});
