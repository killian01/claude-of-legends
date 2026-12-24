import { describe, expect, it, vi } from 'vitest';
import { buildRoyaleSnapshot } from '../server/royale_snapshot';
import { nearestEnemy, thumbAbilityTarget } from '../src/game/picking';
import { clampSettings, getSettings, updateSettings } from '../src/game/settings';
import type { HitNote } from '../src/net/combat_notes';
import { ROYALE_STEP_IDS, stepOnWire } from '../src/net/protocol';
import type { SnapRoyale } from '../src/net/royale_wire';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { basis, offset, rotate } from '../src/sim/geo';
import type { SimEvent } from '../src/sim/sim';
import { LOW_HEALTH } from '../src/ui/first_steps';
import { Hud } from '../src/ui/hud';
import {
  ATTACK_REACH,
  cacheWords,
  championComboStep,
  LINK_S,
  OPENING_LEARNED,
  OPENING_S,
  OpeningDuel,
  openingLine,
  openingTap,
  openingWords,
  teachesOpening,
} from '../src/ui/opening_duel';
import { RoyaleHud } from '../src/ui/royale_hud';
import { BurrReturn } from '../src/ui/royale_rematch';
import { NOT_LANDED, noteLanding, royaleStepsStart, sinceLanding } from '../src/ui/royale_steps';
import { winCardBox, winCardWords } from '../src/ui/royale_win_card';
import { RoyaleWinView } from '../src/ui/royale_win_view';
import type { Snap } from './royale_contract_fixture';
import { FakeRoyaleSim, near, spot } from './royale_fake';
import { HOME, planetSim } from './sphere_world';

function fight(id = 'dain', gap = 2) {
  const sim = planetSim();
  const a = sim.addChampion(0, { ...HOME }, id);
  const b = sim.addChampion(1, offset(HOME, basis(HOME).east, gap), 'sylra');
  a.abilityRanks = { Q: 1, W: 1, E: 1, R: 0 };
  a.level = 3;
  a.holding = true;
  b.holding = true;
  const guide = new OpeningDuel();
  const strike: HitNote = { targetId: b.id, amount: 20, strike: 1 };
  const q: HitNote = { targetId: b.id, amount: 30, q: 1 };
  const step = (age: number, ...hits: HitNote[]) =>
    guide.step(
      {
        units: sim.units,
        time: 326 + age,
        isVisible: () => true,
      },
      a,
      age,
      hits,
      [],
      'mouse',
    );
  return { sim, a, b, guide, step, strike, q };
}

it('gives the Solo steps the same attackable foe and landing clock as the duel', () => {
  const { sim, a, b, guide } = fight();
  const r = {
    st: 'play',
    v: 'respawn',
    de: 10,
    dusk: { p: 0 },
    opening: null as { c: number } | null,
    cw: false,
  };
  const world = {
    time: 326,
    units: sim.units,
    isVisible: () => true,
    royaleView: () => r,
  };
  const hud: RoyaleHud = Object.assign(Object.create(RoyaleHud.prototype), {
    host: {
      world,
      selfId: a.id,
      selfTeam: a.team,
      playing: true,
      root: { classList: { contains: () => false } },
    },
    endEl: null,
    opening: guide,
    landing: NOT_LANDED,
    moments: { hasFirstCache: true, sinceHit: () => null },
    win: { holdsSteps: () => false, stepsLanding: (age: number) => Math.max(0, age - 8) },
  });
  const view = () => hud.stepsView(a, false);
  expect(view()).toMatchObject({ soloOpening: true, enemySeen: true, enemyNear: true });
  world.time += 10;
  b.statuses.push({ kind: 'untargetable', until: 400 });
  expect(view()).toMatchObject({ enemySeen: false, enemyNear: false, sinceLanding: 2 });
  r.opening = { c: 1 };
  expect(view().openingCache).toBe(true);
  r.cw = true;
  expect(view().soloOpening).toBe(false);
  r.cw = false;
  world.time = 326 + OPENING_S;
  expect(view()).toMatchObject({ soloOpening: false, sinceLanding: OPENING_S - 8 });
});

