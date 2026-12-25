// Drive the real keyboard handlers, presentation and practice sim without
// opening a browser or drawing a frame. A stale release can happen between
// two world ticks, including while the practice clock is paused.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPresentation } from '../src/game/boot';
import type { RenderTerrain } from '../src/render/terrain';
import { Sim } from '../src/sim/sim';

const view = vi.hoisted(() => ({
  menu: false,
  chat: false,
  preview: false,
  armed: null as string | null,
  pulse: vi.fn(),
  attackFoe: null as null | ((id: number) => void),
  target: vi.fn(),
  reticle: vi.fn(),
  groundPointAt: vi.fn(() => ({ x: 83, z: 75 })),
}));
vi.mock('../src/render/renderer', () => ({
  Renderer: class {
    domElement = Object.assign(new EventTarget(), { style: {} });
    groundPointAt = view.groundPointAt;
    projectToScreen = () => ({ x: 400, y: 200 });
    selfDrawnAt() {}
    followUnit() {}
    setViewerTeam() {}
    planetMinimap() {}
    setEdgePanGate() {}
    setAttackTarget = view.reticle;
    onSimTick() {}
    minimapView() {}
    showAimPreview() {
      view.preview = true;
    }
    hideAimPreview() {
      view.preview = false;
    }
  },
}));
vi.mock('../src/ui/hud', () => ({
  Hud: class {
    setArmedSlot(label: string | null) {
      view.armed = label;
    }
    setFoeAttack(fn: (id: number) => void) {
      view.attackFoe = fn;
    }
    setTarget = view.target;
    movedOnMap() {}
    stepOpening() {
      return null;
    }
    covers = () => ({ pauseMenu: view.menu });
    endScreenUp = () => false;
    isChatOpen = () => view.chat;
    toggleEscapeMenu() {
      view.menu = !view.menu;
    }
    openChat() {
      view.chat = true;
    }
    setLandscapeLocked() {}
    setCastTaps() {}
    setSlotClick() {}
    setLaneWalk() {}
    setRecall() {}
    setUnitEye() {}
    toast() {}
    castPulse = view.pulse;
    update() {}
    laneGuide() {}
  },
}));
vi.mock('../src/ui/minimap', () => ({
  Minimap: class {
    update() {}
    setLaneGuide() {}
  },
}));
vi.mock('../src/game/match_stage', () => ({
  buildMatchStage: () => ({ setLandscapeLocked() {} }),
}));
vi.mock('../src/ui/lane_arrow', () => ({ LaneArrow: class {}, laneArrowHalf: () => 0 }));
vi.mock('../src/ui/cursors', () => ({ defaultCursor: () => '' }));
vi.mock('../src/game/music', () => ({ startMusic: vi.fn() }));
vi.mock('../src/game/settings', () => ({ getSettings: () => ({}) }));
vi.mock('../src/game/sfx', () => ({ preloadSfx: vi.fn(), playCastSfx: vi.fn(), playSfx: vi.fn() }));

function practice(royale = false) {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { fullscreenElement: {} as object | null });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  const sim = new Sim(21);
  const self = sim.addChampion(0, { x: 75, z: 75 }, 'ashvyn');
  const target = sim.addChampion(1, { x: 83, z: 75 }, 'dain');
  self.abilityRanks.E = 1;
  self.holding = true;
  target.holding = true;
  if (royale) sim.tick(); // Build the first sight set before a marker can be clicked.
  const container = new EventTarget() as HTMLElement;
  const presentation = startPresentation(container, sim, self.id, 0, vi.fn(), {
    terrain: {} as RenderTerrain,
    ...(royale ? { royale: 'respawn' as const } : {}),
  });
  const key = (type: 'keydown' | 'keyup', key: string) =>
    win.dispatchEvent(Object.assign(new Event(type), { key }));
  const tick = () => {
    const events = sim.tick();
    presentation.onWorldTick();
    return events;
  };
  return { self, target, key, tick, win, doc };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  view.menu = view.chat = view.preview = false;
  view.attackFoe = null;
  view.armed = null;
});

