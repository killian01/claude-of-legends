// Click the real RoyaleHud arrow while steering. Use a fixed camera, a
// minimal outer HUD and an open sphere to drive the handlers without WebGL.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPresentation } from '../src/game/boot';
import type { RoyaleView } from '../src/net/royale_wire';
import { setRoyaleProjector } from '../src/render/royale_cues';
import type { RenderTerrain } from '../src/render/terrain';
import { basis, dist, offset, type Vec3 } from '../src/sim/geo';
import { stepCaches } from '../src/sim/royale/caches';
import { CACHE_OPEN_S, CACHE_REACH_M, type CacheState } from '../src/sim/royale/types';
import { TICK_RATE } from '../src/sim/types';
import { RoyaleHud } from '../src/ui/royale_hud';
import { HOME, planetSim } from './sphere_world';

const view = vi.hoisted(() => ({
  walk: null as null | ((p: Vec3) => void),
  flash: vi.fn(),
}));
vi.mock('../src/render/renderer', () => ({
  Renderer: class {
    domElement = Object.assign(new EventTarget(), { style: {}, setPointerCapture() {} });
    flashMarker = view.flash;
    projectToScreen = () => ({ x: 400, y: 200 });
    groundPointAt = (x: number) => offset(HOME, basis(HOME).east, (x - 400) / 10);
    followUnit() {}
    setViewerTeam() {}
    planetMinimap() {}
    setEdgePanGate() {}
    setAttackTarget() {}
    selfDrawnAt() {}
    recenterCamera() {}
    render() {}
  },
}));
vi.mock('../src/ui/hud', () => ({
  Hud: class {
    covers = () => ({ pauseMenu: false });
    endScreenUp = () => false;
    isChatOpen = () => false;
    setLaneWalk(fn: (p: Vec3) => void) {
      view.walk = fn;
    }
    setLandscapeLocked() {}
    setCastTouch() {}
    setCastTaps() {}
    setSlotClick() {}
    setFoeAttack() {}
    setRecall() {}
    setUnitEye() {}
    movedOnMap() {}
  },
}));
vi.mock('../src/game/match_stage', () => ({
  buildMatchStage: () => ({ setLandscapeLocked() {} }),
  stageSizeOf: () => ({ width: 800, height: 400 }),
  pointOnStage: (_el: Element, x: number, y: number) => ({ x, y }),
}));
vi.mock('../src/game/settings', () => ({
  getSettings: () => ({ touchScheme: 'thumbs', moveRingMatches: 3 }),
}));
vi.mock('../src/ui/minimap', () => ({ Minimap: class {} }));
vi.mock('../src/ui/lane_arrow', () => ({ laneArrowHalf: () => 0 }));
vi.mock('../src/ui/cursors', () => ({ defaultCursor: () => '' }));
vi.mock('../src/ui/thumb_stick_view', () => ({ buildThumbStickView: () => null }));
vi.mock('../src/ui/touch_bar', async (load) => ({
  ...(await load<typeof import('../src/ui/touch_bar')>()),
  buildTouchBar: () => null,
}));
vi.mock('../src/game/music', () => ({ startMusic: vi.fn() }));
vi.mock('../src/game/sfx', () => ({ preloadSfx: vi.fn() }));

class NodeStub extends EventTarget {
  dataset: Record<string, string> = {};
  classList = { add() {}, contains: () => false };
  style = {};
  offsetWidth = 65;
  firstElementChild?: NodeStub;
  lastElementChild?: NodeStub;
  append(first: NodeStub, second: NodeStub) {
    this.firstElementChild = first;
    this.lastElementChild = second;
  }
  appendChild(child: NodeStub) {
    Object.assign(child, { parentElement: this });
    return child;
  }
  prepend() {}
  remove() {}
  setAttribute() {}
  querySelector = () => null;
  querySelectorAll = () => [];
}

