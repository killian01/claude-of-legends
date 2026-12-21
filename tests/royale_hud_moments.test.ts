import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoyaleView } from '../src/net/royale_wire';
import { setRoyaleProjector } from '../src/render/royale_cues';
import type { Vec3 } from '../src/sim/geo';
import type { OpeningFrame } from '../src/ui/opening_duel';
import { RoyaleHudMoments } from '../src/ui/royale_hud_moments';
import { planetSim, sph } from './sphere_world';

// Drive the real HUD's frame and pointer listeners independently of snapshots.
class ElementStub extends EventTarget {
  className = '';
  private classes = new Set<string>();
  classList = {
    contains: (c: string) => this.className.split(' ').includes(c) || this.classes.has(c),
    add: (c: string) => this.classes.add(c),
    toggle: (c: string, on: boolean) => (on ? this.classes.add(c) : this.classes.delete(c)),
  };
  dataset: Record<string, string> = {};
  style = {};
  offsetWidth = 115;
  hidden = false;
  title = '';
  textContent = '';
  parentElement?: ElementStub;
  firstElementChild?: ElementStub;
  lastElementChild?: ElementStub;
  append(a: ElementStub, b: ElementStub) {
    this.firstElementChild = a;
    this.lastElementChild = b;
  }
  appendChild(child: ElementStub) {
    child.parentElement = this;
    return child;
  }
  remove() {
    this.parentElement = undefined;
  }
  querySelector = () => null;
  querySelectorAll = () => [];
  press() {
    const down = new Event('pointerdown', { cancelable: true });
    this.dispatchEvent(down);
    return down.defaultPrevented;
  }
}

function mount(compact = false) {
  const nodes: ElementStub[] = [];
  vi.stubGlobal('document', {
    head: new ElementStub(),
    createElement() {
      const el = new ElementStub();
      nodes.push(el);
      return el;
    },
  });
  vi.stubGlobal('getComputedStyle', () => ({}));
  let paint: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    paint = cb;
    return 1;
  });
  const stage = document.createElement('div');
  const root = stage.appendChild(document.createElement('div'));
  root.className = compact ? 'hud compact' : 'hud';
  const sim = planetSim();
  sim.time = 16;
  const self = sim.addChampion(0, sph(0, 80, 12), 'dain');
  const carrier = sim.addChampion(1, sph(0, 80, 0), 'vesk');
  const other = sim.addChampion(1, sph(0, 80, 9), 'korrath');
  const r: RoyaleView = {
    st: 'play',
    v: 'respawn',
    de: 10,
    end: 610,
    alive: 3,
    people: 1,
    caches: [],
    bu: { i: carrier.id, u: 70, at: [0, 80, 0] },
    dusk: { p: 0, c: [0, 80, 0], r: 160, sh: 0, pe: 300, b: 0 },
  };
  const visible = vi.fn<(_team: number, id: number) => boolean>(() => true);
  const attack = vi.fn();
  const walkTo = vi.fn();
  const rival = vi.fn<() => number | null>(() => carrier.id);
  const opening = vi.fn<() => OpeningFrame | null>(() => null);
  const fought = vi.fn(() => true);
  const p = { x: 400, y: -100, behind: false };
  setRoyaleProjector({
    view: () => (compact ? { width: 844, height: 390 } : { width: 1280, height: 720 }),
    self: () => self.pos as Vec3,
    project: () => p,
    bearing: () => 0,
  });
  const hud = new RoyaleHudMoments({
    root,
    world: Object.assign(sim, { royaleView: () => r, isVisible: visible }),
    selfId: self.id,
    selfTeam: 0,
    variant: 'respawn',
    feed: document.createElement('div'),
    notice: vi.fn(),
    announce: vi.fn(),
    victimName: () => '',
    killerName: () => '',
    botOf: () => false,
    crackRing: vi.fn(),
    attack,
    walkTo,
    rival,
    opening,
    fought,
  });
  const frame = () => paint(performance.now());
  const arrow = (kind: string) => nodes.find((e) => e.parentElement && e.dataset.kind === kind);
  const tag = () => nodes.find((e) => e.classList.contains('br-foe-tag') && !e.hidden);
  frame();
  return {
    hud,
    root,
    self,
    carrier,
    other,
    r,
    sim,
    visible,
    rival,
    opening,
    fought,
    attack,
    walkTo,
    frame,
    arrow,
    tag,
    p,
  };
}

afterEach(() => {
  setRoyaleProjector(null);
  vi.unstubAllGlobals();
});

