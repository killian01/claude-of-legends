// The HUD hands these slot events to touch.ts in stage pixels. Drive the
// real controls, presentation and sim with a fixed camera and no WebGL.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPresentation } from '../src/game/boot';
import { type CastTouch, TouchGestures } from '../src/game/touch';
import type { RenderTerrain } from '../src/render/terrain';
import { basis, offset } from '../src/sim/geo';
import { Sim } from '../src/sim/sim';
import type { Vec2 } from '../src/sim/types';
import type { OpeningFrame } from '../src/ui/opening_duel';
import { HOME, planetSim } from './sphere_world';

const view = vi.hoisted(() => ({
  touch: null as CastTouch | null,
  taps: null as { sigil(slot: number): void } | null,
  menu: false,
  armed: null as string | null,
  opening: null as OpeningFrame | null,
  pick: null as null | ((id: number) => void),
  project: (x: number, y: number): Vec2 | null => ({ x, z: y }),
}));
vi.mock('../src/render/renderer', () => ({
  Renderer: class {
    domElement = Object.assign(new EventTarget(), { style: {} });
    groundPointAt = (x: number, y: number) => view.project(x, y);
    followUnit() {}
    setViewerTeam() {}
    planetMinimap() {}
    setEdgePanGate() {}
    selfDrawnAt() {}
    setAimWorld() {}
    showAimPreview() {}
    hideAimPreview() {}
    clearPointerHint() {}
    setAttackTarget() {}
  },
}));
vi.mock('../src/ui/hud', () => ({
  Hud: class {
    setFoeAttack(fn: (id: number) => void) {
      view.pick = fn;
    }
    setTarget() {}
    toast() {}
    get openingFrame() {
      return view.opening;
    }
    setArmedSlot(label: string | null) {
      view.armed = label;
    }
    covers = () => ({ pauseMenu: view.menu });
    endScreenUp = () => false;
    isChatOpen = () => false;
    toggleEscapeMenu() {
      view.menu = !view.menu;
    }
    setCastTouch(touch: CastTouch) {
      view.touch = touch;
    }
    setLandscapeLocked() {}
    setCastTaps(taps: { sigil(slot: number): void }) {
      view.taps = taps;
    }
    setSlotClick() {}
    setLaneWalk() {}
    setRecall() {}
    setUnitEye() {}
    castPulse() {}
  },
}));
vi.mock('../src/game/match_stage', () => ({
  buildMatchStage: () => ({ setLandscapeLocked() {} }),
  stageSizeOf: () => ({ width: 800, height: 400 }),
}));
vi.mock('../src/game/settings', () => ({
  getSettings: () => ({ touchScheme: 'thumbs', moveRingMatches: 3 }),
}));
vi.mock('../src/ui/minimap', () => ({ Minimap: class {} }));
vi.mock('../src/ui/lane_arrow', () => ({ LaneArrow: class {}, laneArrowHalf: () => 0 }));
vi.mock('../src/ui/cursors', () => ({ defaultCursor: () => '' }));
vi.mock('../src/ui/thumb_stick_view', () => ({ buildThumbStickView: () => null }));
vi.mock('../src/ui/touch_bar', () => ({ buildTouchBar: () => null }));
vi.mock('../src/game/music', () => ({ startMusic: vi.fn() }));
vi.mock('../src/game/sfx', () => ({ preloadSfx: vi.fn(), playCastSfx: vi.fn(), playSfx: vi.fn() }));

function practice(sphere = false, duel = false) {
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) }),
  );
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('requestAnimationFrame', () => 1);
  const sim = sphere ? planetSim() : new Sim(21);
  const from = sphere ? { ...HOME } : { x: 75, z: 75 };
  const { north, east } = basis(from);
  const self = sim.addChampion(0, from, duel ? 'dain' : 'ashvyn');
  const target = sim.addChampion(1, offset(from, north, 8), 'dain');
  self.holding = target.holding = true;
  self.abilityRanks.E = 1;
  sim.tick();
  // Center of the stage over the caster, up for north, right for east.
  view.project = (x, y) => {
    if (x === 400 && y === 200) return from;
    return offset(from, x === 400 ? north : east, 2);
  };
  const container = new EventTarget() as HTMLElement;
  const presentation = startPresentation(container, sim, self.id, 0, vi.fn(), {
    terrain: {} as RenderTerrain,
    ...(duel ? { royale: 'respawn' as const } : {}),
  });
  const hits = () =>
    Array.from({ length: 10 }, () => sim.tick())
      .flat()
      .filter((e) => e.type === 'contact' && e.cue === 'pin' && e.targetId === target.id);
  return { sim, self, target, touch: view.touch!, presentation, hits };
}

