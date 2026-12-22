// The Hunt's first hunter is on its side on the page from the moment it is
// named (src/net/hunter_side.ts), and what the eight did with their points is
// counted off the deaths everyone is told (src/ui/fray_tally.ts).

import { describe, expect, it } from 'vitest';
import type { FraySnap } from '../src/net/fray_wire';
import { markedHunter, NamedHunter } from '../src/net/hunter_side';
import { CHAMPIONS } from '../src/sim/content/champions';
import { createChampion } from '../src/sim/unit';
import { HuntCount } from '../src/ui/fray_tally';

const tf = (shape: 'target' | 'carrier', unitId: number): Pick<FraySnap, 'hu' | 'g'> => ({
  hu: { s: unitId - 1, at: 9 },
  g: [[shape, 0, 80, 0, 2, unitId]],
});

describe('the hunter named before it hunts', () => {
  const field = () => {
    const units = new Map(
      [1, 2, 3].map((id) => [id, createChampion(id, 0, { x: id, z: 0 }, CHAMPIONS.dain!)] as const),
    );
    const bolts = [
      { sourceId: 1, team: 0 },
      { sourceId: 2, team: 0 },
    ];
    const named = new NamedHunter();
    const step = (t: Parameters<NamedHunter['step']>[0]) => {
      named.step(t, units, bolts);
      return [...units.values()].map((u) => u.team);
    };
    return { units, bolts, step };
  };

  it('is against the seven at once, its bolts with it', () => {
    const f = field();
    expect(f.step(null)).toEqual([0, 0, 0]);
    expect(f.step(tf('target', 1))).toEqual([1, 0, 0]);
    expect(f.bolts.map((b) => b.team)).toEqual([1, 0]);
    // The server sends its side with an identity told again meanwhile.
    f.units.get(1)!.team = 0;
    expect(f.step(tf('target', 1))).toEqual([1, 0, 0]);
    // It hunts: the server's own word from there on.
    expect(f.step(tf('carrier', 1))).toEqual([1, 0, 0]);
    f.units.get(1)!.team = 0;
    f.units.get(2)!.team = 1;
    expect(f.step(tf('carrier', 2))).toEqual([0, 1, 0]);
  });

  it('goes back to the others when another is named in its place', () => {
    const f = field();
    f.step(tf('target', 1));
    expect(f.step(tf('target', 3))).toEqual([0, 0, 1]);
  });

  it('is read off the marker, in The Hunt alone', () => {
    expect(markedHunter(tf('carrier', 4))).toEqual({ unitId: 4, hunting: true });
    expect(markedHunter({ g: [['circle', 0, 80, 0, 6, null]] })).toBeNull();
    expect(markedHunter(undefined)).toBeNull();
  });
});

describe('what the points of The Hunt came from', () => {
  it('tells the catches from the hunters brought down', () => {
    const c = new HuntCount();
    c.hunts(1);
    c.fell(2, 1);
    c.fell(3, 1);
    // Unit 4 brings it down and catches at once, before the next tick.
    c.fell(1, 4);
    c.fell(2, 4);
    c.hunts(4);
    // The ground takes the hunter: nobody's, and unit 3 takes over.
    c.fell(4, 0);
    c.hunts(3);
    c.fell(1, 3);
    expect(c.result([1, 2, 3, 4], [2, 0, 1, 2])).toEqual([
      { catches: 2, felled: 0 },
      { catches: 0, felled: 0 },
      { catches: 1, felled: 0 },
      { catches: 1, felled: 1 },
    ]);
  });

  it('says nothing when the page missed some', () => {
    const c = new HuntCount();
    c.hunts(1);
    c.fell(2, 1);
    expect(c.result([1, 2], [2, 0])).toBeNull();
  });
});
