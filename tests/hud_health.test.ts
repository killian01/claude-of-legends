import { describe, expect, it } from 'vitest';
import { HealthReadout } from '../src/ui/hud_health';

const target = { id: 2, hp: 750, maxHp: 1000, statuses: [] };
const shield = { kind: 'shield', until: 5, remaining: 400 } as const;

describe('health in the player and target frames', () => {
  it('splits the shield at maximum health and removes it when it expires', () => {
    const meter = new HealthReadout();
    const protectedUnit = { ...target, statuses: [shield] };
    expect(meter.read(protectedUnit, 4.9)).toEqual({
      health: 0.75,
      shield: 0.25,
      overflow: 0.15,
      damage: 0,
      label: '750 (+400) / 1000',
    });
    expect(meter.read(protectedUnit, 5)).toMatchObject({
      shield: 0,
      overflow: 0,
      label: '750 / 1000',
    });
  });

  it('shows a recent hit only on the unit that took it', () => {
    const meter = new HealthReadout();
    meter.read(target, 1);
    expect(meter.read({ ...target, hp: 520 }, 1.05).damage).toBe(0.75);
    expect(meter.read({ ...target, id: 3, hp: 200 }, 1.1).damage).toBe(0);
  });

  it('keeps the player frame rounding when a shield absorbs fractional damage', () => {
    const meter = new HealthReadout();
    const unit = { ...target, hp: 749.1, statuses: [{ ...shield, remaining: 25.1 }] };
    expect(meter.read(unit, 1).label).toBe('750 (+25) / 1000');
  });

  it('does not replay hits from outside vision when the same target reappears', () => {
    const meter = new HealthReadout();
    meter.read(target, 1);
    meter.reset();
    expect(meter.read({ ...target, hp: 320 }, 1.1).damage).toBe(0);
  });
});
