import { describe, expect, it } from 'vitest';
import { activeShield, DamageTrail, shieldOverflow } from '../src/render/health_bar';

const hero = { hp: 1000, maxHp: 1000 };
const hurt = { ...hero, hp: 600 };

describe('shield cap', () => {
  it('only shows the portion above maximum health, including at full health', () => {
    expect(shieldOverflow(hero, 200)).toBeCloseTo(0.2);
    expect(shieldOverflow(hurt, 400)).toBe(0);
    expect(shieldOverflow(hurt, 500)).toBeCloseTo(0.1);
    expect(shieldOverflow(hero, 2000)).toBe(1);
    expect(shieldOverflow({ hp: 0, maxHp: 0 }, 40)).toBe(0);
  });

  it('sums only unexpired shields', () => {
    const shield = { kind: 'shield', until: 3, remaining: 150 } as const;
    const statuses = [shield, { ...shield, remaining: 50 }, { ...shield, until: 2 }];
    expect(activeShield({ statuses }, 2)).toBe(200);
    expect(activeShield({ statuses }, 3)).toBe(0);
  });
});

describe('damage trail', () => {
  it('holds the old health briefly and catches up on the match clock', () => {
    const trail = new DamageTrail();
    expect(trail.update(hero, 0)).toBe(0);
    expect(trail.update(hurt, 0.05)).toBe(1);
    expect(trail.update(hurt, 0.15)).toBe(1);
    expect(trail.update(hurt, 0.355)).toBeCloseTo(0.7);
    expect(trail.update(hurt, 0.55)).toBe(0);
  });

  it('chains hits without jumping back to the original peak and clears on healing', () => {
    const trail = new DamageTrail();
    trail.update(hero, 0);
    trail.update(hurt, 0.05);
    expect(trail.update({ ...hero, hp: 300 }, 0.355)).toBeCloseTo(0.7);
    expect(trail.update(hero, 0.4)).toBe(0);
    expect(trail.update({ ...hero, hp: 0 }, 0.45)).toBe(0);
  });

  it('expires even while fractional losses keep moving the health edge', () => {
    const trail = new DamageTrail();
    trail.update(hero, 0);
    trail.update(hurt, 0.05);
    trail.update({ ...hero, hp: 599.5 }, 0.3);
    expect(trail.update({ ...hero, hp: 599 }, 0.55)).toBe(0);
  });

  it('ignores unseen damage, seeks and changes in maximum health', () => {
    const trail = new DamageTrail();
    trail.update(hero, 1);
    trail.reset();
    expect(trail.update(hurt, 1.05)).toBe(0);
    trail.update(hero, 1.1);
    expect(trail.update(hurt, 1)).toBe(0);
    trail.update(hero, 1.1);
    expect(trail.update(hurt, 20)).toBe(0);
    expect(trail.update({ hp: 500, maxHp: 800 }, 20.05)).toBe(0);
  });
});