describe('interrupting a held spell', () => {
  it.each([false, true])('holds a key release for the next available decision, stop=%s', (stop) => {
    const { self, key, tick } = practice();
    // Two confirmed casts, 100 ms since the first one.
    self.decisionTokens = 0.4;
    self.decisionRefillAt = 0;
    const mana = self.mana;
    key('keydown', 'e');
    key('keyup', 'e');
    expect(view.pulse.mock.calls).toEqual([['E', 'queued']]);
    tick();
    tick();
    expect(self.mana).toBe(mana);
    if (stop) key('keydown', 's');
    const events = Array.from({ length: 10 }, tick).flat();
    expect(events.filter((e) => e.type === 'contact' && e.cue === 'pin')).toHaveLength(
      stop ? 0 : 1,
    );
    expect(view.pulse.mock.calls).toEqual(
      stop
        ? [['E', 'queued']]
        : [
            ['E', 'queued'],
            ['E', 'sent'],
          ],
    );
  });

  it('orders a marked foe through the normal reticle and cancels the queued spell', () => {
    const { self, target, key, tick } = practice(true);
    self.cooldowns.E = 0.1;
    key('keydown', 'e');
    key('keyup', 'e');
    view.attackFoe!(target.id);
    expect(self.attackTargetId).toBe(target.id);
    expect(view.target).toHaveBeenCalledWith(target.id);
    expect(view.reticle).toHaveBeenCalledWith(target.id);
    for (let i = 0; i < 5; i++) tick();
    expect(self.cooldowns.E).toBe(0.1);
  });

  it('keeps the selected rival when a held walk key is released and yields to a fresh walk', () => {
    const { self, target, key } = practice(true);
    key('keydown', 'ArrowUp');
    expect(view.groundPointAt).toHaveBeenCalledOnce();
    view.attackFoe!(target.id);
    expect(self.attackTargetId).toBe(target.id);
    key('keyup', 'ArrowUp');
    expect(self.attackTargetId).toBe(target.id);
    key('keydown', 'ArrowRight');
    expect(self.attackTargetId).toBeNull();
  });

  it('ignores a covered, untargetable or stale foe marker', () => {
    const { self, target } = practice(true);
    view.menu = true;
    view.attackFoe!(target.id);
    view.menu = false;
    target.statuses.push({ kind: 'untargetable', until: 1 });
    view.attackFoe!(target.id);
    target.statuses = [];
    target.dead = true;
    view.attackFoe!(target.id);
    expect(self.attackTargetId).toBeNull();
    expect(view.target).not.toHaveBeenCalled();
  });

  it.each(['Escape', 'resume before release', 'fullscreen exit', 'Stop', 'chat', 'blur', 'death'])(
    'disarms the key on %s and accepts the next fresh press',
    (reason) => {
      const { self, key, tick, win, doc } = practice();
      const mana = self.mana;
      key('keydown', 'e');
      expect(view.preview).toBe(true);
      expect(view.armed).toBe('E');
      if (reason === 'Stop') key('keydown', 's');
      else if (reason === 'chat') key('keydown', 'Enter');
      else if (reason === 'blur') win.dispatchEvent(new Event('blur'));
      else if (reason === 'death') {
        self.dead = true;
        self.respawnAt = 5;
        tick();
        self.dead = false;
      } else if (reason === 'fullscreen exit') {
        doc.fullscreenElement = null;
        doc.dispatchEvent(new Event('fullscreenchange'));
        expect(view.menu).toBe(true);
      } else {
        key('keydown', 'Escape');
        expect(view.menu).toBe(true);
        if (reason === 'resume before release') key('keydown', 'Escape');
      }
      expect(view.preview).toBe(false);
      expect(view.armed).toBeNull();
      key('keyup', 'e');
      expect(self.mana).toBe(mana);
      expect(self.cooldowns.E ?? 0).toBe(0);
      if (view.menu) key('keydown', 'Escape');
      view.chat = false;
      key('keydown', 'e');
      key('keyup', 'e');
      expect(self.mana).toBe(mana - 45);
      expect(view.armed).toBeNull();
      const events = Array.from({ length: 10 }, tick).flat();
      expect(events.filter((e) => e.type === 'contact' && e.cue === 'pin')).toHaveLength(1);
    },
  );

  it('discards the release without picking the ground when the HUD opened the menu', () => {
    const { self, key } = practice();
    key('keydown', 'e');
    view.menu = true;
    key('keyup', 'e');
    expect(view.groundPointAt).toHaveBeenCalledTimes(1);
    expect(view.preview).toBe(false);
    expect(self.cooldowns.E ?? 0).toBe(0);
  });

  it.each(['Escape', 's', 'none'])('checks the buffered release with interruption %s', (stop) => {
    const { self, key, tick } = practice();
    self.cooldowns.E = 0.1;
    key('keydown', 'e');
    key('keyup', 'e');
    if (stop !== 'none') key('keydown', stop);
    if (view.menu) key('keydown', 'Escape');
    const events = Array.from({ length: 10 }, tick).flat();
    expect(events.filter((e) => e.type === 'contact' && e.cue === 'pin')).toHaveLength(
      stop === 'none' ? 1 : 0,
    );
    if (stop !== 'none') expect(self.cooldowns.E).toBe(0.1);
  });
});
