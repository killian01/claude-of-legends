// The brighter part of a held cast earns its stronger effect. Keep it
// tied to the same rank and distances as the effect that will resolve.
import type { CastSpec } from '../sim/combat/casting';

export type AimFocus =
  | { kind: 'line'; from: number }
  | { kind: 'center'; inner: number; outer: number };
export const FOCUS_COLOR = 0xffdc83;

export function aimFocus(spec: CastSpec): AimFocus | undefined {
  if (spec.kind === 'skillshot') {
    for (const effect of spec.onHit) {
      if (
        effect.kind === 'conditional' &&
        effect.when.kind === 'distanceAtLeast' &&
        effect.when.distance > 0 &&
        effect.when.distance < spec.range
      ) {
        return { kind: 'line', from: effect.when.distance };
      }
    }
  }
  if (spec.kind !== 'dash' && spec.kind !== 'zone') return;
  const outer = spec.kind === 'dash' ? spec.landRadius : spec.radius;
  const effects = spec.kind === 'dash' ? spec.onLand : spec.onDetonate;
  if (!outer || !effects) return;
  for (const effect of effects) {
    if (
      effect.kind === 'conditional' &&
      effect.when.kind === 'withinCenter' &&
      effect.when.radius > 0 &&
      effect.when.radius < outer
    ) {
      return { kind: 'center', inner: effect.when.radius, outer };
    }
  }
}
