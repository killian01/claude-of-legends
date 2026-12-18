import { describe, expect, it } from 'vitest';
import { CHAMPIONS } from '../src/sim/content/champions';
import { chargeFace } from '../src/ui/charge_face';
import { abilityDuration, cooldownDial } from '../src/ui/cooldown_dial';

const pods = CHAMPIONS.nisk!.abilities.R;
const dart = CHAMPIONS.nisk!.abilities.Q;

describe('ability and sigil cooldowns', () => {
  it('reveals the icon clockwise and hides the clock exactly at zero', () => {
    expect(cooldownDial(150, 150)).toEqual({ degrees: 0, label: '150' });
    expect(cooldownDial(75, 150)).toEqual({ degrees: 180, label: '75' });
    expect(cooldownDial(0.01, 150)).toEqual({ degrees: 359, label: '0.1' });
    expect(cooldownDial(0, 150)).toBeNull();
    expect(cooldownDial(-1, 150)).toBeNull();
  });

  it('never counts down to a visible zero or rounds away a partial second', () => {
    expect(cooldownDial(1.05, 2)?.label).toBe('2');
    expect(cooldownDial(0.24, 2)?.label).toBe('0.3');
    expect(cooldownDial(0.3 + Number.EPSILON, 2)?.label).toBe('0.3');
  });

  it('uses the ranked duration and clamps a cooldown already running at rank up', () => {
    const duration = abilityDuration(dart, 5, undefined, 7);
    expect(duration).toBeCloseTo(7 * 0.76);
    expect(cooldownDial(7, duration)?.degrees).toBe(0);
    expect(cooldownDial(2, 0)).toEqual({ degrees: 0, label: '2' });
  });

  it('times the short beat with charges left and the refill when empty', () => {
    const store = { count: 1, nextAt: 25 };
    const delay = (end: number) => {
      const { remaining } = chargeFace(pods, store, end, 10);
      return cooldownDial(remaining, abilityDuration(pods, 1, store, end));
    };
    expect(delay(10.75)?.degrees).toBe(180);
    expect(delay(10)).toBeNull();
    store.count = 0;
    expect(delay(10.75)).toEqual({ degrees: 180, label: '15' });
    store.nextAt = 10.1;
    expect(delay(10.75)?.degrees).toBe(180);
  });
});
