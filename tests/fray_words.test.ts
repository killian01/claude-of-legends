// The rule of the page (docs/design/thornfray.md, What the screen says): at
// any moment of play, twelve words at most outside the champion's own bar,
// the kill feed and the names over champions. Every game at every moment,
// on a desktop and on a phone, with the words the page keeps up besides
// (the chat's button; a phone's Menu and Center are drawn as icons in these
// games, src/ui/fray_hud.css).

import { describe, expect, it } from 'vitest';
import type { FrayGameId } from '../src/sim/content/bouts/games';
import { frayGoals } from '../src/ui/fray_goals';
import { type FrayMoment, frayScreen, screenTexts } from '../src/ui/fray_screen';
import { WORDS_MAX, wordsIn } from '../src/ui/fray_text';
import { downLine, type FrayTick, FrayWatch, STRONGER } from '../src/ui/fray_told';
import { ALL_GAMES, gameOf, momentOf, NAMES, SELF, snapOf, startOf } from './fray_fixture';

const KEPT_UP = { desktop: ['Chat'], phone: ['Chat'] } as const;

// Every line the games can tell, from the watch itself.
function allLines() {
  const base: FrayTick = {
    time: 0,
    left: 100,
    own: 0,
    mine: 0,
    theirs: 0,
    rival: 'Woadlantern',
    leadBy: 1,
    closing: false,
    goals: momentOf('points').goals.map((g) => ({ ...g, tone: 'none' as const })),
    hunter: null,
    selfId: SELF,
  };
  const as = (tone: 'mine' | 'theirs' | 'none') => base.goals.map((g) => ({ ...g, tone }));
  const w = new FrayWatch();
  return [
    base,
    { ...base, own: 1, time: 10, mine: 1 },
    { ...base, own: 2, time: 15, mine: 1, stature: 1, downed: 'Woadlantern' },
    { ...base, own: 1, time: 20, theirs: 2, goals: as('mine') },
    { ...base, own: 1, time: 30, goals: as('none') },
    { ...base, own: 1, time: 40, goals: as('theirs'), hunter: { unitId: 14, name: 'Wren' } },
    { ...base, own: 4, left: 30, hunter: { unitId: SELF, name: 'Me' } },
    { ...base, own: 4, left: 25, hunter: { unitId: 14, name: 'Wren' } },
    { ...base, own: 5, left: 20, hunter: { unitId: 13, name: 'Loam', coming: 90 } },
    { ...base, own: 5, time: 60, left: 18, chased: true },
    { ...base, own: 1, left: 30, closing: true },
  ]
    .flatMap((t) => w.step(t))
    .concat(downLine('Woadlantern'));
}

// And the ones this game can: a giant's in The Hunt, a point's where there
// are points, a count's where somebody counts.
function toldLines(id: FrayGameId) {
  return allLines().filter(({ text }) => {
    if (/the giant$|help$|^Run$/.test(text)) return id === 'hunt';
    if (/ [ABC]$/.test(text)) return id === 'points';
    if (text.startsWith('The ring')) return id === 'last_standing';
    if (text.startsWith('+') || /leads?$/.test(text)) return gameOf(id).rounds === 1;
    return true;
  });
}

const killer = { name: 'Woadlantern', championId: 'sylra' };

