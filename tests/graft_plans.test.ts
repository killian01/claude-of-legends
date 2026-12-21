import { afterEach, describe, expect, it, vi } from 'vitest';
import { royaleSimOf } from '../server/royale_build';
import { buildRoyaleSnapshot } from '../server/royale_snapshot';
import { type InputHandlers, setupInput } from '../src/game/input';
import { ClientWorld } from '../src/net/client_world';
import { graftOfferKey } from '../src/net/graft_choice';
import type { ClientMsg } from '../src/net/protocol';
import { applySimCommand } from '../src/net/replay';
import type { SnapRoyale } from '../src/net/royale_wire';
import type { Renderer } from '../src/render/renderer';
import { GRAFT_LIST } from '../src/sim/content/grafts';
import { GRADE_HINTS, graftCards, graftNotice, graftPreview } from '../src/ui/royale_grafts';
import { RoyaleHudGrafts } from '../src/ui/royale_hud_grafts';
import { COMPACT_NOTE_MAX_W_PX, compactNoteWidth } from '../src/ui/royale_layout';
import { landed, type Snap } from './royale_contract_fixture';

// Just the elements the HUD creates, with real button listeners.
class Element extends EventTarget {
  children: Element[] = [];
  textContent = '';
  hidden = false;
  style = { setProperty: vi.fn(), getPropertyValue: () => '' };
  classList = { contains: (_name: string) => false, toggle: vi.fn(), remove: vi.fn() };
  appendChild(child: Element) {
    this.children.push(child);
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

function mount(compact: boolean, pick: (i: number, offer: string) => void) {
  vi.stubGlobal('document', {
    head: new Element(),
    createElement: () => new Element(),
    querySelector: () => null,
  });
  const layer = new Element();
  layer.classList.contains = (name) => compact && name === 'compact';
  const root = layer as unknown as HTMLElement;
  const notice = vi.fn();
  const hud = new RoyaleHudGrafts({ root, layer: root, pick, notice });
  const box = layer.children[0]!;
  const chip = layer.children[1]!;
  return {
    hud,
    layer,
    notice,
    box,
    chip,
    reminder: layer.children[2]!,
    row: box.children[1]!,
    later: box.children[2]!,
  };
}

function keyboard(hud: RoyaleHudGrafts) {
  vi.stubGlobal('window', new EventTarget());
  const onDrinkSlot = vi.fn();
  const handlers: Partial<InputHandlers> = {
    isTyping: () => false,
    isMenuOpen: () => false,
    onPickCard: (i) => hud.pick(i),
    onDrinkSlot,
  };
  const detach = setupInput(
    { domElement: new EventTarget() } as Renderer,
    handlers as InputHandlers,
  );
  const press = (key: string) => window.dispatchEvent(Object.assign(new Event('keydown'), { key }));
  return { press, onDrinkSlot, detach };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the opening Graft', () => {
  const solo = {
    v: 'respawn',
    st: 'play',
    gr: ['stoneblood'],
    offer: { g: 'bough', u: 10.05, c: ['hunters_eye', 'last_rush', 'second_breath'] },
  } as SnapRoyale;
  it('only previews options that are actually offered', () => {
    expect(graftPreview(['hunters_eye', 'last_rush'])).toBe('Damage or speed');
    expect(graftPreview(['second_breath', 'bloodsap'])).toBe('Heal on kill or rest');
    expect(graftPreview(['bloodsap', 'last_rush'])).toBe('Healing or speed');
    expect(graftPreview(['stoneblood', 'dusksap', 'last_rush'])).toBeNull();
  });

  it('uses the folded button for a choice, then a short unclickable reminder after confirmation', () => {
    const pick = vi.fn();
    const { hud, chip, reminder, row } = mount(true, pick);
    hud.update(solo, 11, null, null, 1);
    expect(chip.children.map((c) => c.textContent)).toEqual(['Pick a power', 'Damage or healing']);
    expect(reminder.hidden).toBe(true);
    chip.click();
    row.children[2]!.click();
    expect(pick).toHaveBeenCalledExactlyOnceWith(2, '1:1005:hunters_eye,last_rush,second_breath');
    hud.update(solo, 11.1, null, null, 1.1);
    expect(reminder.hidden).toBe(true);
    const accepted = { ...solo, offer: undefined, gr: ['stoneblood', 'second_breath'] };
    hud.update(accepted, 12, null, null, 2);
    expect(chip.hidden).toBe(true);
    expect(reminder.hidden).toBe(false);
    expect(reminder.children.map((c) => c.textContent)).toEqual([
      'Second Breath',
      'Rest 3s in light to heal',
    ]);
    hud.update(accepted, 24, null, null, 14);
    expect(reminder.hidden).toBe(true);
  });

  it('rejects a stale button and allows deliberate retry after a missing response', () => {
    const pick = vi.fn();
    const { hud, row } = mount(false, pick);
    hud.update(solo, 30, null, null, 20);
    const old = row.children[1]!;
    const next = { ...solo, offer: { ...solo.offer!, u: 31 } };
    hud.update(next, 31, null, null, 21);
    old.click();
    expect(pick).not.toHaveBeenCalled();
    expect(hud.pick(0)).toBe(true);
    hud.update(next, 31.5, null, null, 21.5);
    expect(hud.pick(0)).toBe(false);
    hud.update(next, 34, null, null, 24);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(hud.pick(1)).toBe(true);
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('does not claim a matching choice from a bot over a reconnect', () => {
    const { hud, reminder, notice } = mount(false, vi.fn());
    hud.update(solo, 30, null, null, 20);
    expect(hud.pick(0)).toBe(true);
    const rejoin = {
      ...solo,
      graftSession: 1,
      offer: undefined,
      gr: ['stoneblood', 'hunters_eye'],
    };
    hud.update(rejoin, 31, null, null, 21);
    expect(reminder.hidden).toBe(true);
    expect(notice).not.toHaveBeenCalled();
  });

  it('gives each Bough a move in the existing grade line and a short reminder', () => {
    for (const { id, name, grade } of GRAFT_LIST) {
      const card = graftCards({ g: grade, c: [id, 'keen_edge', 'quick_sap'], u: 1 }, null)[0]!;
      if (grade !== 'bough') {
        expect(card.hint).toBe(GRADE_HINTS[grade]);
        continue;
      }
      expect(card.hint).not.toBe(GRADE_HINTS.bough);
      expect(card.hint.length).toBeLessThanOrEqual(GRADE_HINTS.bough.length);
      expect(card.text.length).toBeLessThanOrEqual(56);
      expect(graftNotice(id)).toBe(`${name} · ${card.hint}`);
      expect(compactNoteWidth(graftNotice(id))).toBeLessThanOrEqual(COMPACT_NOTE_MAX_W_PX);
    }
  });

  it.each([
    ['hunters_eye', 'Strike first', '+12% damage to champions above 70% health'],
    ['bloodsap', 'Finish a foe', 'A kill heals up to 45% of max health.'],
    ['second_breath', 'Back off', 'In light, heal 6%/s after 3s out of combat.'],
    ['last_rush', 'Chase or flee', 'Drop below 30% HP. +40% speed for 3s, once per 30s.'],
  ])('pairs the move with the effect of %s', (id, hint, text) => {
    const c = graftCards({ g: 'bough', c: [id, 'stoneblood', 'giantfell'], u: 1 }, null);
    expect(c[0]).toMatchObject({ hint, text });
  });

  it.each(['phone', 'desktop'])('keeps Grace after a real %s choice past its floor', (device) => {
    const { sim, unitIds } = landed();
    const id = unitIds[0]!;
    const team = sim.units.get(id)!.team;
    sim.pickGraft(id, 0); // The bot already picked its drop card.
    sim.beginArrival(id);
    const arrival = sim.time;
    const floor = sim.graceFloor(id)!;
    expect(floor).toBeGreaterThan(arrival);
    while (sim.time <= floor) sim.tick();
    const viewer = { unitId: id, team, known: new Set<number>(), seat: { ack: 0, ackAt: 0 } };
    const snap = () =>
      (
        buildRoyaleSnapshot(royaleSimOf(sim), viewer, [], {
          seat: () => undefined,
          seats: 4,
          people: 1,
          caches: false,
        }) as Snap
      ).royale!;
    const send = vi.fn((msg: ClientMsg) => applySimCommand(sim, team, id, msg));
    const world = new ClientWorld(send, sim.map);
    const { hud, box, chip, row, notice } = mount(device === 'phone', (i, key) =>
      world.pickGraft(id, i, key),
    );
    const update = (r: SnapRoyale) => hud.update(r, sim.time, null, null, sim.time - arrival);
    const r = snap();
    update(r);
    expect(box.hidden).toBe(true);
    chip.click();
    update(r);
    expect(box.hidden).toBe(false);
    expect(send).not.toHaveBeenCalled();
    const card = graftCards(r.offer!, null)[1]!;
    expect(row.children[1]!.children[2]!.textContent).toBe(`Bough · ${card.hint}`);
    if (device === 'phone') {
      row.children[1]!.click();
    } else {
      const { press, onDrinkSlot, detach } = keyboard(hud);
      press('2');
      detach();
      expect(onDrinkSlot).not.toHaveBeenCalled();
    }
    update(r); // A frame with the old offer still in flight.
    expect(hud.isOpen()).toBe(false);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      t: 'graft',
      pick: 1,
      offer: graftOfferKey(r.offer!.c, r.offer!.u, r.gr?.length ?? 0),
    });
    sim.tick();
    expect(sim.royale!.arriving.has(id)).toBe(true);
    expect(sim.units.get(id)!.grafts.at(-1)).toBe(card.id);
    update(snap());
    expect(notice).toHaveBeenCalledExactlyOnceWith(graftNotice(card.id));
  });

  it.each(['landing', 'fight', 'respawn', 'phone', 'short', 'Later'])(
    'ignores keys 1 to 3 while folded for %s, then accepts a visible choice',
    (reason) => {
      const pick = vi.fn();
      const { hud, layer, box, chip, later } = mount(reason === 'phone', pick);
      if (reason === 'short') layer.classList.contains = (name) => name === 'short';
      const { press, detach } = keyboard(hud);
      const r = {
        st: reason === 'Later' ? 'drop' : 'play',
        offer: { g: 'bough', c: ['hunters_eye', 'second_breath', 'last_rush'], u: 1 },
      } as SnapRoyale;
      const update = () =>
        hud.update(
          r,
          20,
          null,
          reason === 'fight' ? 0 : null,
          reason === 'landing' ? 0 : 20,
          reason === 'respawn',
        );
      update();
      if (reason === 'Later') {
        later.click();
        press('1'); // Even before the next snapshot.
        update();
      }
      expect(box.hidden).toBe(true);
      for (const key of ['1', '2', '3']) press(key);
      expect(pick).not.toHaveBeenCalled();
      expect(hud.isOpen()).toBe(false);
      chip.click();
      expect(box.hidden).toBe(false);
      update();
      expect(hud.isOpen()).toBe(true);
      press('3');
      press('1');
      expect(pick).toHaveBeenCalledExactlyOnceWith(2, expect.any(String));
      detach();
    },
  );

  it('only accepts an exposed card when the HUD is visible and the pause menu is closed', () => {
    const pick = vi.fn();
    const { hud, layer, box } = mount(false, pick);
    const r = {
      st: 'drop',
      offer: { g: 'bough', c: ['hunters_eye', 'second_breath', 'last_rush'], u: 1 },
    } as SnapRoyale;
    hud.update(r, 1, null, null, null);
    expect(box.hidden).toBe(false);
    layer.hidden = true;
    expect(hud.pick(0)).toBe(false);
    layer.hidden = false;
    layer.classList.contains = (name) => name === 'overlay-open';
    expect(hud.pick(1)).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    layer.classList.contains = () => false;
    expect(hud.pick(0)).toBe(true);
    expect(pick).toHaveBeenCalledExactlyOnceWith(0, expect.any(String));
  });

  it('folds a manual preview at the first hit and keeps the offer available', () => {
    const pick = vi.fn();
    const { hud, chip, box, later } = mount(false, pick);
    const r = {
      st: 'play',
      offer: { g: 'bough', c: ['hunters_eye', 'second_breath', 'last_rush'], u: 1 },
    } as SnapRoyale;
    const update = (age: number, hit: number | null) => hud.update(r, age, null, hit, age);
    update(0, null);
    chip.click();
    update(1, null);
    expect(box.hidden).toBe(false);
    update(2, 0);
    expect(box.hidden).toBe(true);
    chip.click();
    update(3, 1);
    expect(box.hidden).toBe(false);
    later.click();
    update(20, 18);
    expect(box.hidden).toBe(true);
    expect(chip.hidden).toBe(false);
    expect(pick).not.toHaveBeenCalled();
  });
});