describe('a combo remembered with the guide', () => {
  function seat(id: string, extra: Partial<SnapRoyale> = {}, dismissed = false) {
    const { sim, a, b, guide, strike, q } = fight(id);
    const world = {
      time: 326,
      units: sim.units,
      isVisible: () => true,
      royaleView: () => ({ st: 'play', v: 'respawn', de: 10, score: 0, ...extra }),
    };
    const royale = Object.assign(Object.create(RoyaleHud.prototype), {
      host: { world, selfId: a.id, playing: true },
      opening: guide,
      landing: NOT_LANDED,
      rematch: new BurrReturn(),
      win: { dismissed },
    });
    const sendStep = vi.fn();
    const hud: Hud = Object.assign(Object.create(Hud.prototype), {
      selfId: a.id,
      world,
      royale,
      stepsInput: 'thumbs',
      netHooks: { sendStep },
    });
    return { hud, foe: b.id, strike, q, sendStep };
  }

  it('saves a confirmed combo for the actual seat, including after another champion learned it', () => {
    const saved = getSettings();
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    try {
      updateSettings({
        stepsOff: false,
        royaleStepsDone: ['br_cache'],
        royalePick: { championId: 'korrath', skin: 0, sigils: ['riftstep', 'mend'] },
      });
      setItem.mockClear();
      for (const id of ['dain', 'ashvyn', 'dain']) {
        const { hud, foe, strike, q, sendStep } = seat(id);
        const before = getSettings().royaleStepsDone;
        expect(hud.stepOpening([strike], [])).toBeNull();
        expect(getSettings().royaleStepsDone).toEqual(before);
        expect(hud.stepOpening([q], [])).toBe(foe);
        expect(sendStep).not.toHaveBeenCalled();
      }
      expect(setItem).toHaveBeenCalledTimes(2);
      const done = [
        'br_cache',
        OPENING_LEARNED,
        championComboStep('dain'),
        championComboStep('ashvyn'),
      ];
      expect(getSettings().royaleStepsDone).toEqual(done);
      expect(JSON.parse(setItem.mock.lastCall![1]).royaleStepsDone).toEqual(done);
      expect(royaleStepsStart(false, done).done).toEqual(['br_cache']);
      updateSettings({ stepsOff: true });
      const hidden = seat('korrath');
      expect(hidden.hud.stepOpening([hidden.q, hidden.strike], [])).toBeNull();
      expect(getSettings().royaleStepsDone).toEqual(done);
      updateSettings({ stepsOff: false, royaleStepsDone: [] });
      for (const other of [
        seat('dain', {}, true),
        seat('dain', { v: 'one_life' }),
        seat('dain', { cw: { n: 16, s: 0 } }),
      ]) {
        expect(other.hud.stepOpening([other.strike, other.q], [])).toBeNull();
      }
      expect(getSettings().royaleStepsDone).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      updateSettings(saved);
    }
  });

  it('fits the entire roster beside every step and keeps the local ids off the wire', () => {
    const ids = CHAMPION_LIST.map((c) => championComboStep(c.id));
    const done = [...ROYALE_STEP_IDS, OPENING_LEARNED, ...ids];
    expect(clampSettings({ royaleStepsDone: done }).royaleStepsDone).toEqual(done);
    for (const id of ids) expect(stepOnWire(id)).toBeNull();
  });
});

