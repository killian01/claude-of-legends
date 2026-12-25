// The viewer's champion changes sides while the round runs (The Hunt; ADR
// 0035, CONTEXT.md: Hunter): on the tick it does, a thumb strikes whoever is
// an enemy now, and the renderer, the minimap and the HUD are told the new
// side, once. The real presentation over a sim, no WebGL.

import { afterEach, expect, it, vi } from 'vitest';
import { startPresentation } from '../src/game/boot';
import type { CastTouch } from '../src/game/touch';
import type { RenderTerrain } from '../src/render/terrain';
import { basis, offset } from '../src/sim/geo';
import { startOf } from './fray_fixture';
import { HOME, planetSim } from './sphere_world';

const view = vi.hoisted(() => ({
  touch: null as CastTouch | null,
  told: [] as string[],
}));
vi.mock('../src/render/renderer', () => ({
  Renderer: class {
    domElement = Object.assign(new EventTarget(), { style: {} });
    groundPointAt = () => null;
    followUnit() {}
    setFrayGame() {}
    setViewerTeam(team: number) {
      view.told.push(`renderer ${team}`);
    }
    planetMinimap() {}
    setEdgePanGate() {}
    selfDrawnAt() {}
    hideAimPreview() {}
    setAttackTarget() {}
    setHoverTarget() {}
    minimapView() {}
    onSimTick() {}
  },
}));
vi.mock('../src/ui/hud', () => ({
  Hud: class {
    setViewerTeam(team: number) {
      view.told.push(`hud ${team}`);
    }
    setFoeAttack() {}
    setTarget() {}
    covers = () => ({ pauseMenu: false });
    endScreenUp = () => false;
    isChatOpen = () => false;
    setCastTouch(touch: CastTouch) {
      view.touch = touch;
    }
    setArmedSlot() {}
    setLandscapeLocked() {}
    setCastTaps() {}
    setSlotClick() {}
    setLaneWalk() {}
    setRecall() {}
    setUnitEye() {}
    shopCalling = () => false;
    laneGuide = () => null;
    update() {}
  },
}));
vi.mock('../src/ui/minimap', () => ({
  Minimap: class {
    setViewerTeam(team: number) {
      view.told.push(`minimap ${team}`);
    }
    setLaneGuide() {}
    update() {}
  },
}));
vi.mock('../src/game/match_stage', () => ({
  buildMatchStage: () => ({ setLandscapeLocked() {} }),
  stageSizeOf: () => ({ width: 800, height: 400 }),
}));
vi.mock('../src/game/settings', () => ({
  getSettings: () => ({ touchScheme: 'thumbs', moveRingMatches: 3 }),
}));
vi.mock('../src/ui/lane_arrow', () => ({ LaneArrow: class {}, laneArrowHalf: () => 0 }));
vi.mock('../src/ui/cursors', () => ({ defaultCursor: () => '' }));
vi.mock('../src/ui/thumb_stick_view', () => ({ buildThumbStickView: () => null }));
vi.mock('../src/ui/touch_bar', () => ({ buildTouchBar: () => null }));
vi.mock('../src/game/music', () => ({ startMusic: vi.fn() }));
vi.mock('../src/game/sfx', () => ({ preloadSfx: vi.fn(), playCastSfx: vi.fn(), playSfx: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  view.touch = null;
  view.told = [];
});

it('strikes, colors and picks by the side the champion is on now', () => {
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) }),
  );
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('requestAnimationFrame', () => 1);
  const sim = planetSim();
  const { north, east } = basis(HOME);
  const self = sim.addChampion(0, { ...HOME }, 'dain');
  // Another of the hunted close by, the hunter further off.
  const friend = sim.addChampion(0, offset(HOME, east, 1.8), 'ashvyn');
  const giant = sim.addChampion(1, offset(HOME, north, 3), 'vesk');
  sim.tick();
  const attack = vi.spyOn(sim, 'orderAttack').mockImplementation(() => {});
  const pres = startPresentation(new EventTarget() as HTMLElement, sim, self.id, 0, vi.fn(), {
    terrain: {} as RenderTerrain,
    royale: 'respawn',
    fray: startOf('hunt'),
  });
  view.touch!.attack();
  expect(attack).toHaveBeenLastCalledWith(self.id, giant.id);
  view.told = [];
  pres.onWorldTick();
  expect(view.told).toEqual([]);

  // It brings the hunter down and takes the role.
  self.team = 1;
  giant.team = 0;
  sim.tick();
  pres.onWorldTick();
  pres.onWorldTick();
  expect(view.told).toEqual(['renderer 1', 'minimap 1', 'hud 1']);
  view.touch!.attack();
  expect(attack).toHaveBeenLastCalledWith(self.id, friend.id);

  // And falls: one of the hunted again, who cannot strike another.
  self.team = 0;
  friend.team = 1;
  sim.tick();
  pres.onWorldTick();
  giant.pos = offset(HOME, east, 1);
  view.touch!.attack();
  expect(attack).toHaveBeenLastCalledWith(self.id, friend.id);
});
