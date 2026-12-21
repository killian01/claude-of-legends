import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoyaleView } from '../src/net/royale_wire';
import { BURR_S } from '../src/sim/royale/burr';
import { RESPAWN_S } from '../src/sim/royale/types';
import { Sim } from '../src/sim/sim';
import { DT } from '../src/sim/types';
import type { OpeningFrame } from '../src/ui/opening_duel';
import { BurrReturn } from '../src/ui/royale_rematch';
import { RoyaleWinView } from '../src/ui/royale_win_view';

class Element extends EventTarget {
  children: Element[] = [];
  textContent = '';
  hidden = false;
  disabled = false;
  dataset = {};
  flags = new Set<string>();
  classList = { contains: (s: string) => this.flags.has(s), toggle: () => {}, remove: () => {} };
  setAttribute() {}
  appendChild(child: Element) {
    this.children.push(child);
    return child;
  }
  append(...children: Element[]) {
    this.children.push(...children);
  }
}

function mount(selected: boolean, compact = false, firstGameFall?: number) {
  vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
  const sim = new Sim(3);
  const a = sim.addChampion(0, { x: 0, z: 0 }, 'dain');
  const b = sim.addChampion(1, { x: 12, z: 0 }, 'vesk');
  a.pos = { x: 0, y: 80, z: 0 };
  b.pos = { x: 12, y: 79, z: 0 };
  const fall = 10 + (firstGameFall ?? 10);
  const r = {
    st: 'play',
    v: 'respawn',
    people: 1,
    alive: 50,
    score: 0,
    end: 610,
    de: 10,
    caches: [[2, 3, 80, 0, 0]],
    bu: { i: b.id, u: fall + BURR_S, at: [12, 79, 0] },
    dusk: { p: 0, c: [0, 80, 0], r: 160, sh: 0, pe: 300, b: 0 },
  } as RoyaleView;
  const walk = vi.fn();
  const pickDrop = vi.fn();
  const visible = vi.fn(() => false);
  const world = { time: 19, units: sim.units, royaleView: () => r, isVisible: visible, pickDrop };
  const root = document.createElement('div');
  const flags = (root as unknown as Element).flags;
  if (compact) flags.add('compact');
  const back = new BurrReturn();
  const hud = new RoyaleWinView({
    root,
    layer: root,
    variant: 'respawn',
    playing: true,
    learnedCombo: firstGameFall === undefined,
    returning: { world, selfId: a.id, selected: (r) => back.selected(r), walk },
    rally: {
      seek: vi.fn(),
      position: () => a.pos,
      walk: vi.fn(),
      invite: vi.fn(),
      canInvite: () => true,
    },
  });
  const update = (
    t: number,
    covered = false,
    burning = false,
    frame: OpeningFrame | null = null,
  ) => {
    world.time = t;
    hud.returning!.observe(r, t, a.dead);
    hud.update(r, t, t - 10, covered || a.dead, burning, frame);
  };
  const row = hud.returning!.row as unknown as Element;
  const button = row.children[0]!;
  const press = () => button.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0 }));
  const release = () => button.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
  update(10);
  update(fall - DT);
  expect(row.hidden).toBe(true);
  a.dead = true;
  a.respawnAt = fall + RESPAWN_S;
  update(fall + 1);
  const before = back.offer(world, a.id, true);
  expect(before?.phase).toBe('ready');
  if (selected) {
    expect(back.choose(world, a.id, true, b.id)).toBe(true);
    r.bk = [12, 79, 0];
  }
  expect(row.hidden).toBe(true);
  return {
    a,
    b,
    r,
    back,
    world,
    flags,
    visible,
    pickDrop,
    hud,
    row,
    button,
    press,
    release,
    walk,
    update,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('one voluntary move after the first actual return', () => {
  it.each([true, false])(
    'keeps the first crest behind the walk and pauses it behind the cards, compact=%s',
    (compact) => {
      const m = mount(false, compact);
      const back = m.a.respawnAt;
      m.r.score = 1;
      m.hud.earnCrest({ championId: 'dain', count: 1 });
      m.update(back - 1);
      m.a.dead = false;
      m.update(back);
      m.update(back + 5);
      expect(m.row.hidden).toBe(false);
      const t = back + 5 + DT;
      const crest = 'Dain crest · Prism 1/3';
      m.update(t);
      expect(m.hud.line.textContent).toBe(crest);
      expect(m.hud.line.hidden).toBe(false);
      m.flags.add('br-cards-open');
      m.update(t + 1);
      m.update(t + 7);
      m.flags.delete('br-cards-open');
      m.update(t + 8);
      expect(m.hud.line.textContent).toBe(crest);
      m.update(t + 10.9);
      expect(m.hud.line.textContent).toBe(crest);
      m.update(t + 11.1);
      expect(m.hud.line.textContent).toBe('Reach 2 · 1/2');
    },
  );

  it.each([true, false])(
    'keeps the first return available after just two seconds of play, selected=%s',
    (selected) => {
      const m = mount(selected, false, 2);
      const back = m.a.respawnAt;
      m.a.dead = false;
      m.update(back);
      expect(m.row.hidden).toBe(false);
      m.update(back + 1);
      expect(m.button.textContent).toContain(selected ? 'pink mark' : 'cache');
      m.press();
      m.release();
      expect(m.walk).toHaveBeenCalledOnce();
      m.update(back + 2);
      expect(m.row.hidden).toBe(true);
    },
  );

  it.each([5, 9])(
    'defers a score earned under the death screen after %s seconds of play',
    (fall) => {
      const m = mount(false, true, fall);
      const back = m.a.respawnAt;
      m.r.score = 1;
      m.update(back - 1);
      m.a.dead = false;
      m.update(back);
      expect(m.row.hidden).toBe(false);
      m.update(back + 5);
      expect(m.row.hidden).toBe(false);
      const goal = 'Reach 2 · 1/2';
      const seen = (t: number) => {
        m.update(t);
        return !m.hud.line.hidden && m.hud.line.textContent === goal;
      };
      let t = back + DT + 5;
      while (t < back + 10 && !seen(t)) t += DT;
      expect(m.row.hidden).toBe(true);
      expect(t).toBeLessThan(back + 10);
      expect(seen(t + 3.95)).toBe(true);
      expect(seen(t + 4.05)).toBe(false);
    },
  );

  it('lets an opening combo or a linked invitation preempt a return even with the card still up', () => {
    const m = mount(false, true, 2);
    m.a.dead = false;
    const back = m.a.respawnAt;
    m.update(back);
    expect(m.row.hidden).toBe(false);
    m.press();
    m.update(back + 1, false, false, {
      need: 'q',
      targetId: m.b.id,
      qReady: true,
      hint: 'Tap Q now',
      left: 3,
    });
    expect(m.row.hidden).toBe(true);
    m.r.rally = 'open';
    m.r.rallyLink = 1;
    m.update(back + 2);
    expect(m.row.hidden).toBe(true);
    expect(m.hud.rally!.row.hidden).toBe(false);
    delete m.r.rallyLink;
    m.update(back + 3);
    expect(m.row.hidden).toBe(false);
    m.release();
    expect(m.walk).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'walks once to the private mark with no hidden attack, compact=%s',
    (compact) => {
      const m = mount(true, compact);
      delete m.r.bu!.at;
      expect(m.back.offer(m.world, m.a.id, true)).toMatchObject({ phase: 'set', down: true });
      m.r.bu!.at = [12, 79, 0];
      m.a.dead = false;
      m.update(25.05);
      expect(m.row.hidden).toBe(false);
      expect(m.button.textContent).toBe('Walk to pink mark · 12m');
      expect(m.hud.rally!.row.hidden).toBe(true);
      expect(m.walk).not.toHaveBeenCalled();
      m.press();
      m.release();
      m.update(26);
      expect(m.row.hidden).toBe(true);
      m.press();
      m.release();
      expect(m.walk).toHaveBeenCalledExactlyOnceWith({ x: 12, y: 79, z: 0 });
      expect(m.pickDrop).toHaveBeenCalledOnce();
    },
  );

  it('lets a nearby cache replace the passive invite until the player chooses or five seconds pass', () => {
    const m = mount(false);
    m.a.dead = false;
    m.update(25);
    expect(m.row.hidden).toBe(false);
    expect(m.button.textContent).toBe('Walk to cache · 3m');
    m.press();
    m.r.caches = [];
    m.release();
    expect(m.walk).not.toHaveBeenCalled();
    m.r.caches = [[3, 3, 80, 0, 0]];
    m.update(26);
    m.button.dispatchEvent(new Event('click'));
    expect(m.walk).toHaveBeenCalledExactlyOnceWith({ x: 3, y: 80, z: 0 });
    m.update(26.5);
    expect(m.hud.rally!.row.hidden).toBe(false);
    expect(m.pickDrop).not.toHaveBeenCalled();
  });

  it('cancels a press across a threat, a changed session, a menu, aiming or an invitation', () => {
    const m = mount(true);
    m.a.dead = false;
    m.update(25);
    m.press();
    m.visible.mockReturnValue(true);
    m.update(25.1);
    expect(m.row.hidden).toBe(true);
    m.visible.mockReturnValue(false);
    m.update(25.2);
    m.release();
    m.press();
    m.flags.add('aiming-spell');
    m.release();
    m.flags.clear();
    m.press();
    m.update(25.5, true);
    m.update(26);
    m.release();
    m.press();
    m.r.rally = 'asked';
    m.update(26.1);
    expect(m.row.hidden).toBe(true);
    expect(m.hud.rally!.row.hidden).toBe(false);
    m.release();
    delete m.r.rally;
    m.update(26.2);
    m.press();
    m.r.graftSession = 1;
    m.release();
    expect(m.walk).not.toHaveBeenCalled();
  });

  it('offers no movement on a cache already in reach, in danger or on a later life', () => {
    const m = mount(false);
    m.a.dead = false;
    m.r.caches = [[1, 1, 80, 0, 0]];
    m.update(25);
    expect(m.row.hidden).toBe(true);
    m.r.caches = [[1, 4, 80, 0, 0]];
    m.update(26, false, true);
    expect(m.row.hidden).toBe(true);
    m.update(29);
    expect(m.row.hidden).toBe(false);
    m.press();
    m.update(30.05);
    m.release();
    expect(m.row.hidden).toBe(true);
    m.a.dead = true;
    m.update(31);
    m.a.dead = false;
    m.update(36);
    expect(m.row.hidden).toBe(true);
    expect(m.walk).not.toHaveBeenCalled();
  });
});