describe('Dain after the opening combo', () => {
  it('updates the one hint in place when switching between keyboard and both touch modes', () => {
    const { sim, a, b, step, guide, strike, q } = fight();
    a.attackTargetId = b.id;
    expect(step(0, strike, q)).toBe(b.id);
    const world = { units: sim.units, time: 326, isVisible: () => true };
    for (const [input, text] of [
      ['mouse', 'E · Boost next hit'],
      ['thumbs', 'Tap E · Boost next hit'],
      ['tap', 'Tap E, then tap ground'],
      ['right', 'E · Boost next hit'],
    ] as const) {
      world.time += 0.25;
      expect(guide.step(world, a, world.time - 326, [], [], input)).toBeNull();
      expect(openingLine(guide.frame!)).toBe(text);
      const card = openingWords(guide.frame!);
      expect(card.lines).toEqual(['Basic attack landed', 'Q landed', text]);
      const thumbs = input === 'thumbs';
      const compact = thumbs || input === 'tap';
      const width = compact ? 640 : 1024;
      expect(winCardBox(width, compact, thumbs, card).bottom).toBeLessThanOrEqual(
        winCardBox(width, compact, thumbs, winCardWords('respawn')).bottom,
      );
    }
  });

  it('keeps quick attacks and Q on the held foe even with another champion closer', () => {
    const { sim, a, b, step, guide, strike, q } = fight('dain', 2.8);
    const closer = sim.addChampion(1, offset(HOME, basis(HOME).north, 1.5), 'ashvyn');
    sim.tick();
    const jab = a.champion!.abilities.Q;
    expect(nearestEnemy(sim, a.team, a.pos, jab.castRange)).toBe(closer);
    a.attackTargetId = b.id;
    a.cooldowns.E = 327;
    expect(step(0, strike, q)).toBe(b.id);
    for (const [age, follow] of [
      [0, 'hold'],
      [1, 'E'],
    ] as const) {
      if (age) expect(step(age)).toBeNull();
      expect(guide.frame).toMatchObject({ need: 'done', targetId: b.id, follow, qReady: false });
      expect(openingTap(sim, a, a.pos, guide.frame, 'strike', 14)).toBe(b);
      const marked = openingTap(sim, a, a.pos, guide.frame, 'q', jab.castRange);
      expect(thumbAbilityTarget(sim, a, a.pos, 'Q', jab, marked)).toBe(b.pos);
      for (const move of ['strike', 'q'] as const) {
        expect(openingTap(sim, a, a.pos, guide.frame, move, 1)).toBeNull();
      }
    }
    expect(step(2.199)).toBeNull();
    expect(guide.frame?.follow).toBe('E');
    step(2.2);
    expect(guide.frame).toBeNull();
  });

  it('offers one more jab only after another strike on the held foe, with or without E', () => {
    for (const spent of [true, false]) {
      const { sim, a, b, step, guide, strike, q } = fight();
      a.attackTargetId = b.id;
      a.cooldowns.Q = 328;
      expect(step(0, strike, q)).toBe(b.id);
      if (spent) a.cooldowns.E = 333;
      step(1.3, { ...strike, targetId: a.id }, { ...strike, amount: 0 });
      expect(guide.frame?.follow).toBe(spent ? 'hold' : 'E');
      expect(step(1.5, strike)).toBeNull();
      expect(guide.frame?.follow).toBe('hold');
      const world = {
        time: 328,
        units: sim.units,
        isVisible: () => true,
        flightRefused: () => true,
      };
      guide.step(world, a, 2, [], [], 'mouse');
      expect(guide.frame?.qReady).toBe(false);
      world.flightRefused = () => false;
      for (const [input, hint] of [
        ['mouse', 'Aim Q again'],
        ['thumbs', 'Tap Q again'],
        ['tap', 'Tap Q, then the foe'],
      ] as const) {
        world.time += 0.15;
        guide.step(world, a, world.time - 326, [], [], input);
        expect(guide.frame).toMatchObject({ need: 'done', follow: 'Q', qReady: true, hint });
      }
      a.cooldowns.Q = 334;
      expect(step(2.5)).toBeNull();
      expect(guide.frame).toBeNull();
      expect(step(3, q)).toBeNull();
      expect(guide.frame).toBeNull();
    }
  });

  it('does not extend the guide indefinitely or suggest a jab through a root', () => {
    const { a, b, step, guide, strike, q } = fight();
    a.attackTargetId = b.id;
    step(0, strike, q);
    step(1.5, strike);
    expect(guide.frame?.follow).toBe('Q');
    a.statuses.push({ kind: 'root', until: 329 });
    step(2);
    expect(guide.frame?.qReady).toBe(false);
    step(3.1);
    expect(guide.frame?.follow).toBe('Q');
    step(3.6);
    expect(guide.frame).toBeNull();
  });

  it('waits for the landing and checks melee range from the edges of both bodies', () => {
    const { sim, a, b, guide, strike, q } = fight();
    a.attackTargetId = b.id;
    const world = { units: sim.units, time: 326, selfDashEnd: 326.2, isVisible: () => true };
    const reach = a.stats.attackRange + a.radius + b.radius;
    b.pos = offset(HOME, basis(HOME).east, reach - 0.01);
    expect(guide.step(world, a, 0, [strike, q], [], 'thumbs')).toBe(b.id);
    expect(guide.frame).toMatchObject({ follow: 'hold', hint: 'Combo landed' });
    world.time = world.selfDashEnd;
    guide.step(world, a, 0.2, [], [], 'thumbs');
    expect(guide.frame?.follow).toBe('E');
    b.pos = offset(HOME, basis(HOME).east, reach + 0.01);
    world.time += 0.1;
    guide.step(world, a, 0.3, [], [], 'thumbs');
    expect(guide.frame).toMatchObject({ follow: 'hold', hint: 'Combo landed' });
  });

  it('only suggests a learned, affordable E while free to cast, and stops once spent', () => {
    const { a, b, step, guide, strike, q } = fight();
    a.attackTargetId = b.id;
    a.abilityRanks.E = 0;
    expect(step(0, q, strike)).toBe(b.id);
    expect(guide.frame?.follow).toBe('hold');
    a.abilityRanks.E = 1;
    a.mana = a.champion!.abilities.E.manaCost - 1;
    step(0.1);
    expect(guide.frame?.follow).toBe('hold');
    a.mana++;
    a.statuses.push({ kind: 'stun', until: 327 });
    step(0.2);
    expect(guide.frame?.follow).toBe('hold');
    step(1);
    expect(guide.frame?.follow).toBe('E');
    a.cooldowns.E = 334;
    step(1.1);
    expect(guide.frame).toMatchObject({ follow: 'hold', hint: 'Combo landed' });
  });

  it('keeps the target but leaves the low-health warning uncontested below 35%', () => {
    const { a, b, step, guide, strike, q } = fight();
    a.attackTargetId = b.id;
    step(0, strike, q);
    expect(guide.frame?.follow).toBe('E');
    a.hp = a.maxHp * LOW_HEALTH - 1;
    step(0.5);
    expect(guide.frame).toMatchObject({ targetId: b.id, follow: 'hold', hint: 'Combo landed' });
    expect(openingWords(guide.frame!).lines[2]).toBe('Combo landed');
    a.hp = a.maxHp * LOW_HEALTH;
    step(1);
    expect(guide.frame?.follow).toBe('E');
  });

  it.each(['switch', 'stop', 'fog', 'death', 'untargetable'])(
    'rejects stale taps and never resumes the follow-up after %s',
    (loss) => {
      const { sim, a, b, guide, step, strike, q } = fight();
      a.attackTargetId = b.id;
      step(0, strike, q);
      expect(guide.frame?.follow).toBe('E');
      if (loss === 'switch') a.attackTargetId = sim.addChampion(1, HOME, 'dain').id;
      if (loss === 'stop') a.attackTargetId = null;
      if (loss === 'death') b.dead = true;
      if (loss === 'untargetable') b.statuses.push({ kind: 'untargetable', until: 327 });
      const world = { units: sim.units, time: 326.5, isVisible: () => loss !== 'fog' };
      for (const move of ['strike', 'q'] as const) {
        expect(openingTap(world, a, a.pos, guide.frame, move, 7)).toBeNull();
      }
      guide.step(world, a, 0.5, [], [], 'thumbs');
      expect(guide.frame?.follow).toBeUndefined();
      expect(openingLine(guide.frame!)).toBe('Combo landed');
      a.attackTargetId = b.id;
      b.dead = false;
      step(1);
      expect(guide.frame?.follow).toBeUndefined();
      const visible = { ...world, time: 327, isVisible: () => true };
      expect(openingTap(visible, a, a.pos, guide.frame, 'strike', 7)).toBeNull();
    },
  );

  it('drops the follow-up on a confirmed fall even if the body is still visible', () => {
    const { sim, a, b, guide, step, strike, q } = fight();
    a.attackTargetId = b.id;
    step(0, strike, q);
    expect(guide.frame?.follow).toBe('E');
    const world = { units: sim.units, time: 326.5, isVisible: () => true };
    guide.step(world, a, 0.5, [], [{ unitId: b.id, killerId: a.id, n: 'bot' }], 'thumbs');
    expect(guide.frame?.follow).toBeUndefined();
    step(1);
    expect(guide.frame?.follow).toBeUndefined();
  });

  it('never starts from another kit, an unheld hit or a different attack order', () => {
    for (const mode of ['ashvyn', 'none', 'other']) {
      const { sim, a, b, guide, step, strike, q } = fight(mode === 'ashvyn' ? mode : 'dain');
      if (mode === 'ashvyn') a.attackTargetId = b.id;
      if (mode === 'other') a.attackTargetId = sim.addChampion(1, HOME, 'dain').id;
      expect(step(0, strike, q)).toBe(b.id);
      expect(guide.frame?.follow).toBeUndefined();
      a.attackTargetId = b.id;
      step(0.5);
      expect(guide.frame?.follow).toBeUndefined();
      expect(openingLine(guide.frame!)).toBe('Combo landed');
    }
  });
});

