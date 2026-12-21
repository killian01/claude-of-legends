// Exercise the real HUD's point handlers in Node without building a view.
import { afterEach, expect, it, vi } from 'vitest';
import { Hud } from '../src/ui/hud';
import { GoalTrack } from '../src/ui/royale_goal';
import { ScoreChase } from '../src/ui/royale_win_line';

function pointsHud() {
  const write = vi.fn();
  const goal = new GoalTrack(() => 900, write);
  const pause = vi.fn();
  const end = vi.fn();
  const pop = vi.fn();
  const total = { textContent: '' };
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    pointsEarned: 0,
    royaleGoal: goal,
    pointsBox: { classList: { add: vi.fn() } },
    pointsLabel: {},
    pointsTotal: total,
    pointsPop: { classList: { add: pop, remove: vi.fn() }, appendChild: vi.fn() },
    pauseLadder: { setEarned: pause },
    endLadder: { setEarned: end },
  });
  return { hud, goal, write, pause, end, pop, total };
}

afterEach(() => vi.unstubAllGlobals());

it('passes a private kill crest to the challenge line exactly once across a resume', () => {
  const { hud } = pointsHud();
  vi.stubGlobal('document', { createElement: () => ({}) });
  const chase = new ScoreChase(null);
  const earnCrest = vi.spyOn(chase, 'earnCrest');
  Object.assign(hud, { royale: chase });
  const award = { championId: 'dain', count: 1 };
  hud.showPoints(5, 5, 'assist', award);
  expect(chase.crestLine).toBeNull();
  hud.showPoints(10, 15, 'kill', award);
  expect(chase.crestLine).toBe('Dain crest · Prism 1/3');
  hud.restorePoints({ earned: 15, total: 15 });
  expect(earnCrest).toHaveBeenCalledOnce();
});

it('restores a reloaded Solo seat without repeating the award or counting the cached total', () => {
  const { hud, goal, write, pause, end, pop, total } = pointsHud();
  hud.restorePoints({ earned: 10, total: 50 });
  expect(goal.model()).toMatchObject({ earned: 10, level: 2, reached: 2 });
  expect(total.textContent).toBe('50');
  expect(pause).toHaveBeenCalledWith(10);
  expect(end).toHaveBeenCalledWith(10);
  expect(pop).not.toHaveBeenCalled();
  expect(write.mock.calls).toEqual([[50]]);
  vi.stubGlobal('document', { createElement: () => ({}) });
  hud.showPoints(1, 51, 'cache');
  expect(goal.model().earned).toBe(11);
  expect(total.textContent).toBe('51');
  expect(pause).toHaveBeenLastCalledWith(11);
  expect(end).toHaveBeenLastCalledWith(11);
  expect(pop).toHaveBeenCalledOnce();
});

it('a redial reconciles only missed points and ignores repeats, regressions and invalid totals', () => {
  const { hud, goal, write, pop } = pointsHud();
  vi.stubGlobal('document', { createElement: () => ({}) });
  hud.showPoints(10, 50, 'kill');
  hud.restorePoints({ earned: 10, total: 50 });
  hud.restorePoints({ earned: 15, total: 55 });
  hud.restorePoints({ earned: 15, total: 55 });
  hud.restorePoints({ earned: 10, total: 50 });
  hud.restorePoints({ earned: 20, total: 5 });
  hud.restorePoints({ earned: Number.NaN, total: 60 });
  expect(goal.model().earned).toBe(15);
  expect(goal.total()).toBe(55);
  expect(write.mock.calls).toEqual([[50], [55]]);
  expect(pop).toHaveBeenCalledOnce();
});
