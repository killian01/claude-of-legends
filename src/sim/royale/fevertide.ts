// Respawn's Fevertide (CONTEXT.md; docs/design/fevertide.md): once a match,
// called FEVERTIDE_CALL_S ahead, the sap runs hot for FEVERTIDE_LASTS_S and
// every spell a champion casts while it lasts comes back in
// FEVERTIDE_COOLDOWN_SCALE of its time and gives back FEVERTIDE_MANA_BACK
// of its mana, for people and bots alike. The rule
// reads the tick's 'cast' events after the deaths, so the cooldown the cast
// just set is shortened on the same tick, before any order can read it. A
// spell's charges keep their own clock. One life and the Thornfray have
// none of it. The mode calls stepFevertide from stepAfterDeaths; the clock
// is the landing's alone, so a restored checkpoint tells each step once.

import {
  FEVERTIDE_AT_S,
  FEVERTIDE_CALL_S,
  FEVERTIDE_COOLDOWN_SCALE,
  FEVERTIDE_LASTS_S,
  FEVERTIDE_MANA_BACK,
} from '../content/royale_events';
import type { ObsRoyale } from '../policy';
import type { Sim } from '../sim';
import { DT } from '../types';
import type { RoyaleMode } from './mode';
import type { FevertideStep, RoyaleStage, RoyaleVariant } from './types';

export interface FevertideClock {
  variant: RoyaleVariant;
  stage: RoyaleStage;
  // Sim time the drop ends (everyone lands).
  dropEndsAt: number;
}

// When it is called, begins and ends, in sim time.
export function fevertideTimes(dropEndsAt: number): { calledAt: number; from: number; to: number } {
  const from = dropEndsAt + FEVERTIDE_AT_S;
  return { calledAt: from - FEVERTIDE_CALL_S, from, to: from + FEVERTIDE_LASTS_S };
}

// Whether the Fevertide runs at sim time `time`.
export function fevertideOn(c: FevertideClock, time: number): boolean {
  if (c.variant !== 'respawn' || c.stage !== 'play') return false;
  const t = fevertideTimes(c.dropEndsAt);
  return time + 1e-9 >= t.from && time < t.to - 1e-9;
}

// The step told on the tick at `time`, if one is.
export function fevertideStep(c: FevertideClock, time: number): FevertideStep | null {
  if (c.variant !== 'respawn' || c.stage !== 'play') return null;
  const t = fevertideTimes(c.dropEndsAt);
  const crossed = (at: number) => time + 1e-9 >= at && time - DT + 1e-9 < at;
  if (crossed(t.calledAt)) return 'called';
  if (crossed(t.from)) return 'begins';
  if (crossed(t.to)) return 'ends';
  return null;
}

// After the deaths: tell the step, and while it runs, shorten the cooldown
// every champion's cast set on this tick.
export function stepFevertide(mode: RoyaleMode, sim: Sim): void {
  if (!mode.fevertide || mode.bout) return;
  const s = mode.state;
  const step = fevertideStep(s, sim.time);
  if (step) {
    sim.pushEvent({ type: 'royale_fevertide', step, endsAt: fevertideTimes(s.dropEndsAt).to });
  }
  if (!fevertideOn(s, sim.time)) return;
  for (const ev of sim.tickEvents()) {
    // A recast's second press paid nothing: nothing to halve or give back.
    if (ev.type !== 'cast' || ev.recast) continue;
    const u = sim.units.get(ev.unitId);
    if (u?.kind !== 'champion') continue;
    const readyAt = u.cooldowns[ev.key];
    if (readyAt !== undefined && readyAt > sim.time) {
      u.cooldowns[ev.key] = sim.time + (readyAt - sim.time) * FEVERTIDE_COOLDOWN_SCALE;
    }
    const cost = u.champion?.abilities[ev.key]?.manaCost ?? 0;
    if (cost > 0) u.mana = Math.min(u.maxMana, u.mana + cost * FEVERTIDE_MANA_BACK);
  }
}

// What every champion knows of it (ObsRoyale.fevertide, additive v0 field):
// from its call to its end, the sim time it ends; absent otherwise. Public
// like the call itself, which the banner tells every champion.
export function observeFevertide(mode: RoyaleMode, sim: Sim): Pick<ObsRoyale, 'fevertide'> {
  const s = mode.state;
  if (!mode.fevertide || mode.bout || s.variant !== 'respawn' || s.stage !== 'play') return {};
  const t = fevertideTimes(s.dropEndsAt);
  if (sim.time + 1e-9 < t.calledAt || sim.time >= t.to - 1e-9) return {};
  return { fevertide: t.to };
}
