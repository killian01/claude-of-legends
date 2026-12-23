// How big a champion is drawn, beside its own body (docs/design/thornfray.md,
// The Hunt): while it hunts it is a giant whoever it is, the small ones grown
// to GIANT_HEIGHT_M and the tall ones by the sim's own share at least,
// swelling past that for a moment as it takes the role, and shrinking back
// when it loses it. A fallen one keeps the size it fell at until it stands
// again. Its bar grows by the share alone, and stands over the head it has
// then. In a Thornfray what its takedowns made of it (CONTEXT.md: Stature)
// grows the body too, by the sim's own share and with the same swell, and its
// bar not at all. Every other champion is drawn at 1, always. Pure;
// render/renderer.ts scales the body.

import { HUNTER } from '../sim/content/bouts/hunter';
import { STATURE, statureShares } from '../sim/content/bouts/stature';

// The share a giant's bar and its hit body grow by.
export const GIANT_SHARE = HUNTER.body;
// The least a giant stands: the ordinary champions are about four meters
// tall, the small ones one and a half to two and a half.
export const GIANT_HEIGHT_M = 5;
export const GROW_MS = 620;
export const SHRINK_MS = 380;
// How far past its size it swells on the way, a share of the growth.
const SWELL = 0.55;

const ease = (k: number): number => k * k * (3 - 2 * k);

// How many times its size a champion's stature makes it.
export function grownSize(steps: number): number {
  return statureShares(STATURE, steps).body;
}

// How far past its new size a step's growth swells.
const STEP_SWELL = 0.12;

// How many times its own height a giant is drawn; `heightM` null for a body
// whose height nobody knows.
export function giantSize(heightM: number | null): number {
  if (heightM === null || heightM <= 0) return GIANT_SHARE;
  return Math.max(GIANT_SHARE, GIANT_HEIGHT_M / heightM);
}

export class BodySize {
  value = 1;
  readonly full: number;
  // What of it is the role's, and what is its stature's.
  private role = 1;
  private grown = 1;
  private steps: number | null = null;
  private grownFrom = 1;
  private grownAt = 0;
  private giant: boolean | null = null;
  private from = 1;
  private at = 0;
  private fell = false;

  constructor(readonly heightM: number | null = null) {
    this.full = giantSize(heightM);
  }

  // Of its last frame: it takes the role in front of the viewer.
  took = false;

  // The size its bar is drawn at.
  get bar(): number {
    return 1 + ((this.role - 1) / (this.full - 1)) * (GIANT_SHARE - 1);
  }

  // What hangs over the head hangs from the body's own group: its scale
  // there, and how far it is lifted, so that it stands as far over the head
  // of the giant as over the champion's, by the bar's size.
  get over(): { scale: number; lift: number } {
    const scale = this.bar / this.value;
    return { scale, lift: (this.heightM ?? 0) * (1 - scale) };
  }

  // Where a height of the overhead (the bar's, a mark's) is, in meters over
  // the feet.
  overhead(y: number): number {
    const { scale, lift } = this.over;
    return (lift + y * scale) * this.value;
  }

  // One frame: the size to draw. `steps`, its stature.
  step(nowMs: number, giant: boolean, dead: boolean, still = false, steps = 0): number {
    this.took = false;
    if (dead) {
      this.fell = true;
      return this.value;
    }
    if (this.giant === null || this.fell) {
      // First seen, or back from a fall: as it is, with no way there.
      this.fell = false;
      this.giant = giant;
      this.from = this.role = giant ? this.full : 1;
      this.steps = steps;
      this.grownFrom = this.grown = grownSize(steps);
      this.value = this.role * this.grown;
      return this.value;
    }
    this.role = this.roleAt(nowMs, giant, still);
    this.grown = this.grownTo(nowMs, steps, still);
    this.value = this.role * this.grown;
    return this.value;
  }

  private roleAt(nowMs: number, giant: boolean, still: boolean): number {
    if (giant !== this.giant) {
      this.giant = giant;
      this.from = this.role;
      this.at = nowMs;
      this.took = giant;
    }
    const to = giant ? this.full : 1;
    if (this.role === to && this.from === to) return to;
    const k = Math.min(1, (nowMs - this.at) / (giant ? GROW_MS : SHRINK_MS));
    if (k >= 1) this.from = to;
    const swell = giant && !still ? SWELL * (GIANT_SHARE - 1) * Math.sin(Math.PI * k) * k : 0;
    return k >= 1 ? to : this.from + (to - this.from) * ease(k) + swell;
  }

  private grownTo(nowMs: number, steps: number, still: boolean): number {
    if (steps !== this.steps) {
      this.grownFrom = this.grown;
      this.grownAt = nowMs;
      this.steps = steps;
    }
    const to = grownSize(steps);
    const k = Math.min(1, (nowMs - this.grownAt) / GROW_MS);
    if (k >= 1 || (this.grown === to && this.grownFrom === to)) return to;
    const swell = to > this.grownFrom && !still ? STEP_SWELL * Math.sin(Math.PI * k) * (1 - k) : 0;
    return this.grownFrom + (to - this.grownFrom) * ease(k) + swell;
  }
}
