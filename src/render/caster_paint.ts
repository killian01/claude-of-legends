// Whose paint a cast takes (CONTEXT.md: Earned skin): the caster's champion
// and skin, remembered once the caster was seen, so what it left behind keeps
// its colour after it walked into the fog. Kept per world's table of units.

import { type Paint, paintOf } from './dye';

interface Caster {
  id: number;
  championId?: string | null;
  skin: number;
}

type Units = { get(id: number): Caster | undefined };

const seen = new WeakMap<Units, Map<number, Paint | null>>();

// A unit's own casts; null for anything that is not a champion in an earned
// skin.
export function unitPaint(units: Units, id: number): Paint | null {
  const unit = units.get(id);
  if (!unit) return seen.get(units)?.get(id) ?? null;
  const paint = unit.championId ? paintOf(unit.championId, unit.skin) : null;
  let kept = seen.get(units);
  if (!kept) {
    kept = new Map();
    seen.set(units, kept);
  }
  kept.set(id, paint);
  return paint;
}

// A projectile or a zone: the skin a mirror was told with it, else its
// caster's. A sigil is nobody's skin.
export function castPaint(
  units: Units,
  tag: string | null,
  sourceId: number,
  casterSkin: number | undefined,
): Paint | null {
  if (tag?.startsWith('sigil_')) return null;
  if (tag && casterSkin !== undefined) return paintOf(tag.split('_')[0], casterSkin);
  return unitPaint(units, sourceId);
}

const dyed = new WeakSet<object>();

// The effects spawned from here take this paint; null takes off one that was
// put on, and says nothing to an engine that holds none.
export function paintEffects(
  fx: { paintAs(paint: Paint | null): void },
  paint: Paint | null,
): void {
  if (paint) dyed.add(fx);
  else if (!fx || !dyed.delete(fx)) return;
  fx.paintAs(paint);
}
