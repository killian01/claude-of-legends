import { describe, expect, it } from 'vitest';
import {
  type PlateBox,
  plateFills,
  plateHalfWidth,
  plateScale,
  plateSteps,
  plateTicks,
  separatePlates,
} from '../src/render/champion_plate';

const hero = { hp: 750, maxHp: 1000, mana: 100, maxMana: 200 };

describe('champion overhead', () => {
  it('reserves the same enlarged width for the lane arrow on a phone', () => {
    expect(plateScale(390)).toBe(1.45);
    expect(plateScale(1080)).toBe(0.9);
    expect(plateHalfWidth(390)).toBeCloseTo(plateHalfWidth(740) * 1.45);
  });

  it('draws shield from the end of health up to the edge of the bar', () => {
    expect(plateFills(hero, 125)).toEqual({ hp: 57, shield: 10, mana: 38 });
    expect(plateFills(hero, 900).shield).toBe(19);
    expect(plateFills({ ...hero, hp: 1200 }, 400)).toEqual({ hp: 76, shield: 0, mana: 38 });
  });

  it('keeps the last hit point visible and empty resources empty', () => {
    expect(plateFills({ ...hero, hp: 1, maxMana: 0 }, 0)).toEqual({ hp: 1, shield: 0, mana: 0 });
    expect(plateFills({ ...hero, hp: 0, mana: 0 }, 0)).toEqual({ hp: 0, shield: 0, mana: 0 });
  });

  it('moves ticks when maximum health changes within a hundred-point band', () => {
    expect(plateTicks(550)).toHaveLength(5);
    expect(plateTicks(595)[4]!.x).toBeLessThan(plateTicks(550)[4]!.x);
    expect(plateTicks(1000)).toHaveLength(9);
    expect(plateTicks(2000).filter((t) => t.major)).toEqual([{ x: 38, major: true }]);
    expect(plateTicks(5000).filter((t) => t.major)).toHaveLength(4);
    // A giant's: few enough to be told apart.
    expect(plateTicks(9_999)).toHaveLength(19);
    expect(plateTicks(14_480)).toHaveLength(7);
  });
});

describe('the steps on a bar in a Thornfray', () => {
  it('fill one after the other over the width of the health, a half step half of one', () => {
    expect(plateSteps(0)).toEqual([]);
    const [first, second, third, fourth, fifth] = plateSteps(2.5);
    expect([first!.filled, second!.filled]).toEqual([first!.width, first!.width]);
    expect(third!.filled).toBeCloseTo(first!.width / 2, 9);
    expect([fourth!.filled, fifth!.filled]).toEqual([0, 0]);
    expect(fifth!.x + fifth!.width).toBeCloseTo(76, 9);
    expect(plateSteps(5).every((p) => p.filled === p.width)).toBe(true);
  });
});

describe('crowded champion plates', () => {
  const box = (x: number, bottom: number, fixed = false): PlateBox => ({
    x,
    bottom,
    fixed,
    width: 100,
    height: 30,
    lift: 0,
  });

  it("places the hunter's right after the player's, and never draws it faint", () => {
    const self = box(0, 0, true);
    const hunter = { ...box(5, 4), first: true };
    const near = box(10, -5);
    separatePlates([near, hunter, self]);
    expect(self.lift).toBe(0);
    expect(hunter.bottom + hunter.lift).toBe(30);
    expect(hunter.crowded).toBe(false);
    // The word over it is part of it: it rises off the player's own bar, and
    // the others off the word.
    const own = box(0, 0, true);
    const giant = { ...box(0, -50), first: true, over: 40 };
    const other = box(0, 20);
    separatePlates([other, giant, own]);
    expect(giant.bottom + giant.lift).toBe(30);
    expect(other.bottom + other.lift).toBe(100);
    // Well under the player's bar, word and all, it stays where it is.
    const low = { ...box(0, -80), first: true, over: 40 };
    separatePlates([low, own]);
    expect(low.lift).toBe(0);
    // Nowhere left within reach: drawn faint, where the hunter's never is.
    const pile = [box(0, 0, true), { ...box(0, 0), first: true, height: 10 }, box(0, 0)];
    separatePlates(pile);
    expect(pile.find((b) => b.first)?.crowded).toBe(false);
  });

  it('keeps the player anchored and separates overlapping opponents', () => {
    const self = box(0, 0, true);
    const near = box(10, -5);
    const far = box(35, 18);
    const side = box(140, 0);
    separatePlates([near, far, self, side]);
    expect(self.lift).toBe(0);
    expect(near.bottom + near.lift).toBe(30);
    expect(far.bottom + far.lift).toBe(60);
    expect(side.lift).toBe(0);
  });

  it('limits the lift in a pile and resets it as the champions separate', () => {
    const pile = Array.from({ length: 10 }, () => box(0, 0));
    separatePlates(pile);
    expect(pile[1]!.lift).toBe(30);
    expect(pile.every((b) => b.lift < 2 * b.height)).toBe(true);
    pile[1]!.x = 120;
    separatePlates(pile);
    expect(pile[1]!.lift).toBe(0);
  });

  it('draws faint the plates a pile cannot lift clear, never the followed one', () => {
    const self = box(0, 0, true);
    const pile = [self, ...Array.from({ length: 6 }, (_, i) => box(i * 4, 2))];
    separatePlates(pile);
    expect(self.crowded).toBe(false);
    const clear = pile.filter((b) => !b.crowded);
    // The followed plate and the first one lifted above it stay whole.
    expect(clear).toHaveLength(2);
    expect(pile.filter((b) => b.crowded)).toHaveLength(5);
    // Spread apart, every plate is whole again.
    pile.forEach((b, i) => {
      b.x = i * 150;
    });
    separatePlates(pile);
    expect(pile.every((b) => !b.crowded)).toBe(true);
  });
});
