// The battle royale's first steps (src/ui/royale_steps.ts): the mode's own
// list, run by the 5v5's engine under the same rules: one at a time, done
// once done or said long enough, what the player does unaided counted as
// done, the Dusk taking the card, and Hide guide hiding it for good. The
// fight first, on the champion's own landing, and the Dusk only when it
// matters.

import { describe, expect, it } from 'vitest';
import { clampSettings } from '../src/game/settings';
import { STEP_IDS, stepOnWire } from '../src/net/protocol';
import { OUT_OF_COMBAT_S } from '../src/sim/royale/types';
import { TICK_RATE } from '../src/sim/types';
import { GAP_S, LAPSE_S, LOW_HEALTH, READ_S, SAY_S } from '../src/ui/first_steps';
import {
  CACHE_AFTER_S,
  DUSK_NEAR_M,
  duskOvertakes,
  FIGHT_EARLY_S,
  FIGHT_FOLD_S,
  type FightTally,
  foldForFight,
  foughtBetween,
  hideRoyaleSteps,
  NOT_LANDED,
  noteLanding,
  PAD_AFTER_S,
  RECOVERED,
  ROYALE_STEP_IDS,
  type RoyaleStepsState,
  type RoyaleStepsView,
  royaleStepLine,
  royaleStepShows,
  royaleStepsFinished,
  royaleStepsStart,
  sinceLanding,
  stepRoyaleSteps,
} from '../src/ui/royale_steps';
import {
  holdsSteps,
  stepsLanding,
  stepWinCard,
  WIN_CARD_S,
  winCardStart,
} from '../src/ui/royale_win_card';

// Just landed, in the calm, nothing done, a foe in sight.
const LANDED: RoyaleStepsView = {
  time: 12,
  covered: false,
  dead: false,
  sinceLanding: 0,
  fought: false,
  openedCache: false,
  padUsed: false,
  outside: false,
  overtaken: false,
  enemyNear: false,
  enemySeen: true,
  takedowns: 0,
  level: 3,
  ultReady: false,
  ultCast: false,
  hpFrac: 1,
};

function run(s: RoyaleStepsState, views: readonly RoyaleStepsView[]): RoyaleStepsState {
  let at = s;
  for (const v of views) at = stepRoyaleSteps(at, v);
  return at;
}

const at = (t: number, over: Partial<RoyaleStepsView> = {}): RoyaleStepsView => ({
  ...LANDED,
  time: LANDED.time + t,
  sinceLanding: t,
  ...over,
});

// A newcomer who already fought: the steps after the fight's.
const fought = (done: readonly string[] = []): RoyaleStepsState =>
  royaleStepsStart(false, ['br_fight', ...done]);

