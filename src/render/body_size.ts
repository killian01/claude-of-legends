// How big a champion is drawn, beside its own body (docs/design/thornfray.md,
// The Hunt): while it hunts it is a giant whoever it is, the small ones grown
// to GIANT_HEIGHT_M and the tall ones by the sim's own share at least,
// swelling past that for a moment as it takes the role, and shrinking back
// when it loses it. A fallen one keeps the size it fell at until it stands
// again. Its bar grows by the share alone, and stands over the head it has
// then. Every other champion is drawn at 1, always. Pure; render/renderer.ts
// scales the body.

import { HUNTER } from '../sim/content/bouts/hunter';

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

// How many times its own height a giant is drawn; `heightM` null for a body
// whose height nobody knows.
export function giantSize(heightM: number | null): number {
  if (heightM === null || heightM <= 0) return GIANT_SHARE;
  return Math.max(GIANT_SHARE, GIANT_HEIGHT_M / heightM);
}

export class BodySize {
  value = 1;
  readonly full: number;
  private giant: boolean | null = null;
  private from = 1;
  private at = 0;
  private fell = false;

  constructor(private readonly heightM: number | null = null) {
    this.full = giantSize(heightM);
  }

  // Of its last frame: it takes the role in front of the viewer.
  took = false;

  // The size its bar is drawn at.
  get bar(): number {
    return 1 + ((this.value - 1) / (this.full - 1)) * (GIANT_SHARE - 1);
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

  // One frame: the size to draw.
  step(nowMs: number, giant: boolean, dead: boolean, still = false): number {
    this.took = false;
    if (dead) {
      this.fell = true;
      return this.value;
    }
    if (this.giant === null || this.fell) {
      // First seen, or back from a fall: as it is, with no way there.
      this.fell = false;
      this.giant = giant;
      this.from = this.value = giant ? this.full : 1;
      return this.value;
    }
    if (giant !== this.giant) {
      this.giant = giant;
      this.from = this.value;
      this.at = nowMs;
      this.took = giant;
    }
    const to = giant ? this.full : 1;
    if (this.value === to && this.from === to) return to;
    const k = Math.min(1, (nowMs - this.at) / (giant ? GROW_MS : SHRINK_MS));
    if (k >= 1) this.from = to;
    const swell = giant && !still ? SWELL * (GIANT_SHARE - 1) * Math.sin(Math.PI * k) * k : 0;
    this.value = k >= 1 ? to : this.from + (to - this.from) * ease(k) + swell;
    return this.value;
  }
}
