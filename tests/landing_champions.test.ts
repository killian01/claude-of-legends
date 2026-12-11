import { describe, expect, it } from 'vitest';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import {
  CHAMPIONS_SHOWN,
  championsLine,
  landingChampions,
  splitName,
} from '../src/ui/landing_champions';

describe("the landing's row of champions", () => {
  it('splits a roster name into the name and its epithet, capital first', () => {
    expect(splitName('Korrath, the Bulwark')).toEqual({ name: 'Korrath', epithet: 'The Bulwark' });
    expect(splitName('Dain, Emberfist')).toEqual({ name: 'Dain', epithet: 'Emberfist' });
    expect(splitName('Nameless')).toEqual({ name: 'Nameless', epithet: '' });
  });

  it("stands the first of the roster, in the roster's order", () => {
    const row = landingChampions();
    expect(row).toHaveLength(Math.min(CHAMPIONS_SHOWN, CHAMPION_LIST.length));
    expect(row.map((c) => c.id)).toEqual(CHAMPION_LIST.slice(0, CHAMPIONS_SHOWN).map((c) => c.id));
    for (const c of row) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.name).not.toContain(',');
    }
  });

  it('stands the whole roster when it is shorter than the row', () => {
    const roster = [
      { id: 'a', name: 'A, the First' },
      { id: 'b', name: 'B, the Second' },
    ];
    expect(landingChampions(roster, 7).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('counts the roster in a word while one fits', () => {
    expect(championsLine(13)).toBe('Thirteen champions, each with a kit of its own.');
    expect(championsLine(42)).toBe('42 champions, each with a kit of its own.');
    expect(championsLine()).toMatch(/champions, each with a kit of its own\.$/);
  });
});