afterEach(() => {
  vi.unstubAllGlobals();
  view.menu = false;
  view.touch = null;
  view.opening = null;
  view.pick = null;
  view.armed = null;
});

describe('the last point of a thumb cast', () => {
  it('keeps a deliberately selected duel rival for taps even after the guide ends', () => {
    const { sim, self, target, touch } = practice(true, true);
    const { north, east } = basis(self.pos);
    target.pos = offset(self.pos, north, 3.5);
    const closer = sim.addChampion(1, offset(self.pos, east, 1.8), 'ashvyn');
    closer.holding = true;
    self.abilityRanks.Q = 1;
    sim.tick();
    const duel = { at: HOME, until: sim.time + 30, rival: target.id };
    Object.assign(sim, { royaleView: () => ({ rally: duel }) });
    const attack = vi.spyOn(sim, 'orderAttack').mockImplementation(() => {});
    const cast = vi.spyOn(sim, 'castAbility').mockReturnValue(false);
    const tap = () => {
      touch.abilityDown('Q', 600, 300);
      touch.abilityUp('Q', 600, 300);
      touch.attack();
    };
    // Sharing a spot is not an attack order.
    tap();
    expect(attack).toHaveBeenLastCalledWith(self.id, closer.id);
    expect(cast).toHaveBeenLastCalledWith(self.id, 'Q', closer.pos);
    view.pick!(target.id);
    tap();
    expect(cast).toHaveBeenLastCalledWith(self.id, 'Q', target.pos);
    expect(attack).toHaveBeenLastCalledWith(self.id, target.id);
    duel.until = sim.time;
    tap();
    expect(cast).toHaveBeenLastCalledWith(self.id, 'Q', closer.pos);
    expect(attack).toHaveBeenLastCalledWith(self.id, closer.id);
  });

  it.each(['stop', 'switch'])('drops the old mark before the server sees a local %s', (change) => {
    const { sim, self, target, touch } = practice(true, true);
    const { north, east } = basis(self.pos);
    target.pos = offset(self.pos, north, 2.7);
    const closer = sim.addChampion(1, offset(self.pos, east, 1.6), 'ashvyn');
    closer.holding = true;
    self.abilityRanks.Q = 1;
    sim.tick();
    view.pick!(target.id);
    view.opening = {
      targetId: target.id,
      need: 'done',
      qReady: true,
      follow: 'Q',
      hint: 'Tap Q again',
      left: 0,
    };
    // Keep an old authoritative snapshot while new orders are in flight.
    const attack = vi.spyOn(sim, 'orderAttack').mockImplementation(() => {});
    vi.spyOn(sim, 'orderStop').mockImplementation(() => {});
    const cast = vi.spyOn(sim, 'castAbility').mockReturnValue(false);
    const tap = () => {
      touch.abilityDown('Q', 600, 300);
      touch.abilityUp('Q', 600, 300);
      touch.attack();
    };
    tap();
    expect(attack).toHaveBeenLastCalledWith(self.id, target.id);
    expect(cast).toHaveBeenLastCalledWith(self.id, 'Q', target.pos);
    if (change === 'stop') window.dispatchEvent(Object.assign(new Event('keydown'), { key: 's' }));
    else view.pick!(closer.id);
    expect(self.attackTargetId).toBe(target.id);
    tap();
    expect(cast).toHaveBeenLastCalledWith(self.id, 'Q', closer.pos);
    expect(attack).toHaveBeenLastCalledWith(self.id, closer.id);
  });

  it.each([false, true])('fires a flick even with no move event, sphere=%s', (sphere) => {
    const { self, touch, hits } = practice(sphere);
    const mana = self.mana;
    touch.abilityDown('E', 600, 300);
    touch.abilityUp('E', 600, 230);
    expect(self.mana).toBe(mana - 45);
    expect(hits()).toHaveLength(1);
  });

  it('pins the opponent at release, even after aiming east', () => {
    const { touch, hits } = practice();
    touch.abilityDown('E', 600, 300);
    touch.abilityMove('E', 670, 300);
    expect(view.armed).toBe('E');
    touch.abilityUp('E', 600, 230);
    expect(view.armed).toBeNull();
    expect(hits()).toHaveLength(1);
  });

  it('uses the final direction and distance of Riftstep', () => {
    const { self, touch } = practice();
    const expected = offset(self.pos, basis(self.pos).north, 5.5 / 2);
    touch.sigilDown(0, 600, 300);
    touch.sigilMove(0, 670, 300);
    touch.sigilUp(0, 600, 258);
    expect(self.pos).toEqual(expected);
  });

  it('cancels a slide back onto its slot and still quick-casts a new tap', () => {
    const { self, touch, hits } = practice();
    touch.abilityDown('E', 600, 300);
    touch.abilityMove('E', 670, 300);
    expect(view.armed).toBe('E');
    touch.abilityUp('E', 602, 300);
    expect(view.armed).toBeNull();
    expect(self.cooldowns.E ?? 0).toBe(0);
    touch.abilityDown('E', 600, 300);
    touch.abilityUp('E', 600, 300);
    expect(hits()).toHaveLength(1);
  });

  it('never falls back to the preview or a quick cast if the lift has no ground', () => {
    const { self, touch } = practice();
    touch.abilityDown('E', 600, 300);
    touch.abilityMove('E', 600, 230);
    touch.sigilDown(0, 700, 300);
    touch.sigilMove(0, 770, 300);
    view.project = () => null;
    touch.abilityUp('E', 670, 300);
    touch.sigilUp(0, 700, 230);
    expect(self.cooldowns.E ?? 0).toBe(0);
    expect(self.sigilCooldowns[0]).toBe(0);
  });

  it('ignores a trailing move and release from a canceled pointer', () => {
    const { self, touch } = practice();
    touch.abilityDown('E', 600, 300);
    touch.abilityCancel('E');
    touch.abilityMove('E', 600, 230);
    touch.abilityUp('E', 600, 230);
    expect(self.cooldowns.E ?? 0).toBe(0);
  });

  it('forgets captured touches across a pause, even if lifted after resume', () => {
    const { self, touch, presentation, hits } = practice();
    touch.abilityDown('E', 600, 300);
    touch.sigilDown(0, 700, 300);
    presentation.toggleEscapeMenu();
    presentation.toggleEscapeMenu();
    touch.abilityUp('E', 600, 300);
    touch.sigilUp(0, 700, 230);
    expect(self.cooldowns.E ?? 0).toBe(0);
    expect(self.sigilCooldowns[0]).toBe(0);
    touch.abilityDown('E', 600, 300);
    touch.abilityUp('E', 600, 230);
    expect(hits()).toHaveLength(1);
  });

  it('drops the pending ground tap when a two-step cast is disarmed', () => {
    const gestures = new TouchGestures();
    gestures.setArmed(true);
    gestures.down(1, 200, 200);
    gestures.setArmed(false);
    expect(gestures.up(1, 200, 200)).toBeNull();
    gestures.down(2, 200, 200);
    expect(gestures.up(2, 200, 200)?.kind).toBe('tap');
  });
});

describe('a tap on a sigil', () => {
  it('casts one with nothing to aim at once, and arms the others', () => {
    const { sim, self } = practice();
    self.sigils = ['stillward', 'riftstep'];
    const cast = vi.spyOn(sim, 'castSigil');
    view.taps!.sigil(1);
    expect(cast).not.toHaveBeenCalled();
    view.taps!.sigil(0);
    expect(cast).toHaveBeenCalledWith(self.id, 0, self.pos);
    expect(self.sigilCooldowns[0]).toBeGreaterThan(sim.time);
  });
});