describe('the held target during the opening', () => {
  it.each([false, true])('leaves the target free for E and the next Q, compact=%s', (compact) => {
    const m = mount(compact);
    m.rival.mockReturnValue(null);
    m.fought.mockReturnValue(false);
    m.p.y = 175;
    m.frame();
    const tag = m.tag()!;
    expect(tag.textContent).toBe(compact ? 'Foe: tap to attack' : 'Foe: click to attack');
    m.self.attackTargetId = m.other.id;
    expect(tag.press()).toBe(false);
    for (const [follow, hint] of [
      ['E', 'Tap E · Boost next hit'],
      ['hold', 'Combo landed'],
      ['Q', compact ? 'Tap Q again' : 'Aim Q again'],
    ] as const) {
      m.opening.mockReturnValue({
        targetId: m.other.id,
        need: 'done',
        follow,
        qReady: follow === 'Q',
        hint,
        left: 0,
      });
      m.frame();
      expect(m.tag()!.textContent).toBe(follow === 'Q' ? hint : 'Target');
      expect(tag.title).toBe('');
      expect(tag.classList.contains('walks')).toBe(false);
      expect(tag.press()).toBe(false);
    }
    // The target vanishes between paints. The other foe is still visible.
    m.visible.mockImplementation((_team, id) => id !== m.other.id);
    m.frame();
    expect(m.tag()).toBeUndefined();
    m.visible.mockReturnValue(true);
    m.self.attackTargetId = m.carrier.id;
    m.frame();
    expect(m.tag()).toBeUndefined();
    expect(m.attack).not.toHaveBeenCalled();
  });

  it('disarms the ordinary edge before paint for the first Q and during the combo follow-up', () => {
    const m = mount(true);
    m.rival.mockReturnValue(null);
    m.fought.mockReturnValue(false);
    m.frame();
    const arrow = m.arrow('foe')!;
    const targetId = m.other.id;
    expect(arrow.classList.contains('walks')).toBe(true);
    m.opening.mockReturnValue({
      targetId: m.carrier.id,
      need: 'strike',
      hint: 'Tap Attack',
      qReady: false,
      left: 3,
    });
    expect(arrow.press()).toBe(false);
    m.opening.mockReturnValue({ targetId, need: 'q', hint: 'Tap Q now', qReady: true, left: 2 });
    expect(arrow.press()).toBe(false);
    m.frame();
    expect(arrow.classList.contains('walks')).toBe(false);
    m.visible.mockImplementation((_team, id) => id !== targetId);
    m.frame();
    expect(m.arrow('foe')).toBeUndefined();
    m.visible.mockReturnValue(true);
    m.self.attackTargetId = targetId;
    m.opening.mockReturnValue({
      targetId,
      need: 'done',
      follow: 'hold',
      hint: 'Combo landed',
      qReady: false,
      left: 0,
    });
    m.frame();
    expect(m.arrow('foe')!.press()).toBe(false);
    expect(m.arrow('foe')!.classList.contains('walks')).toBe(false);
    m.self.attackTargetId = null;
    m.opening.mockReturnValue(null);
    m.fought.mockReturnValue(true);
    m.frame();
    expect(m.arrow('foe')).toBeUndefined();
    expect(m.attack).not.toHaveBeenCalled();
  });

  it('lets an armed spell pass through the cache and rival until aim ends', () => {
    const m = mount(true);
    m.r.caches.push([9, 0, 80, 0, 0]);
    m.frame();
    const cache = m.arrow('cache')!;
    expect(cache.parentElement?.parentElement).toBe(m.root.parentElement);
    m.root.classList.add('aiming-spell');
    expect(cache.press()).toBe(false);
    expect(m.arrow('rival')!.press()).toBe(false);
    m.frame();
    expect(cache.press()).toBe(false);
    expect(m.walkTo).not.toHaveBeenCalled();
    expect(m.attack).not.toHaveBeenCalled();
    m.root.classList.toggle('aiming-spell', false);
    expect(cache.press()).toBe(true);
    expect(m.walkTo).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 80, z: 0 });
  });
});