// The Hunt from the other side: the viewer hunts, its nearest prey pointed
// at, and each line it can be told; and one of the seven with the giant after
// it.
function hunts(): [string, FrayMoment][] {
  const snap = snapOf('hunt', { g: [['carrier', 4, 79, 2, 2, SELF]], pr: [1, 79, 5] });
  const goals = frayGoals('hunt', snap, SELF, 1);
  const giant = { unitId: SELF, name: NAMES[0]!, share: 0.5 };
  const mine = (over: Partial<FrayMoment>) => momentOf('hunt', { snap, goals, giant, ...over });
  const out: [string, FrayMoment][] = [
    ['hunting', mine({})],
    ['hunting, outside', mine({ outside: true })],
    ['hunting, burning', mine({ burning: true })],
    ['hunting, down', mine({ dead: true, backAt: 63, killer })],
    ['chased', momentOf('hunt', { chased: true })],
  ];
  const level = snapOf('hunt', { cs: [4, 9, 2, 9, 0, 0, 0, 0] });
  for (const told of toldLines('hunt')) {
    const m = momentOf('hunt', { time: 250, snap: level, told });
    out.push([`past the clock, level, told "${told.text}"`, m]);
  }
  const own = toldLines('hunt').filter((t) => !/ is the giant$|^Run$/.test(t.text));
  for (const told of own) out.push([`hunting, told "${told.text}"`, mine({ told })]);
  return out;
}

function moments(id: FrayGameId): [string, FrayMoment][] {
  const out: [string, FrayMoment][] = [
    ['counting down', momentOf(id, { time: 1, stage: 'drop' })],
    ['the start call', momentOf(id, { time: 4, stage: 'drop' })],
    ['play', momentOf(id)],
    ['the last five seconds', momentOf(id, { time: 6 + (id === 'hunt' ? 237 : 297) })],
    ['past the clock, level', momentOf(id, { time: 310, snap: snapOf(id, { ss: [9, 9] }) })],
    ['outside', momentOf(id, { outside: true })],
    ...(id === 'hunt' ? hunts() : []),
    ['down', momentOf(id, { dead: true, backAt: 63, killer })],
    ['down, nobody did it', momentOf(id, { dead: true, backAt: 63 })],
    ['won', momentOf(id, { snap: snapOf(id, { o: { w: 0 } }) })],
    ['lost', momentOf(id, { snap: snapOf(id, { o: { w: 6 } }) })],
    ['the side won', momentOf(id, { snap: snapOf(id, { o: { sd: 0 } }) })],
  ];
  for (const told of toldLines(id)) out.push([`told "${told.text}"`, momentOf(id, { told })]);
  if (gameOf(id).rounds > 1) {
    const start = startOf(id, { b: 2 });
    out.push(['a later round starts', momentOf(id, { start, time: 4, stage: 'drop' })]);
    out.push(['a later round', momentOf(id, { start })]);
  }
  return out;
}

describe('the words on the screen', () => {
  it('counts words, never numbers, clocks or distances', () => {
    expect(wordsIn('First to 400')).toBe(2);
    expect(wordsIn('2:41')).toBe(0);
    expect(wordsIn('HUNTER 24 m')).toBe(1);
    expect(wordsIn('+5 points')).toBe(1);
    // A name is one word, whatever number a Guest's carries.
    for (const name of NAMES) expect(wordsIn(name)).toBe(1);
  });

  it('tells every kind of line', () => {
    expect(allLines().map((t) => t.text)).toEqual(
      expect.arrayContaining(['+1', 'We took A', 'We lost A', 'They took A', '30 seconds left']),
    );
    const texts = allLines().map((t) => t.text);
    for (const t of ['+3 You are the giant', '+1 for your help', 'Run']) expect(texts).toContain(t);
    const stronger = allLines().filter((t) => t.also === STRONGER);
    expect(stronger.map((t) => t.text)).toEqual(['', '+1']);
  });

  for (const [screen, kept] of Object.entries(KEPT_UP)) {
    for (const id of ALL_GAMES) {
      it(`${gameOf(id).title} stays within ${WORDS_MAX} on a ${screen}`, () => {
        for (const [when, m] of moments(id)) {
          const texts = [...screenTexts(frayScreen(m)), ...kept];
          const n = texts.reduce((sum, t) => sum + wordsIn(t), 0);
          expect(n, `${when}: ${texts.join(' | ')}`).toBeLessThanOrEqual(WORDS_MAX);
        }
      });
    }
  }
});
