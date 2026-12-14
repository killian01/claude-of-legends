// The way to a first fight (ui/royale_foe_arrow.ts): until the own
// champion fights, the nearest enemy champion alive and in sight is pointed
// at from the screen's edge, its line naming it, and a tap on the arrow
// attacks it.

import { describe, expect, it } from 'vitest';
import { EDGE_PRIORITY, type EdgeView, edgeArrows } from '../src/ui/royale_edges';
import { FOE_ARROW_M, type FoeUnit, foeArrowAttack, foeTarget } from '../src/ui/royale_foe_arrow';

const R = 80;
// A point of the sphere `deg` degrees from the north pole toward +x.
function onPlanet(deg: number): { x: number; y: number; z: number } {
  const a = (deg * Math.PI) / 180;
  return { x: R * Math.sin(a), y: R * Math.cos(a), z: 0 };
}
// Degrees of arc for `m` meters along the ground.
const degFor = (m: number): number => (m / R) * (180 / Math.PI);

function champ(id: number, team: number, deg: number, dead = false): FoeUnit {
  return { id, kind: 'champion', team, dead, pos: onPlanet(deg) };
}
const me = { id: 1, team: 0, pos: onPlanet(0) };
const all = (): boolean => true;

describe('the way to a first fight', () => {
  it('points at the nearest enemy champion in sight', () => {
    const units = [
      champ(1, 0, 0),
      champ(2, 0, degFor(5)),
      champ(3, 1, degFor(25)),
      champ(4, 2, degFor(14)),
      { id: 5, kind: 'minion', team: 1, dead: false, pos: onPlanet(degFor(3)) },
    ];
    const t = foeTarget(units, me, false, all);
    expect(t?.unitId).toBe(4);
    expect(t?.kind).toBe('foe');
    expect(t?.at.x).toBeCloseTo(onPlanet(degFor(14)).x);
  });

  it('passes over a fallen foe, one out of sight, and one too far', () => {
    const units = [
      champ(2, 1, degFor(6), true),
      champ(3, 1, degFor(8)),
      champ(4, 1, degFor(FOE_ARROW_M + 5)),
    ];
    expect(foeTarget(units, me, false, (id) => id !== 3)).toBeNull();
    expect(foeTarget(units, me, false, all)?.unitId).toBe(3);
  });

  it('stops once the champion fought, and with no champion of its own', () => {
    const units = [champ(3, 1, degFor(8))];
    expect(foeTarget(units, me, true, all)).toBeNull();
    expect(foeTarget(units, null, false, all)).toBeNull();
  });

  it('attacks the foe it points at while it stands and is seen', () => {
    const t = foeTarget([champ(3, 1, degFor(8))], me, false, all);
    expect(foeArrowAttack(t, all, all)).toBe(3);
    expect(foeArrowAttack(t, () => false, all)).toBeNull();
    expect(foeArrowAttack(t, all, () => false)).toBeNull();
    expect(foeArrowAttack(null, all, all)).toBeNull();
  });

  it('names the foe on its line, ahead of a Rising and of the cache', () => {
    expect(EDGE_PRIORITY.indexOf('foe')).toBe(EDGE_PRIORITY.indexOf('rising') - 1);
    const view: EdgeView = { width: 1280, height: 720, top: 14, right: 26, bottom: 38, left: 26 };
    const arrows = edgeArrows(
      [
        { key: 'cache', kind: 'cache', x: -400, y: 300, behind: false, distance: 30 },
        { key: 'ri', kind: 'rising', x: 600, y: -900, behind: false, distance: 150 },
        { key: 'lo', kind: 'lodestar', x: 600, y: 1900, behind: false, distance: 200 },
        { key: 'foe', kind: 'foe', x: 1800, y: 300, behind: false, distance: 17.4 },
      ],
      view,
    );
    expect(arrows.map((a) => a.key)).toEqual(['foe', 'ri', 'lo']);
    expect(arrows[0]!.label).toBe('Foe 17 m');
  });

  it('draws no arrow while the foe is on the screen', () => {
    const view: EdgeView = { width: 1280, height: 720, top: 14, right: 26, bottom: 38, left: 26 };
    const arrows = edgeArrows(
      [{ key: 'foe', kind: 'foe', x: 700, y: 300, behind: false, distance: 10 }],
      view,
    );
    expect(arrows).toEqual([]);
  });
});
