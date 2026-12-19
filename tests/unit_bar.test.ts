import { describe, expect, it } from 'vitest';
import { aspectColor, WRATH_COLOR } from '../src/render/aspect_colors';
import { objectiveColor } from '../src/render/health_bar';
import { POST_CSS } from '../src/render/post_look';
import { objectiveFace, waveColor } from '../src/render/unit_bar';

describe('objective health', () => {
  it('uses the same point count as the target frame, including on the last hit', () => {
    expect(objectiveFace(954, 1800, 0).label).toBe('954');
    expect(objectiveFace(954.1, 1800, 0).label).toBe('955');
    expect(objectiveFace(0.01, 1800, 0)).toMatchObject({ label: '1', fill: 1 });
    expect(objectiveFace(1800, 1800, 0).label).toBe('');
    expect(objectiveFace(0, 0, 0)).toMatchObject({ fill: 0, trail: 0, label: '' });
  });

  it('marks the last quarter for living epic objectives alone', () => {
    expect(objectiveFace(250, 1000, 0, true)).toMatchObject({
      label: '250',
      segments: 4,
      critical: true,
    });
    expect(objectiveFace(250.1, 1000, 0, true).critical).toBe(false);
    expect(objectiveFace(0, 1000, 0, true).critical).toBe(false);
    expect(objectiveFace(100, 1000, 0).critical).toBe(false);
  });

  it('keeps damage behind the fill and within the track', () => {
    const full = objectiveFace(1800, 1800, 0).fill;
    expect(objectiveFace(900, 1800, 0.75)).toMatchObject({ fill: full / 2, trail: full / 4 });
    expect(objectiveFace(900, 1800, 0.3).trail).toBe(0);
    expect(objectiveFace(900, 1800, 1.5).trail).toBe(full / 2);
  });

  it('keeps the normal tower divisions and limits clutter on large objectives', () => {
    expect(objectiveFace(500, 1800, 0).segments).toBe(6);
    expect(objectiveFace(5000, 50000, 0).segments).toBeLessThanOrEqual(12);
  });

  it('preserves neutral colors, including a change to an Ascendant', () => {
    const creature = { kind: 'creature', aspect: 'tide', ascendant: false } as const;
    expect(objectiveColor(creature, false)).toBe(aspectColor('tide').css);
    expect(objectiveColor({ ...creature, ascendant: true }, true)).toBe(WRATH_COLOR.css);
    expect(objectiveColor({ ...creature, kind: 'post' }, true)).toBe(POST_CSS);
    const tower = { ...creature, kind: 'tower' } as const;
    expect(objectiveColor(tower, true)).not.toBe(objectiveColor(tower, false));
  });
});

describe('wave health', () => {
  it('reserves gold for an enemy minion within one hit after armor', () => {
    expect(waveColor(false, 50, 20, 60)).toBe(0xffd94a);
    expect(waveColor(false, 51, 20, 60)).not.toBe(0xffd94a);
    expect(waveColor(true, 50, 20, 60)).not.toBe(0xffd94a);
    expect(waveColor(false, 1, 0, 0)).not.toBe(0xffd94a);
  });
});
