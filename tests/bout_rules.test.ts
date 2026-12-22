// The rule set a screen runs for a Thornfray's round (src/ui/bout_rules.ts):
// read from each round's variant.

import { describe, expect, it } from 'vitest';
import { boutRules } from '../src/ui/bout_rules';

describe("a round's rule set", () => {
  it('runs the wash and the Death beat where the fallen come back', () => {
    expect(boutRules('respawn')).toEqual({ variant: 'respawn', wash: 'SLAIN', camera: 'beat' });
  });

  it('runs the wash and the watch of One life', () => {
    expect(boutRules('one_life')).toEqual({ variant: 'one_life', wash: 'OUT', camera: 'crew' });
  });
});