describe('the battle royale first steps', () => {
  it('say nothing during the drop', () => {
    const s = stepRoyaleSteps(royaleStepsStart(false, []), { ...LANDED, sinceLanding: null });
    expect(s.current).toBeNull();
  });

  it('tell a newcomer to open a cache once landed, and leave once one is open', () => {
    let s = run(fought(), [at(0), at(CACHE_AFTER_S)]);
    expect(s.current).toBe('br_cache');
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 3, { openedCache: true }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_cache');
  });

  it('waits for a cache in the light and hides the instruction if the last one goes', () => {
    const empty = { cacheAvailable: false };
    let s = run(fought(), [at(CACHE_AFTER_S, empty)]);
    expect(s.current).not.toBe('br_cache');
    s = stepRoyaleSteps(s, at(3, { cacheAvailable: true }));
    expect(s.current).toBe('br_cache');
    expect(royaleStepShows(s, at(4, empty))).toBe(false);
    s = run(s, [at(4, empty), at(4 + LAPSE_S, empty)]);
    expect(s.done).not.toContain('br_cache');
    expect(stepRoyaleSteps(s, at(4 + LAPSE_S + GAP_S, { cacheAvailable: true })).current).toBe(
      'br_cache',
    );
  });

  it('count a cache opened unaided as done, shown or not', () => {
    const s = stepRoyaleSteps(royaleStepsStart(false, []), at(1, { openedCache: true }));
    expect(s.done).toContain('br_cache');
  });

  it('let the Dusk take the card from any step while the champion stands in it', () => {
    let s = run(fought(), [at(0), at(CACHE_AFTER_S)]);
    expect(s.current).toBe('br_cache');
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 1, { outside: true }));
    expect(s.current).toBe('br_dusk');
    // Still burning past the time a line is said: it holds.
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 1 + SAY_S, { outside: true }));
    expect(s.current).toBe('br_dusk');
    // Back in the light, it has been said.
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 2 + SAY_S, { outside: false }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_dusk');
  });

  it('say nothing of the Dusk inside the light once the calm is over', () => {
    // Standing well inside the light, the champion is not told to stay in
    // it.
    const s = run(fought(['br_cache', 'br_pad']), [at(0), at(95), at(96)]);
    expect(s.current).toBeNull();
    expect(s.done).not.toContain('br_dusk');
  });

  it('let the Dusk take the card when it is about to overtake the champion', () => {
    let s = run(fought(), [at(0), at(CACHE_AFTER_S)]);
    expect(s.current).toBe('br_cache');
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 1, { overtaken: true }));
    expect(s.current).toBe('br_dusk');
    // Its line is unchanged.
    expect(royaleStepLine('br_dusk', 'mouse')).toBe('Stay in the light: the Dusk burns.');
  });

  it('tell what a takedown gives when an enemy is near, done by the first one', () => {
    let s = run(fought(['br_cache']), [at(5, { enemyNear: true })]);
    expect(s.current).toBe('br_takedown');
    s = stepRoyaleSteps(s, at(8, { enemyNear: true, takedowns: 1 }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_takedown');
  });

  it('bring up the launch pad once the landing is behind', () => {
    let s = run(fought(['br_cache']), [at(10)]);
    expect(s.current).toBeNull();
    s = stepRoyaleSteps(s, at(PAD_AFTER_S));
    expect(s.current).toBe('br_pad');
    s = stepRoyaleSteps(s, at(PAD_AFTER_S + READ_S));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_pad');
  });

  it('say the ultimate at level 6, done once it is cast', () => {
    let s = run(fought(['br_cache', 'br_pad']), [at(60, { level: 6, ultReady: true })]);
    expect(s.current).toBe('br_ult');
    s = stepRoyaleSteps(s, at(63, { level: 6, ultCast: true }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_ult');
  });

  it('wait a moment between two steps', () => {
    let s = run(fought(), [at(0), at(CACHE_AFTER_S)]);
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 1, { openedCache: true, enemyNear: true }));
    expect(s.current).toBeNull();
    s = stepRoyaleSteps(
      s,
      at(CACHE_AFTER_S + 1 + GAP_S / 2, { openedCache: true, enemyNear: true }),
    );
    expect(s.current).toBeNull();
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S + 1 + GAP_S, { openedCache: true, enemyNear: true }));
    expect(s.current).toBe('br_takedown');
  });

  it('hide for good when asked, and finish once all are done', () => {
    let s = run(royaleStepsStart(false, []), [at(0), at(CACHE_AFTER_S)]);
    s = hideRoyaleSteps(s);
    expect(s.current).toBeNull();
    expect(royaleStepsFinished(s)).toBe(true);
    expect(stepRoyaleSteps(s, at(CACHE_AFTER_S + 5)).current).toBeNull();
    expect(royaleStepsFinished(royaleStepsStart(false, [...ROYALE_STEP_IDS]))).toBe(true);
    expect(royaleStepsFinished(royaleStepsStart(false, ['br_cache']))).toBe(false);
    // A browser that had done the five before the fight step came still
    // has that one to go.
    const five = ROYALE_STEP_IDS.filter((id) => id !== 'br_fight');
    expect(royaleStepsFinished(royaleStepsStart(false, five))).toBe(false);
  });

  it('remember what this browser did apart from the 5v5, off the wire', () => {
    const s = royaleStepsStart(
      false,
      clampSettings({ royaleStepsDone: ['br_pad', 'learn'] }).royaleStepsDone,
    );
    expect(s.done).toEqual(['br_pad']);
    for (const id of ROYALE_STEP_IDS)
      expect((STEP_IDS as readonly string[]).includes(id)).toBe(false);
  });

  it('say each step in the words of the hands on the screen', () => {
    expect(royaleStepLine('br_cache', 'mouse')).toBe(
      'Click a glowing cache or its blue arrow. Stand still beside it for 1.5 s to get gear and mana.',
    );
    // The cache's arrow walks there (ui/royale_cache_arrow.ts cacheArrowWalk),
    // and every hand is told so.
    for (const input of ['mouse', 'tap', 'thumbs'] as const)
      expect(royaleStepLine('br_cache', input)).toMatch(/blue arrow/);
    expect(royaleStepLine('br_pad', 'mouse')).toBe('Step on a launch pad to fly 50 m.');
    expect(royaleStepLine('br_dusk', 'mouse')).toBe('Stay in the light: the Dusk burns.');
    expect(royaleStepLine('br_takedown', 'mouse')).toBe(
      'Takedowns heal you and give you the next piece.',
    );
    expect(royaleStepLine('br_ult', 'mouse')).toBe('Level 6: your ultimate is ready on R.');
    expect(royaleStepLine('br_ult', 'tap')).toMatch(/tap R/);
    expect(royaleStepLine('br_ult', 'thumbs')).toMatch(/slide it to aim/);
    expect(royaleStepLine('br_pad', 'thumbs')).toMatch(/Steer/);
    expect(royaleStepLine('br_dusk', 'tap')).toBe(royaleStepLine('br_dusk', 'mouse'));
    expect(royaleStepLine('br_fight', 'mouse')).toBe(
      'Click a foe to attack. Hold Q to aim at them and release to cast.',
    );
    // The leftClickMoves setting off: the right button attacks, and the
    // card says so (it said "Click" whatever the setting).
    expect(royaleStepLine('br_fight', 'mouse', false)).toBe(
      'Right-click a foe to attack. Hold Q to aim at them and release to cast.',
    );
    expect(royaleStepLine('br_fight', 'mouse', true)).toBe(royaleStepLine('br_fight', 'mouse'));
    expect(royaleStepLine('br_cache', 'mouse', false)).toBe(royaleStepLine('br_cache', 'mouse'));
    expect(royaleStepLine('br_fight', 'tap', false)).toBe(royaleStepLine('br_fight', 'tap'));
    expect(royaleStepLine('br_fight', 'tap')).toBe(
      'Tap a foe to attack. Tap Q, then tap where to cast it.',
    );
    expect(royaleStepLine('br_fight', 'thumbs')).toBe(
      'Tap Attack near a foe. Slide Q toward them and lift to fire.',
    );
    for (const id of ROYALE_STEP_IDS) {
      for (const input of ['mouse', 'tap', 'thumbs'] as const) {
        expect(royaleStepLine(id, input)).not.toMatch(/recall|shop|tower|minion|\bB\b|\bP\b/i);
      }
    }
  });
});