function mount(touch: boolean) {
  const nodes: NodeStub[] = [];
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      head: new NodeStub(),
      createElement() {
        const el = new NodeStub();
        nodes.push(el);
        return el;
      },
    }),
  );
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { matchMedia: () => ({ matches: touch }) }),
  );
  vi.stubGlobal('getComputedStyle', () => ({}));
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  const frame = (ms = 16) => {
    now += ms;
    for (const [n, cb] of [...frames]) {
      frames.delete(n);
      cb(now);
    }
  };
  const point = offset(HOME, basis(HOME).north, 12);
  if (point.y === undefined) throw new Error('Expected a point on the sphere');
  const at: Vec3 = { ...point, y: point.y };
  const snap = {
    st: 'play',
    v: 'respawn',
    dusk: { p: 0 },
    caches: [[1, at.x, at.y, at.z, 0]],
  } as RoyaleView;
  const world = Object.assign(planetSim(), { royaleView: () => snap });
  const self = world.addChampion(0, { ...HOME }, 'dain');
  const move = vi.spyOn(world, 'orderMove');
  const stop = vi.spyOn(world, 'orderStop');
  let canvas: EventTarget;
  const root = document.createElement('div');
  startPresentation(root, world, self.id, 0, vi.fn(), {
    terrain: {} as RenderTerrain,
    royale: 'respawn',
    onRenderer: (r) => {
      canvas = r.domElement;
    },
  });
  setRoyaleProjector({
    view: () => ({ width: 800, height: 400 }),
    self: () => HOME as Vec3,
    project: () => ({ x: 400, y: -100, behind: false }),
    bearing: () => 0,
  });
  new RoyaleHud({
    root,
    world,
    selfId: self.id,
    selfTeam: 0,
    variant: 'respawn',
    playing: true,
    touch,
    walkTo: (p) => view.walk?.(p),
    onExit: vi.fn(),
  });
  const key = (type: string) =>
    window.dispatchEvent(Object.assign(new Event(type), { key: 'ArrowRight' }));
  const stick = (type: string, x: number) =>
    canvas.dispatchEvent(
      Object.assign(new Event(type), {
        pointerType: 'touch',
        pointerId: 1,
        clientX: x,
        clientY: 200,
      }),
    );
  const hold = () => {
    if (touch) {
      stick('pointerdown', 100);
      stick('pointermove', 150);
    } else key('keydown');
    frame();
  };
  const release = () => (touch ? stick('pointerup', 150) : key('keyup'));
  const click = () =>
    nodes.find((n) => n.dataset.kind === 'cache')!.dispatchEvent(new Event('pointerdown'));
  return { world, self, at, move, stop, hold, release, click, frame };
}

afterEach(() => {
  setRoyaleProjector(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  view.walk = null;
  view.flash.mockClear();
});

describe('walking by the first cache arrow', () => {
  it.each(['keyboard', 'stick'])(
    'keeps the chosen cache when the old %s direction is released',
    (device) => {
      const { world, self, at, move, stop, hold, release, click, frame } = mount(
        device === 'stick',
      );
      hold();
      expect(move).toHaveBeenCalledOnce();
      move.mockClear();
      click();
      frame(500); // Longer than both repeat intervals, still holding.
      release();
      frame();
      expect(stop).not.toHaveBeenCalled();
      expect(move).toHaveBeenCalledExactlyOnceWith(self.id, at.x, at.z, at.y);
      expect(view.flash).toHaveBeenCalledExactlyOnceWith(at.x, at.z, undefined, at.y);
      for (let i = 0; i < 4 * TICK_RATE; i++) world.tick();
      expect(dist(self.pos, at)).toBeLessThan(CACHE_REACH_M);
      expect(self.path).toHaveLength(0);
      const cache: CacheState = {
        id: 1,
        pos: at,
        kind: 'plain',
        present: true,
        respawnAt: null,
        opener: null,
        openSince: 0,
      };
      const open = () =>
        stepCaches(
          [cache],
          [
            {
              id: self.id,
              pos: self.pos,
              still: !self.path.length && !self.activeDash && !self.pendingSpell,
              disturbedAt: Math.max(self.lastDamagedAt, self.lastDealtDamageAt),
            },
          ],
          world.time,
          'respawn',
        );
      expect(open()).toEqual([]);
      for (let i = 1; i < CACHE_OPEN_S * TICK_RATE; i++) {
        world.tick();
        expect(open()).toEqual([]);
      }
      world.tick();
      expect(open()).toEqual([{ cacheId: 1, unitId: self.id, kind: 'plain' }]);
      hold();
      expect(move).toHaveBeenCalledTimes(2);
    },
  );
});