describe('the chosen rival after returning', () => {
  it('retains the rival badge while held, then restores the attack after release', () => {
    const m = mount();
    const targetId = m.carrier.id;
    m.self.attackTargetId = targetId;
    m.opening.mockReturnValue({
      targetId,
      need: 'done',
      follow: 'E',
      hint: 'E · Boost next hit',
      qReady: false,
      left: 0,
    });
    expect(m.arrow('rival')!.press()).toBe(false);
    m.frame();
    expect(m.arrow('rival')).toBeUndefined();
    expect(m.arrow('burr')!.classList.contains('walks')).toBe(false);
    m.p.y = 175;
    m.frame();
    const tag = m.tag()!;
    expect(tag.classList.contains('rival')).toBe(true);
    expect(tag.textContent).toBe('Rival · 2×');
    expect(tag.press()).toBe(false);
    m.self.attackTargetId = null;
    m.opening.mockReturnValue(null);
    m.frame();
    expect(tag.textContent).toBe('Attack · 2× score');
    expect(tag.press()).toBe(true);
    expect(m.attack).toHaveBeenCalledExactlyOnceWith(targetId);
  });

  it.each([false, true])(
    'keeps one working attack target across the camera edge, compact=%s',
    (compact) => {
      const m = mount(compact);
      const edge = m.arrow('rival')!;
      expect(m.hud.arrowCount).toBe(1);
      expect(edge.classList.contains('walks')).toBe(true);
      expect(edge.lastElementChild?.textContent).toBe('Attack 12 m · 0:54');
      expect(edge.press()).toBe(true);
      expect(m.attack).toHaveBeenCalledExactlyOnceWith(m.carrier.id);
      m.p.y = 175;
      m.frame();
      expect(m.hud.arrowCount).toBe(0);
      const tag = m.tag()!;
      expect(tag.textContent).toBe('Attack · 2× score');
      edge.press();
      tag.press();
      expect(m.attack.mock.calls).toEqual([[m.carrier.id], [m.carrier.id]]);
      m.root.classList.add('aiming-spell');
      tag.press();
      m.frame();
      tag.press();
      expect(m.attack).toHaveBeenCalledTimes(2);
    },
  );

  it('removes the action in fog, while aiming, or until a fallen carrier returns', () => {
    const m = mount(true);
    const edge = m.arrow('rival')!;
    m.visible.mockReturnValue(false);
    edge.press();
    m.frame();
    const passive = m.arrow('burr')!;
    expect(passive.lastElementChild?.textContent).toBe('12 m · 0:54');
    expect(passive.classList.contains('walks')).toBe(false);
    m.visible.mockReturnValue(true);
    passive.press();
    m.frame();
    edge.press();
    const active = m.arrow('rival')!;
    m.root.classList.add('aiming-spell');
    active.press();
    m.frame();
    expect(m.arrow('rival')).toBeUndefined();
    expect(m.arrow('burr')).toBeDefined();
    m.root.classList.toggle('aiming-spell', false);
    m.carrier.dead = true;
    delete m.r.bu!.at;
    m.frame();
    expect(m.hud.arrowCount).toBe(0);
    m.carrier.dead = false;
    m.r.bu!.at = [0, 80, 0];
    m.frame();
    expect(m.attack).not.toHaveBeenCalled();
    m.arrow('rival')!.press();
    expect(m.attack).toHaveBeenCalledExactlyOnceWith(m.carrier.id);
  });

  it('never sends a stale press to a new foe, even before the next paint', () => {
    const m = mount();
    const original = m.arrow('rival')!;
    m.rival.mockReturnValue(null);
    original.press();
    m.rival.mockReturnValue(m.carrier.id);
    m.sim.time = 71;
    original.press();
    m.sim.time = 16;
    m.self.attackTargetId = m.other.id;
    original.press();
    m.self.attackTargetId = null;
    m.carrier.statuses.push({ kind: 'untargetable', until: 20 });
    original.press();
    m.carrier.statuses.length = 0;
    m.r.bu!.u++;
    original.press();
    m.r.bu!.i = m.other.id;
    original.press();
    m.rival.mockReturnValue(null);
    m.fought.mockReturnValue(false);
    m.frame();
    original.press();
    expect(m.attack).not.toHaveBeenCalled();
    m.arrow('foe')!.press();
    expect(m.attack).toHaveBeenCalledExactlyOnceWith(m.other.id);
  });

  it('lets a ready follow-up Q take over before the next frame and at the rival’s feet', () => {
    const m = mount(true);
    m.opening.mockReturnValue({
      targetId: m.carrier.id,
      need: 'q',
      qReady: true,
      hint: 'Tap Q now',
      left: 2,
    });
    m.arrow('rival')!.press();
    m.frame();
    expect(m.arrow('rival')).toBeUndefined();
    expect(m.arrow('burr')).toBeDefined();
    m.p.y = 175;
    m.frame();
    expect(m.tag()!.textContent).toBe('Tap Q now');
    m.tag()!.press();
    expect(m.attack).not.toHaveBeenCalled();
  });
});
