// How big a champion is drawn, beside its own body (docs/design/thornfray.md,
// The Hunt): while it hunts it stands half again as tall, swelling past that
// for a moment as it takes the role, and shrinks back when it loses it. A
// fallen one keeps the size it fell at until it stands again. Every other
// champion is drawn at 1, always. Pure; render/renderer.ts scales the body.

import { HUNTER } from '../sim/content/bouts/hunter';

export const GIANT_SIZE = HUNTER.body;
export const GROW_MS = 620;
export const SHRINK_MS = 380;
// How far past its size it swells on the way, a share of the growth.
const SWELL = 0.55;

const ease = (k: number): number => k * k * (3 - 2 * k);

export class BodySize {
  value = 1;
  private giant: boolean | null = null;
  private from = 1;
  private at = 0;
  private fell = false;

  // One frame: the size to draw. True in `took` on the frame it takes the
  // role in front of the viewer.
  took = false;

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
      this.from = this.value = giant ? GIANT_SIZE : 1;
      return this.value;
    }
    if (giant !== this.giant) {
      this.giant = giant;
      this.from = this.value;
      this.at = nowMs;
      this.took = giant;
    }
    const to = giant ? GIANT_SIZE : 1;
    if (this.value === to && this.from === to) return to;
    const k = Math.min(1, (nowMs - this.at) / (giant ? GROW_MS : SHRINK_MS));
    if (k >= 1) this.from = to;
    const swell = giant && !still ? SWELL * (GIANT_SIZE - 1) * Math.sin(Math.PI * k) * k : 0;
    this.value = k >= 1 ? to : this.from + (to - this.from) * ease(k) + swell;
    return this.value;
  }
}
