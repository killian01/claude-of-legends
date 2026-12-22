import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SnapRoyale } from '../src/net/royale_wire';
import { RoyaleHudGrafts } from '../src/ui/royale_hud_grafts';
import { RoyaleWinView } from '../src/ui/royale_win_view';

class Element extends EventTarget {
  children: Element[] = [];
  textContent = '';
  hidden = false;
  dataset = {};
  style = { setProperty() {}, getPropertyValue: () => '' };
  private classes = new Set<string>();
  classList = {
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, on: boolean) =>
      on ? this.classes.add(name) : this.classes.delete(name),
    remove: (name: string) => this.classes.delete(name),
  };
  setAttribute() {}
  appendChild(child: Element) {
    this.children.push(child);
    return child;
  }
  append(...children: Element[]) {
    this.children.push(...children);
  }
  replaceChildren() {
    this.children = [];
  }
  click() {
    expect(this.hidden).toBe(false);
    this.dispatchEvent(new Event('click'));
  }
}

const meeting = { at: { x: 0, y: 80, z: 0 }, until: 80 };
const solo = {
  st: 'play',
  v: 'respawn',
  end: 610,
  people: 2,
  offer: { g: 'bough', u: 10, c: ['hunters_eye', 'last_rush', 'second_breath'] },
} as SnapRoyale;

function mount(compact = false) {
  vi.stubGlobal('document', {
    head: new Element(),
    createElement: () => new Element(),
    querySelector: () => null,
  });
  const layer = new Element();
  const root = layer as unknown as HTMLElement;
  root.classList.toggle('compact', compact);
  const pick = vi.fn();
  const win = new RoyaleWinView({
    root,
    layer: root,
    playing: true,
    variant: 'respawn',
    learnedCombo: true,
    rally: {
      seek: vi.fn(),
      walk: vi.fn(),
      attack: vi.fn(),
      position: () => ({ x: 80, y: 0, z: 0 }),
    },
  });
  const cards = new RoyaleHudGrafts({
    root,
    layer: root,
    pick,
    notice: vi.fn(),
    offersHidden: () => win.rally!.offersHidden,
  });
  const chip = layer.children.at(-2)!;
  const row = win.rally!.row as unknown as Element;
  // Match RoyaleHud's order. Opening the cards hides the entire duel row.
  function update(age: number, patch: Partial<SnapRoyale>, dead = false, returning = false) {
    const r = { ...solo, ...patch };
    cards.update(r, 10 + age, null, null, returning ? 0 : age, dead);
    win.update(r, 10 + age, age, dead);
    return row.hidden ? null : row.children[0]!.textContent;
  }
  return { cards, chip, pick, update, row, rally: win.rally!, line: win.line };
}

afterEach(() => vi.unstubAllGlobals());

describe('the Solo duel row and the Graft cards', () => {
  it('keeps the original drop and non-Solo rules and protects a meeting already underway', () => {
    const { cards, update } = mount();
    for (const extra of [
      { st: 'drop' },
      { cw: { n: 16, s: 0 } },
      { tf: { cs: [1, 3], pl: 2 } },
      { v: 'one_life' },
    ] satisfies Partial<SnapRoyale>[]) {
      cards.update({ ...solo, rally: 'asked', ...extra }, 30, null, null, 20);
      expect(cards.isOpen()).toBe(true);
    }
    expect(update(11, { rally: meeting })).toContain('Walk to duel');
    expect(update(12, { rally: meeting })).toContain('Walk to duel');
    expect(cards.isOpen()).toBe(false);
  });

  it.each([true, false])('keeps a truthful count between offers, compact=%s', (compact) => {
    const { update, line } = mount(compact);
    expect(update(3, { people: 2 })).toBeNull();
    expect(line.textContent).toBe('1 human rival · 9:57 left');
    expect(update(4, { people: 3 })).toBeNull();
    expect(line.textContent).toBe('2 human rivals · 9:56 left');
    expect(update(5, { rally: 'open' })).toContain('Human here · Offer duel');
    expect(line.hidden).toBe(true);
    expect(update(6, { rally: 'asked' })).toContain('Accept');
    expect(update(7, { people: 1 })).toBeNull();
    expect(line.hidden).toBe(false);
    expect(line.textContent).not.toContain('human');
    expect(line.textContent).toContain('9:53');
  });

  it('lets a public offer wait, then keeps every action visible through the desktop reveal', () => {
    const { cards, chip, pick, update } = mount();
    expect(update(11, { rally: 'open' })).toContain('Human here · Offer duel');
    expect(update(12, { rally: 'open' })).toBeNull();
    expect(cards.isOpen()).toBe(true);
    expect(update(13, { rally: 'asked' })).toContain('Accept');
    expect(update(14, { rally: 'waiting' })).toContain('Cancel');
    expect(update(15, { rally: meeting })).toContain('Walk to duel');
    expect(update(16, { rally: { ...meeting, rival: 7 } })).toContain('Attack duel rival');
    expect(chip.hidden).toBe(false);
    expect(cards.pick(0)).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    update(70, { rally: meeting });
    expect(cards.isOpen()).toBe(true);
  });

  it.each([false, true])(
    'yields once per hand and respects a second look, compact=%s',
    (compact) => {
      const { cards, chip, pick, update } = mount(compact);
      update(1, {});
      chip.click();
      expect(update(2, { rally: 'open' })).toBeNull();
      expect(cards.isOpen()).toBe(true);
      expect(update(3, { rally: 'open', rallyLink: 7 })).toContain('Duel via invite');
      chip.click();
      for (const [age, patch] of [
        [4, { rally: 'asked', rallyLink: 7 }],
        [5, { rally: 'waiting', rallyLink: 7 }],
        [6, { rally: meeting, rallyLink: 7 }],
        [7, {}],
        [8, { rally: 'asked', rallyLink: 99 }],
        [13, { rally: 'asked' }],
      ] as const) {
        expect(update(age, patch)).toBeNull();
        expect(cards.isOpen()).toBe(true);
      }
      expect(cards.pick(1)).toBe(true);
      expect(pick).toHaveBeenCalledExactlyOnceWith(1, '0:1000:hunters_eye,last_rush,second_breath');
    },
  );

  it('honors the local opt-out and makes room after restoring offers', () => {
    const { cards, update, row, rally } = mount();
    expect(update(9, { rally: 'open' })).toContain('Human here · Offer duel');
    row.children[1]!.click();
    expect(update(13, { rally: 'asked' })).toBeNull();
    expect(cards.isOpen()).toBe(true);
    rally.restoreOffers();
    expect(update(14, { rally: 'asked' })).toContain('Accept');
    expect(cards.isOpen()).toBe(false);
  });

  it.each([false, true])(
    'clears only the death-screen preview on return, compact=%s',
    (compact) => {
      const { cards, chip, update } = mount(compact);
      update(30, {}, true);
      chip.click();
      update(31, {}, true);
      expect(cards.isOpen()).toBe(true);
      update(35, {}, false, true);
      expect(cards.isOpen()).toBe(false);
      chip.click();
      update(36, {}, false, true);
      expect(cards.isOpen()).toBe(true);
    },
  );
});