describe('the low-health step', () => {
  it.each(['mouse', 'thumbs', 'tap'] as const)(
    'keeps the light and two recovery clocks clear on %s',
    (input) => {
      expect(royaleStepLine('br_low', input, false, true)).toBe(
        'Back off into the light. Second Breath heals after 3 s out of combat. Speed returns after 5 s.',
      );
    },
  );
  it('takes the card from the fight when health runs low, and leaves when it is back', () => {
    let s = run(royaleStepsStart(false, []), [at(0, { enemyNear: true })]);
    expect(s.current).toBe('br_fight');
    s = stepRoyaleSteps(s, at(1, { enemyNear: true, hpFrac: LOW_HEALTH - 0.05 }));
    expect(s.current).toBe('br_low');
    expect(royaleStepLine('br_low', 'mouse')).toBe(
      `Back off into the light. After ${OUT_OF_COMBAT_S} s out of combat you heal and run faster.`,
    );
    s = stepRoyaleSteps(s, at(3, { hpFrac: RECOVERED + 0.05 }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_low');
    // Said once: low again later, the card stays with the other steps.
    s = run(s, [at(3 + GAP_S, { hpFrac: 0.1 }), at(4 + GAP_S, { hpFrac: 0.1 })]);
    expect(s.current).not.toBe('br_low');
  });

  it('gives way to the Dusk, and does not take the card from it', () => {
    let s = run(fought(), [at(0), at(1, { hpFrac: 0.2 })]);
    expect(s.current).toBe('br_low');
    s = stepRoyaleSteps(s, at(2, { hpFrac: 0.2, outside: true }));
    expect(s.current).toBe('br_dusk');
    s = stepRoyaleSteps(s, at(3, { hpFrac: 0.15, outside: true }));
    expect(s.current).toBe('br_dusk');
  });

  it('says nothing above the line, during the drop, or for a fallen champion', () => {
    expect(stepRoyaleSteps(fought(), at(1, { hpFrac: LOW_HEALTH + 0.01 })).current).not.toBe(
      'br_low',
    );
    expect(
      stepRoyaleSteps(fought(), { ...at(1, { hpFrac: 0.1 }), sinceLanding: null }).current,
    ).toBeNull();
    expect(stepRoyaleSteps(fought(), at(1, { hpFrac: 0, dead: true })).current).toBeNull();
  });

  it('ends by itself once said, and is a step the wire knows', () => {
    let s = run(fought(), [at(0), at(1, { hpFrac: 0.2 })]);
    expect(s.current).toBe('br_low');
    s = stepRoyaleSteps(s, at(1 + SAY_S, { hpFrac: 0.2 }));
    expect(s.current).toBeNull();
    expect(stepOnWire('br_low')).toBe('br_low');
  });
});

describe('the fight step', () => {
  it('is the first card on landing, a drop-in at 4:16 counted from its own landing', () => {
    // A drop-in's first update in play is at 4:16, the drop long over: its
    // landing is then, not the drop's end.
    let l = noteLanding(NOT_LANDED, 'play', 10, 256);
    expect(sinceLanding(l, 'play', 256)).toBe(0);
    l = noteLanding(l, 'play', 10, 260);
    expect(sinceLanding(l, 'play', 260)).toBe(4);
    const s = stepRoyaleSteps(royaleStepsStart(false, []), {
      ...LANDED,
      time: 256,
      sinceLanding: sinceLanding(l, 'play', 256),
    });
    expect(s.current).toBe('br_fight');
  });

  it('counts a landing seen from the drop from the drop end', () => {
    let l = noteLanding(NOT_LANDED, 'drop', 10, 2);
    expect(sinceLanding(l, 'drop', 2)).toBeNull();
    l = noteLanding(l, 'drop', 10, 9.95);
    l = noteLanding(l, 'play', 10, 10.05);
    expect(l.at).toBe(10);
    expect(sinceLanding(l, 'play', 13)).toBe(3);
    expect(sinceLanding(NOT_LANDED, 'play', 13)).toBeNull();
  });

  it('comes before the ultimate for a drop-in landing at the level of the bot it replaced', () => {
    // A drop-in at 7:53 took a level 7 seat with R ready: the ultimate's
    // card took the landing's.
    let s = stepRoyaleSteps(
      royaleStepsStart(false, []),
      at(0, { level: 7, ultReady: true, time: 473 }),
    );
    expect(s.current).toBe('br_fight');
    s = stepRoyaleSteps(s, at(1, { level: 7, ultReady: true, fought: true, time: 474 }));
    expect(s.done).toContain('br_fight');
    s = stepRoyaleSteps(
      s,
      at(1 + GAP_S, { level: 7, ultReady: true, openedCache: true, time: 474 + GAP_S }),
    );
    expect(s.current).toBe('br_ult');
  });

  it('is done once the champion fights, and counts a fight unaided as done', () => {
    let s = run(royaleStepsStart(false, []), [at(0)]);
    expect(s.current).toBe('br_fight');
    s = stepRoyaleSteps(s, at(2, { fought: true }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_fight');
    const unaided = stepRoyaleSteps(royaleStepsStart(false, []), at(1, { fought: true }));
    expect(unaided.done).toContain('br_fight');
  });

  it('lapses with nobody near, and comes back when an enemy is', () => {
    const quiet = { openedCache: true };
    let s = run(royaleStepsStart(false, []), [at(0, quiet)]);
    expect(s.current).toBe('br_fight');
    s = run(s, [at(FIGHT_EARLY_S, quiet), at(FIGHT_EARLY_S + LAPSE_S, quiet)]);
    expect(s.current).toBeNull();
    expect(s.done).not.toContain('br_fight');
    s = stepRoyaleSteps(s, at(30, { ...quiet, enemyNear: true }));
    expect(s.current).toBe('br_fight');
    // Said long enough, it is done.
    s = stepRoyaleSteps(s, at(30 + READ_S + SAY_S, { ...quiet, enemyNear: true }));
    expect(s.current).toBeNull();
    expect(s.done).toContain('br_fight');
  });

  it('lead a quiet landing with the cache, and the fight once an enemy is near', () => {
    const quiet = { enemySeen: false };
    let s = run(royaleStepsStart(false, []), [at(0, quiet), at(1, quiet)]);
    expect(s.current).toBeNull();
    s = stepRoyaleSteps(s, at(CACHE_AFTER_S, quiet));
    expect(s.current).toBe('br_cache');
    s = run(s, [at(CACHE_AFTER_S + 1, { openedCache: true, ...quiet })]);
    expect(s.done).toContain('br_cache');
    s = stepRoyaleSteps(s, at(40, { openedCache: true, enemySeen: true, enemyNear: true }));
    expect(s.current).toBe('br_fight');
  });

  it('counts a cast, a takedown or an assist as a fight, never a fall', () => {
    const was: FightTally = { cooldowns: [0, 0, 0], takedowns: 2, assists: 1 };
    expect(foughtBetween(was, was)).toBe(false);
    expect(foughtBetween(was, { ...was, cooldowns: [0, 31.5, 0] })).toBe(true);
    expect(foughtBetween(was, { ...was, takedowns: 3 })).toBe(true);
    expect(foughtBetween(was, { ...was, assists: 2 })).toBe(true);
    // A drop-in's Arrival counts from zero, and a cooldown cut short.
    expect(foughtBetween(was, { cooldowns: [0, 0, 0], takedowns: 0, assists: 0 })).toBe(false);
    const cooling: FightTally = { ...was, cooldowns: [40, 0, 0] };
    expect(foughtBetween(cooling, { ...was, cooldowns: [30, 0, 0] })).toBe(false);
  });

  it('is heard off the wire, for the seat report', () => {
    expect(stepOnWire('br_fight')).toBe('br_fight');
  });
});

describe('the Solo Respawn guide on a late arrival', () => {
  const quiet = {
    soloOpening: true,
    level: 7,
    ultReady: true,
    enemySeen: false,
    cacheAvailable: true,
  };
  const foe = { ...quiet, enemySeen: true };

  it.each([
    { lost: WIN_CARD_S - 0.2, cache: WIN_CARD_S + CACHE_AFTER_S },
    { lost: WIN_CARD_S + 0.25, cache: WIN_CARD_S + 0.25 + GAP_S },
  ])(
    'guides a level 7 player to a cache at +$cache s after losing sight at +$lost s',
    ({ lost, cache }) => {
      // At 7:53, run the two clocks in HUD order. The first update with
      // the win card gone is one tick after the card ends.
      let card = winCardStart(true);
      let s = royaleStepsStart(false, []);
      for (let tick = 0; tick <= (cache + 1) * TICK_RATE; tick++) {
        const age = tick / TICK_RATE;
        const time = 473 + age;
        const v = at(age, {
          ...quiet,
          time,
          covered: holdsSteps(card),
          sinceLanding: stepsLanding(card, age, time),
          enemySeen: age < lost,
        });
        s = stepRoyaleSteps(s, v);
        card = stepWinCard(card, { time, landed: true, covered: false });
        const expected =
          age <= WIN_CARD_S ? null : age < lost ? 'br_fight' : age < cache ? null : 'br_cache';
        expect(royaleStepShows(s, v) ? s.current : null, `at +${age} s`).toBe(expected);
      }
      expect(s.done).toEqual([]);
    },
  );

  it('lets a returning foe take an unread cache step and waits out visibility flicker', () => {
    const cache = stepRoyaleSteps(royaleStepsStart(false, []), at(CACHE_AFTER_S, quiet));
    const fight = stepRoyaleSteps(cache, at(6, foe));
    expect(fight.current).toBe('br_fight');
    let s = fight;
    for (let i = 0; i < GAP_S * TICK_RATE; i++) {
      s = stepRoyaleSteps(s, at(7 + i / TICK_RATE, i % 2 ? foe : quiet));
      expect(s.current).toBeNull();
    }
    expect(s.done).toEqual([]);
    expect(stepRoyaleSteps(s, at(7 + GAP_S, quiet)).current).toBe('br_cache');
    expect(stepRoyaleSteps(s, at(7 + GAP_S, foe)).current).toBe('br_fight');
  });

  it('leaves a cache being opened alone and resumes the fight when it opens or is abandoned', () => {
    const opening = { ...foe, openingCache: true };
    const s = run(royaleStepsStart(false, []), [at(0, foe), at(0.5, opening), at(1, opening)]);
    expect(s.current).toBe('br_cache');
    const opened = stepRoyaleSteps(s, at(2, { ...foe, openedCache: true }));
    expect(opened.current).toBe('br_fight');
    expect(opened.done).toEqual(['br_cache']);
    const abandoned = stepRoyaleSteps(s, at(1.5, foe));
    expect(abandoned.current).toBe('br_fight');
    expect(abandoned.done).toEqual([]);
  });

  it('leaves R available without a useful first cache and yields once there is one', () => {
    const s = stepRoyaleSteps(
      royaleStepsStart(false, []),
      at(0, { ...quiet, cacheAvailable: false }),
    );
    expect(s.current).toBe('br_ult');
    expect(stepRoyaleSteps(s, at(3, quiet)).current).toBe('br_cache');
    expect(stepRoyaleSteps(s, at(3, foe)).current).toBe('br_fight');
    expect(stepRoyaleSteps(royaleStepsStart(false, ['br_cache']), at(0, quiet)).current).toBe(
      'br_ult',
    );
    for (const over of [{ openedCache: true }, { fought: true }, { soloOpening: false }]) {
      expect(
        stepRoyaleSteps(royaleStepsStart(false, []), at(0, { ...quiet, ...over })).current,
      ).toBe('br_ult');
    }
  });

  it('respects learned combat, folded and covered cards, hiding and the end of the opening', () => {
    const cache = stepRoyaleSteps(royaleStepsStart(false, []), at(2, quiet));
    expect(stepRoyaleSteps(cache, at(6, { ...foe, soloOpening: false })).current).toBe('br_cache');
    expect(run(fought(), [at(2, quiet), at(6, foe)]).current).toBe('br_cache');
    expect(stepRoyaleSteps(hideRoyaleSteps(cache), at(6, foe)).current).toBeNull();
    for (const over of [{ fold: true }, { covered: true }, { dead: true }]) {
      expect(stepRoyaleSteps(cache, at(6, { ...foe, ...over })).current).toBeNull();
    }
  });

  it('keeps low health and Dusk ahead of an arriving or departing foe even on a folded phone', () => {
    const cache = stepRoyaleSteps(royaleStepsStart(false, []), at(2, quiet));
    const low = at(6, { ...foe, hpFrac: 0.2, fold: true });
    const hurt = stepRoyaleSteps(cache, low);
    expect(hurt.current).toBe('br_low');
    expect(royaleStepShows(hurt, low)).toBe(true);
    const dusk = at(7, { ...quiet, outside: true, fold: true });
    const burning = stepRoyaleSteps(hurt, dusk);
    expect(burning.current).toBe('br_dusk');
    expect(royaleStepShows(burning, dusk)).toBe(true);
    expect(stepRoyaleSteps(burning, at(8, { ...foe, outside: true })).current).toBe('br_dusk');
  });
});

describe('when the Dusk overtakes', () => {
  // The light around [0, 80, 0], shrinking toward a cap around [-40, 80, 0].
  const closing = {
    p: 2,
    c: [0, 80, 0] as [number, number, number],
    r: 60,
    nc: [-40, 80, 0] as [number, number, number],
    nr: 30,
    sh: 1 as const,
  };
  const edge = { x: 60 - DUSK_NEAR_M + 1, y: 80, z: 0 };

  it('is near the closing edge, outside the cap it closes to', () => {
    expect(duskOvertakes(edge, closing)).toBe(true);
  });

  it('is nothing while the light holds, deep inside, or inside the next cap', () => {
    expect(duskOvertakes(edge, { ...closing, sh: 0 })).toBe(false);
    expect(duskOvertakes({ x: 10, y: 80, z: 0 }, closing)).toBe(false);
    expect(duskOvertakes({ x: 60 - DUSK_NEAR_M - 1, y: 80, z: 0 }, closing)).toBe(false);
    // Near the edge on the side the light closes toward.
    expect(duskOvertakes({ x: -55, y: 80, z: 0 }, closing)).toBe(false);
    // The last light out: no cap to close to.
    expect(duskOvertakes(edge, { p: 6, c: closing.c, r: 0, sh: 1 })).toBe(false);
  });

  it('cannot be told without a height', () => {
    expect(duskOvertakes({ x: 55, z: 0 }, closing)).toBeNull();
  });
});

describe('the first steps in a fight', () => {
  it('fold on a phone while a hit was taken in the last seconds', () => {
    expect(foldForFight(0, true)).toBe(true);
    expect(foldForFight(FIGHT_FOLD_S - 0.1, true)).toBe(true);
    expect(foldForFight(FIGHT_FOLD_S, true)).toBe(false);
    expect(foldForFight(null, true)).toBe(false);
  });

  it('never fold on a desktop, where the card stands at the side', () => {
    expect(foldForFight(0, false)).toBe(false);
    expect(foldForFight(1, false)).toBe(false);
  });

  it('start no ordinary step while folded, and hide the one up until the fold ends', () => {
    let s = run(fought(), [at(CACHE_AFTER_S, { fold: true })]);
    expect(s.current).toBeNull();
    s = run(s, [at(CACHE_AFTER_S + 1)]);
    expect(s.current).toBe('br_cache');
    expect(royaleStepShows(s, at(CACHE_AFTER_S + 1))).toBe(true);
    expect(royaleStepShows(s, at(CACHE_AFTER_S + 2, { fold: true }))).toBe(false);
  });

  it('tell a hurt champion to walk away in the middle of the fight it is losing', () => {
    const hurt = at(CACHE_AFTER_S + 1, { fold: true, hpFrac: LOW_HEALTH - 0.05 });
    const s = run(fought(), [at(CACHE_AFTER_S), hurt]);
    expect(s.current).toBe('br_low');
    expect(royaleStepShows(s, hurt)).toBe(true);
  });

  it('keep the Dusk up through a fight in it', () => {
    const burning = at(CACHE_AFTER_S, { fold: true, outside: true });
    const s = run(fought(), [burning]);
    expect(s.current).toBe('br_dusk');
    expect(royaleStepShows(s, burning)).toBe(true);
    expect(royaleStepShows(s, { ...burning, covered: true })).toBe(false);
    expect(royaleStepShows(s, { ...burning, dead: true })).toBe(false);
  });
});
