import { describe, expect, it } from 'vitest';
import { unlearnedFace } from '../src/ui/slot_face';

describe('unlearnedFace', () => {
  it('shows a + only while a point waits and no separate button is drawn', () => {
    expect(unlearnedFace({ ultWaitsLevel: null, offer: true, separateButton: false })).toBe('+');
    expect(unlearnedFace({ ultWaitsLevel: null, offer: true, separateButton: true })).toBe('');
  });

  it('stays empty once the point is spent elsewhere', () => {
    expect(unlearnedFace({ ultWaitsLevel: null, offer: false, separateButton: false })).toBe('');
  });

  it('names the level the ultimate waits on', () => {
    expect(unlearnedFace({ ultWaitsLevel: 6, offer: false, separateButton: false })).toBe('Lv6');
  });
});
