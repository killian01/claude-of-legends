import type { Unit } from '../sim/unit';

// Only the named trail is public. Endpoints and pursuit targets stay on the server.
const announced = ['fenn_Q', 'fenn_R', 'ashvyn_W', 'vesk_E', 'rhoka_Q'] as const;
// Pursuit carries no effect tag in the simulation.
const pursuit = { champion: 'ostrand', tag: 'ostrand_E' } as const;

export type VisibleTrail = (typeof announced)[number] | typeof pursuit.tag;

export function visibleTrail(unit: Readonly<Unit>): VisibleTrail | undefined {
  const dash = unit.activeDash;
  if (!dash) return;
  const tag = announced.find((name) => name === dash.vfx);
  return tag ?? (unit.championId === pursuit.champion ? pursuit.tag : undefined);
}
