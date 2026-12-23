import { describe, expect, it } from 'vitest';
import type { Unit } from '../src/sim/unit';
import { packChip } from '../src/ui/pack_chip';

const body = (ownerId: number, extra: Partial<Unit> = {}): Unit =>
  ({ kind: 'wight', ownerId, dead: false, mourner: false, ...extra }) as Unit;

describe("the count of a summoner's dead", () => {
  it('counts its own standing ones and says how many are the big ones', () => {
    const units = [body(1), body(1), body(1, { mourner: true }), body(2), body(1, { dead: true })];
    expect(packChip(units, 1)).toMatchObject({ glyph: 'Army', sub: '3, 1 big' });
    expect(packChip(units, 2)).toMatchObject({ sub: '1', tip: 'Your dead: 1 standing' });
  });

  it('shows nothing with none', () => {
    expect(packChip([body(2)], 1)).toBeNull();
  });
});
