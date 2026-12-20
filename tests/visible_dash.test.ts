import { expect, it, vi } from 'vitest';
import { visibleTrail } from '../src/net/visible_dash';
import type { Unit } from '../src/sim/unit';

// Fail if the server needs the client catalog to announce a dash.
vi.mock('../src/render/champions/manifest', () => {
  throw Error('Network code loaded the render manifest');
});

function during(championId: string, vfx: string | null) {
  return visibleTrail({ championId, activeDash: { vfx } } as Unit);
}

it.each(['fenn_Q', 'fenn_R', 'ashvyn_W', 'vesk_E', 'rhoka_Q'])(
  'announces %s from the active effect',
  (tag) => {
    expect(during(tag.split('_')[0]!, tag)).toBe(tag);
  },
);
it('announces pursuit only while active and gives explicit tags priority', () => {
  expect(during('ostrand', null)).toBe('ostrand_E');
  expect(during('ostrand', 'vesk_E')).toBe('vesk_E');
  expect(visibleTrail({ championId: 'ostrand', activeDash: null } as Unit)).toBeUndefined();
});
it('keeps unannounced dashes private', () => {
  expect(during('dain', 'dain_Q')).toBeUndefined();
  expect(during('dain', null)).toBeUndefined();
});
