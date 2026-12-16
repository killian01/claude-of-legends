import type { Unit } from '../sim/unit';
import { aspectColor } from './aspect_colors';
import { POST_CSS } from './post_look';

type Health = Pick<Unit, 'hp' | 'maxHp'>;

export function objectiveColor(unit: Pick<Unit, 'kind' | 'aspect' | 'ascendant'>, allied: boolean) {
  if (unit.kind === 'warden') return '#c06ae8';
  if (unit.kind === 'creature') return aspectColor(unit.aspect, unit.ascendant).css;
  if (unit.kind === 'post') return POST_CSS;
  if (unit.kind === 'camp') return '#d8a24f';
  return allied ? '#59a6ed' : '#f25f50';
}

export function activeShield(unit: Pick<Unit, 'statuses'>, now: number): number {
  return unit.statuses.reduce(
    (sum, status) =>
      status.kind === 'shield' && status.until > now ? sum + status.remaining : sum,
    0,
  );
}

export function shieldOverflow({ hp, maxHp }: Health, shield: number): number {
  if (maxHp <= 0) return 0;
  const missing = Math.max(0, maxHp - hp);
  return Math.min(1, Math.max(0, shield - missing) / maxHp);
}

const HOLD_SECONDS = 0.13;
const FADE_SECONDS = 0.35;

export class DamageTrail {
  private lastTime = -Infinity;
  private lastHp = 0;
  private maxHp = 0;
  private peak = 0;
  private target = 0;
  private hitTime = 0;

  reset(): void {
    this.lastTime = -Infinity;
  }

  update({ hp, maxHp }: Health, now: number): number {
    const gap = now - this.lastTime;
    if (gap < 0 || gap > HOLD_SECONDS + FADE_SECONDS || this.maxHp !== maxHp || hp <= 0) {
      this.peak = 0;
    } else if (this.lastHp - hp >= 1) {
      this.peak = Math.max(this.lastHp, this.edge(now));
      this.target = hp;
      this.hitTime = now;
    }
    this.lastTime = now;
    this.maxHp = maxHp;
    this.lastHp = hp;
    if (!this.peak) return 0;
    const edge = this.edge(now);
    if (edge <= hp || maxHp <= 0) {
      this.peak = 0;
      return 0;
    }
    return Math.min(1, edge / maxHp);
  }

  private edge(now: number): number {
    if (!this.peak) return 0;
    const elapsed = Math.max(0, now - this.hitTime - HOLD_SECONDS);
    if (elapsed >= FADE_SECONDS) return 0;
    const remaining = 1 - elapsed / FADE_SECONDS;
    return this.target + (this.peak - this.target) * remaining * remaining;
  }
}