describe('the first exchange on the planet', () => {
  it('keeps the first thumb attack on Maera’s marked foe, unless the player chose another one', () => {
    const sim = planetSim();
    const me = sim.addChampion(0, { ...HOME }, 'maera');
    const marked = sim.addChampion(1, offset(HOME, basis(HOME).east, 9.5), 'nisk');
    const larger = sim.addChampion(1, offset(HOME, basis(HOME).north, 9.6), 'korrath');
    sim.tick();
    const guide = new OpeningDuel();
    const world = { units: sim.units, time: 326, isVisible: sim.isVisible.bind(sim) };
    guide.step(world, me, 0, [], [], 'thumbs');
    expect(guide.frame).toMatchObject({ need: 'either', targetId: marked.id, hint: 'Tap Attack' });
    // The larger body has the nearer edge even though its centre is farther.
    expect(ATTACK_REACH).toBe(14);
    expect(nearestEnemy(sim, me.team, me.pos, ATTACK_REACH)).toBe(larger);
    const tap = (selected?: number) =>
      openingTap(world, me, me.pos, guide.frame, 'strike', ATTACK_REACH, selected) ??
      nearestEnemy(sim, me.team, me.pos, ATTACK_REACH);
    expect(tap()).toBe(marked);
    expect(openingTap(world, me, me.pos, guide.frame, 'q', 9)).toBeNull();
    expect(tap(larger.id)).toBe(larger);
    sim.orderAttack(me.id, larger.id);
    expect(tap()).toBe(larger);
    guide.step(world, me, 0.1, [], [], 'thumbs');
    expect(guide.frame?.targetId).toBe(larger.id);
    expect(tap(marked.id)).toBe(marked);
    marked.dead = true;
    expect(tap(marked.id)).toBe(larger);
  });

  it('only suggests the thumb attack within its usual reach, even under Eclipse Rain', () => {
    const { sim, a, b, guide, q } = fight('ashvyn', 15);
    a.level = 6;
    a.abilityRanks.R = 1;
    sim.tick();
    expect(sim.isVisible(a.team, b.id)).toBe(false);
    expect(sim.castAbility(a.id, 'R', offset(HOME, basis(HOME).east, 10))).toBe(true);
    sim.tick();
    expect(sim.isVisible(a.team, b.id)).toBe(true);
    for (const hits of [[], [q]]) {
      guide.step(sim, a, sim.time, hits, [], 'thumbs');
      expect(guide.frame?.hint).toBe('Move closer to attack');
      expect(openingTap(sim, a, a.pos, guide.frame, 'strike', 14)).toBeNull();
      expect(nearestEnemy(sim, a.team, a.pos, 14)).toBeNull();
    }
    b.pos = offset(HOME, basis(HOME).east, 14.5);
    guide.step(sim, a, sim.time, [], [], 'thumbs');
    expect(guide.frame?.hint).toBe('Tap Attack');
    expect(nearestEnemy(sim, a.team, a.pos, 14)).toBe(b);
    expect(openingTap(sim, a, a.pos, guide.frame, 'strike', 14)).toBe(b);
  });

  it('rechecks the marked enemy at tap time and never counts a shield absorption as a hit', () => {
    const { sim, a, b, guide } = fight('korrath', 4);
    sim.tick();
    const shield = { kind: 'shield' as const, until: 5, remaining: 1000 };
    b.statuses.push(shield);
    expect(sim.castAbility(a.id, 'Q', b.pos)).toBe(true);
    const hits = Array.from({ length: 10 }, () => sim.tick())
      .flat()
      .filter((e) => e.type === 'damage' && e.sourceId === a.id) as HitNote[];
    expect(shield.remaining).toBeLessThan(1000);
    guide.step(sim, a, sim.time, hits, [], 'thumbs');
    expect(guide.frame?.need).toBe('either');
    expect(guide.connected).toBe(false);
    const tap = () => openingTap(sim, a, a.pos, guide.frame, 'strike', 14);
    expect(tap()).toBe(b);
    for (const kind of ['stealth', 'untargetable'] as const) {
      b.statuses.push({ kind, until: 1 });
      expect(tap()).toBeNull();
      b.statuses.pop();
    }
    b.pos = offset(HOME, basis(HOME).east, 13);
    sim.tick();
    expect(tap()).toBeNull();
    guide.step(sim, a, sim.time, [], [], 'thumbs');
    expect(guide.frame).toBeNull();
  });

  it('keeps the foe marked before Korrath’s cone in either hit order, unless an attack is held', () => {
    const { sim, a, b: far } = fight('korrath', 4.8);
    const close = sim.addChampion(1, offset(HOME, rotate(basis(HOME).east, 0.4, HOME), 4), 'fenn');
    close.holding = true;
    sim.tick();
    const guides = [new OpeningDuel(), new OpeningDuel()];
    for (const guide of guides) {
      guide.step(sim, a, sim.time, [], [], 'thumbs');
      expect(guide.frame).toMatchObject({ targetId: close.id, qReady: true });
    }
    expect(sim.castAbility(a.id, 'Q', close.pos)).toBe(true);
    const hits = Array.from({ length: 10 }, () => sim.tick())
      .flat()
      .filter((e) => e.type === 'damage' && e.sourceId === a.id && e.q) as HitNote[];
    expect(hits.map((e) => e.targetId)).toEqual([far.id, close.id]);
    for (const [index, guide] of guides.entries()) {
      const notes = index === 0 ? hits : [...hits].reverse();
      guide.step(sim, a, sim.time, notes, [], 'thumbs');
      expect(guide.frame).toMatchObject({ targetId: close.id, need: 'strike' });
      expect(openingTap(sim, a, a.pos, guide.frame, 'strike', 14)).toBe(close);
      expect(openingTap(sim, a, a.pos, guide.frame, 'strike', 14, far.id)).toBe(far);
    }
    sim.orderAttack(a.id, far.id);
    for (const guide of guides) {
      guide.step(sim, a, sim.time, [], [], 'thumbs');
      expect(guide.frame).toMatchObject({ targetId: far.id, need: 'strike' });
    }
  });

  it.each([
    ['mouse', 'Click to attack', 'Hold Q, aim, release'],
    ['right', 'Right-click to attack', 'Hold Q, aim, release'],
    ['thumbs', 'Tap Attack', 'Tap Q now'],
    ['tap', 'Tap foe to attack', 'Tap Q, then the foe'],
  ] as const)('teaches the active %s controls on a reachable target', (input, attack, aim) => {
    const { sim, a, b, guide, strike } = fight('dain', 10);
    const world = { units: sim.units, time: 330, isVisible: () => true };
    guide.step(world, a, 0, [], [], input);
    expect(guide.frame?.hint).toBe(attack);
    b.pos = offset(HOME, basis(HOME).east, 2);
    guide.step(world, a, 1, [strike], [], input);
    expect(guide.frame?.hint).toBe(aim);
    const words = openingWords(guide.frame!);
    expect(words.lines[1]).toContain('through');
    expect(winCardBox(640, true, true, words).bottom).toBeLessThanOrEqual(
      winCardBox(640, true, true, winCardWords('respawn')).bottom,
    );
    a.mana = 0;
    guide.step(world, a, 2, [], [], input);
    expect(guide.frame?.hint).toBe('Low mana');
  });

  it('asks nothing of a kit whose Q hits nobody', () => {
    const { sim, a, b, guide } = fight('sabran');
    expect(sim.castAbility(a.id, 'Q', b.pos)).toBe(true);
    sim.orderAttack(a.id, b.id);
    for (let i = 0; i < 40; i++) {
      const hits = sim
        .tick()
        .filter(
          (e) => e.type === 'damage' && e.sourceId === a.id && e.targetId === b.id,
        ) as HitNote[];
      expect(guide.step(sim, a, sim.time, hits, [], 'mouse')).toBeNull();
      expect(guide.frame).toBeNull();
    }
  });

  for (const champion of CHAMPION_LIST.filter((c) => teachesOpening(c.abilities.Q))) {
    it(`recognises a real Q and basic from ${champion.id} in either order`, () => {
      for (const first of ['Q', 'basic']) {
        const { sim, a, b, guide } = fight(champion.id);
        const firstMove = () =>
          first === 'Q' ? sim.castAbility(a.id, 'Q', b.pos) : sim.orderAttack(a.id, b.id);
        firstMove();
        let second = false;
        const earned: number[] = [];
        for (let i = 0; i < 100 && !earned.length; i++) {
          const hits = sim
            .tick()
            .filter(
              (e) => e.type === 'damage' && e.sourceId === a.id && e.targetId === b.id,
            ) as HitNote[];
          const target = guide.step(sim, a, sim.time, hits, [], 'mouse');
          if (target !== null) earned.push(target);
          if (!second && hits.some((h) => (first === 'Q' ? h.q : h.strike))) {
            second = true;
            if (first === 'Q') sim.orderAttack(a.id, b.id);
            else {
              // Aim beyond the foe so Dain connects while still in flight.
              const aim = champion.id === 'dain' ? offset(HOME, basis(HOME).east, 4) : b.pos;
              expect(sim.castAbility(a.id, 'Q', aim)).toBe(true);
            }
          }
        }
        expect(earned, first).toEqual([b.id]);
        expect(guide.frame?.need).toBe('done');
        if (champion.id !== 'dain') {
          expect(guide.frame?.follow).toBeUndefined();
          continue;
        }
        if (first === 'basic') {
          expect(a.activeDash).not.toBeNull();
          expect(guide.frame).toMatchObject({ follow: 'hold', hint: 'Combo landed' });
        }
        for (let i = 0; a.activeDash && i < 10; i++) sim.tick();
        guide.step(sim, a, sim.time, [], [], 'mouse');
        expect(guide.frame?.follow, first).toBe('E');
        expect(sim.castAbility(a.id, 'E', a.pos)).toBe(true);
        // The extra magic damage must land without a second attack order.
        const damage = Array.from({ length: 40 }, () => sim.tick()).flat();
        expect(damage).toContainEqual(
          expect.objectContaining({
            type: 'damage',
            sourceId: a.id,
            targetId: b.id,
            dtype: 'magic',
          }),
        );
      }
    });
  }

  it('starts on arrival, keeps the foe through a miss and only calls a usable Q', () => {
    const { sim, a, b, step, guide } = fight('dain', 10);
    const landing = noteLanding(NOT_LANDED, 'play', 10, 326);
    expect(sinceLanding(landing, 'play', 326)).toBe(0);
    step(0);
    expect(guide.frame).toMatchObject({ need: 'either', hint: 'Click to attack', qReady: false });
    expect(openingLine(guide.frame!)).toBeNull();
    a.cooldowns.Q = 328;
    b.pos = offset(HOME, basis(HOME).east, 2);
    a.attackTargetId = b.id;
    step(1, { targetId: b.id, amount: 0, q: 1 });
    expect(guide.frame).toMatchObject({ need: 'either', hint: 'Wait for Q', qReady: false });
    expect(guide.connected).toBe(false);
    step(2);
    expect(guide.frame).toMatchObject({ hint: 'Hold Q, aim, release', qReady: true });
    a.mana = 0;
    step(3);
    expect(guide.frame?.qReady).toBe(false);
    expect(guide.frame?.hint).toBe('Low mana');
    a.mana = a.maxMana;
    guide.step(
      { units: sim.units, time: 330, isVisible: () => true, flightRefused: () => true },
      a,
      4,
      [],
      [],
      'tap',
    );
    expect(guide.frame?.hint).toBe('Move past the wall');
  });

  it('keeps each foe separate, confirms once and handles a single batched snapshot', () => {
    const { a, b, sim, step, guide, strike, q } = fight();
    const c = sim.addChampion(1, offset(HOME, basis(HOME).north, 1), 'dain');
    step(0);
    expect(guide.frame?.targetId).toBe(c.id);
    a.attackTargetId = b.id;
    step(1);
    expect(guide.frame?.targetId).toBe(b.id);
    expect(step(2, strike, { ...q, targetId: c.id })).toBeNull();
    expect(guide.frame).toMatchObject({ targetId: b.id, need: 'q', left: 6 });
    expect(openingLine(guide.frame!)).toBe('Hold Q, aim, release · 6s');
    expect(step(2.5, q)).toBe(b.id);
    expect(step(3, strike, q)).toBeNull();
    step(5);
    expect(guide.frame).toBeNull();
    expect(step(6, strike, q)).toBeNull();
    const fresh = fight();
    expect(fresh.step(0, fresh.q, fresh.strike)).toBe(fresh.b.id);
  });

  it('keeps quick taps on the marked foe only for a valid second hit', () => {
    const { a, b, sim, guide, step, strike } = fight();
    const c = sim.addChampion(1, offset(HOME, basis(HOME).north, 1), 'dain');
    const world = { units: sim.units, time: 326, isVisible: () => true };
    step(0, strike);
    expect(openingTap(world, a, a.pos, guide.frame, 'q', 6)).toBe(b);
    expect(openingTap(world, a, a.pos, guide.frame, 'q', 1)).toBeNull();
    expect(openingTap(world, a, a.pos, guide.frame, 'strike', 6)).toBeNull();
    expect(
      openingTap({ ...world, isVisible: () => false }, a, a.pos, guide.frame, 'q', 6),
    ).toBeNull();
    a.attackTargetId = c.id;
    step(1);
    expect(guide.frame?.targetId).toBe(c.id);
    expect(openingTap(world, a, a.pos, guide.frame, 'q', 6)).toBeNull();
  });

  it('marks a chosen rival on return until the player commits to a different target', () => {
    const { a, b, sim, guide } = fight();
    const closer = sim.addChampion(1, offset(HOME, basis(HOME).north, 1), 'dain');
    const world = { units: sim.units, time: 326, isVisible: () => true };
    guide.step(world, a, 15, [], [], 'thumbs', b.id);
    expect(guide.frame?.targetId).toBe(b.id);
    a.attackTargetId = closer.id;
    guide.step(world, a, 16, [], [], 'thumbs', b.id);
    expect(guide.frame?.targetId).toBe(closer.id);
  });

  it('resets on expiry and keeps contact distinct from combo progress', () => {
    const { step, guide, strike, q } = fight();
    step(0, strike);
    expect(step(LINK_S + 0.1, q)).toBeNull();
    expect(guide.frame?.need).toBe('strike');
    step(29.3, q);
    expect(openingLine(guide.frame!)).toBe('Click to attack · 1s');
    expect(step(OPENING_S, strike)).toBeNull();
    expect(guide.frame).toBeNull();
    const late = fight();
    late.step(40, { targetId: late.b.id, amount: 25 });
    expect(late.guide.connected).toBe(true);
    expect(late.guide.frame).toBeNull();
  });

  it('never points at a hidden, fallen or untargetable champion and drops progress across lives', () => {
    const { a, b, sim, guide, step, strike, q } = fight();
    step(1, strike);
    guide.step({ units: sim.units, time: 328, isVisible: () => false }, a, 2, [q], [], 'tap');
    expect(guide.frame).toBeNull();
    expect(step(3, q)).toBeNull();
    b.statuses.push({ kind: 'untargetable', until: 331 });
    step(4);
    expect(guide.frame).toBeNull();
    step(5, q);
    a.dead = true;
    step(6);
    a.dead = false;
    expect(step(7, strike)).toBeNull();
    b.dead = true;
    expect(step(8, q)).toBeNull();
    expect(guide.frame).toBeNull();
  });

  it('keeps a lethal second hit when the public feed credits the player', () => {
    const { a, b, sim, guide, step, strike, q } = fight();
    a.attackTargetId = b.id;
    step(0, strike);
    b.dead = true;
    expect(
      guide.step(
        { units: sim.units, time: 327, isVisible: () => false },
        a,
        1,
        [q],
        [{ unitId: b.id, killerId: a.id, n: 'bot' }],
        'tap',
      ),
    ).toBe(b.id);
    expect(guide.frame?.follow).toBeUndefined();
    expect(openingLine(guide.frame!)).toBe('Combo landed');
  });

  it('hands off to the score line only after timeout, respecting dismissal and the Dusk', () => {
    class Element extends EventTarget {
      children: Element[] = [];
      dataset: Record<string, string> = {};
      textContent = '';
      classList = { contains: () => false, toggle: vi.fn(), remove: vi.fn() };
      setAttribute() {}
      appendChild(child: Element) {
        this.children.push(child);
        return child;
      }
      append(...children: Element[]) {
        this.children.push(...children);
      }
    }
    vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
    try {
      const snap = { v: 'respawn', st: 'play', end: 610 } as SnapRoyale;
      const quietLayer = new Element();
      const quietRoot = quietLayer as unknown as HTMLElement;
      const cacheGuide = vi.fn((): 'thumbs' | null => 'thumbs');
      const quiet = new RoyaleWinView({
        root: quietRoot,
        layer: quietRoot,
        playing: true,
        variant: 'respawn',
        cacheGuide,
      });
      const card = quietLayer.children[0]!;
      const title = card.children[0]!;
      const cue = card.children[1]!.children[2]!;
      quiet.update(snap, 40, 0, false);
      expect(title.textContent).toBe('Gear up at a cache');
      expect(cue.textContent).toContain('1.5s');
      const duel = fight();
      duel.step(0);
      quiet.update(snap, 41, 1, false, false, duel.guide.frame);
      expect(title.textContent).toBe('Opening combo');
      quiet.update({ ...snap, opening: { c: 2, since: 42, d: 3 } }, 42, 2, false);
      expect(cue.textContent).toBe('Stand still until it opens');
      for (const [extra, burning] of [
        [{}, true],
        [{ rally: 'asked' }, false],
        [{ cw: {} }, false],
      ] as const) {
        quiet.update({ ...snap, ...extra } as SnapRoyale, 43, 3, false, burning);
        expect(title.textContent).not.toContain('cache');
      }
      quiet.update(snap, 44, 4, false);
      expect(title.textContent).toContain('cache');
      cacheGuide.mockReturnValue(null);
      quiet.update(snap, 45, 5, false);
      expect(title.textContent).toBe(winCardWords('respawn').title);
      expect(card.dataset.need).toBeUndefined();
      quiet.update(snap, 48, 8, false);
      expect(quiet.holdsSteps()).toBe(false);
      for (const dismiss of [false, true]) {
        const { guide, step, strike } = fight();
        const layer = new Element();
        const root = layer as unknown as HTMLElement;
        const view = new RoyaleWinView({ root, layer: root, playing: true, variant: 'respawn' });
        step(0);
        view.update({ ...snap, score: 1 }, 0, 0, false, false, guide.frame);
        const card = layer.children[0]!;
        expect(card.children[0]?.textContent).toBe('Opening combo');
        expect(view.line.textContent).toContain('Most takedowns');
        if (dismiss) card.children[2]!.dispatchEvent(new Event('click'));
        step(9, strike);
        view.update(snap, 9, 9, false, false, guide.frame);
        expect(view.line.textContent).toContain(
          dismiss ? 'Most takedowns' : 'Hold Q, aim, release · 6s',
        );
        view.update(snap, 10, 10, false, true, guide.frame);
        expect(view.line.hidden).toBe(true);
      }
      const root = new Element() as unknown as HTMLElement;
      const learned = new RoyaleWinView({
        root,
        layer: root,
        playing: true,
        variant: 'respawn',
        learnedCombo: true,
      });
      const next = fight();
      next.step(0, next.strike);
      learned.update(snap, 0, 0, false, false, next.guide.frame);
      expect(learned.holdsSteps()).toBe(false);
      expect(learned.stepsLanding(2, 2)).toBe(2);
      expect(learned.line.textContent).toContain('Hold Q');
      const crew = new RoyaleWinView({
        root,
        layer: root,
        playing: true,
        variant: 'respawn',
        learnedCombo: true,
      });
      crew.update({ ...snap, cw: {} } as SnapRoyale, 0, 0, false);
      expect(crew.holdsSteps()).toBe(true);
      const replay = new RoyaleWinView({
        root,
        layer: root,
        playing: true,
        variant: 'respawn',
        previousScore: 3,
      });
      replay.update({ ...snap, score: 0 }, 120, 0, false);
      expect(replay.line.textContent).toBe('Beat last score · 0/4');
      replay.update({ ...snap, score: 0 }, 125, 5, false);
      expect(replay.line.textContent).toContain('Most takedowns');
      replay.update({ ...snap, score: 4 }, 135, 15, true);
      expect(replay.line.textContent).toContain('Most takedowns');
      replay.update({ ...snap, score: 4 }, 142, 22, false);
      expect(replay.line.textContent).toBe('Last score beaten');
      replay.update({ ...snap, score: 5 }, 152, 32, false);
      expect(replay.line.textContent).toContain('Most takedowns');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fits inside the old landing card, including a narrow thumb layout', () => {
    const { guide, step, strike } = fight();
    step(1, strike);
    const words = openingWords(guide.frame!);
    expect(words.lines[0]).toBe('Basic attack landed');
    for (const [width, compact, thumbs] of [
      [640, true, true],
      [640, true, false],
      [1024, false, false],
    ] as const) {
      const bottom = (w: typeof words | ReturnType<typeof winCardWords>) =>
        winCardBox(width, compact, thumbs, w).bottom;
      expect(bottom(words)).toBeLessThanOrEqual(bottom(winCardWords('respawn')));
      for (const [input, action] of [
        ['right', 'Right-click'],
        ['mouse', 'Click'],
        ['tap', 'Tap'],
        ['thumbs', 'Steer'],
      ] as const) {
        const find = cacheWords(input, false);
        expect(find.lines[0]).toContain(action);
        expect(bottom(find)).toBeLessThanOrEqual(bottom(winCardWords('respawn')));
        expect(bottom(cacheWords(input, true))).toBeLessThanOrEqual(
          bottom(winCardWords('respawn')),
        );
      }
    }
  });

  it('sends the Q flag only for the viewer’s own hit on a seen enemy in Solo Respawn', () => {
    for (const [variant, crew, expected] of [
      ['respawn', 1, true],
      ['respawn', 3, false],
      ['one_life', 1, false],
    ] as const) {
      const sim = new FakeRoyaleSim(variant, crew);
      sim.royale.stage = 'play';
      const start = spot(0, 50);
      const a = sim.addChampion(0, 'dain', start);
      const b = sim.addChampion(1, 'sylra', near(start, 3));
      const c = sim.addChampion(2, 'dain', spot(25, 50));
      const events: SimEvent[] = [
        [a, b],
        [a, c],
        [b, a],
      ].map(([from, to]) => ({
        type: 'damage',
        sourceId: from!.id,
        targetId: to!.id,
        dtype: 'physical',
        amount: 31,
        q: 1,
      }));
      const snap = buildRoyaleSnapshot(
        sim,
        { unitId: a.id, team: a.team, known: new Set(), seat: { ack: 0, ackAt: 0 } },
        events,
        { seat: () => undefined, seats: 3, people: 1, caches: false },
      ) as Snap;
      expect(snap.events.filter((e) => e.e === 'dmg')).toEqual([
        { e: 'dmg', targetId: b.id, amount: 31, ...(expected ? { q: 1 } : {}) },
        { e: 'dmg', targetId: c.id, amount: 31 },
      ]);
    }
  });
});
