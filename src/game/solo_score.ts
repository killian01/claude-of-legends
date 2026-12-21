// A practice target survives a closed tab, even without a result. The
// server alone decides records, missions and mastery. One small integer
// per released champion on this browser, with no identity or match key.
import type { SnapRoyale } from '../net/royale_wire';
import { CHAMPION_LIST } from '../sim/content/champions';

const roster = new Set(CHAMPION_LIST.map((c) => c.id));
const key = (id: string) => `col.solo.${id}`;
const valid = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= 1000;

// If storage is unavailable or full, keep the target for this page.
const volatile = new Map<string, number>();
export function lastSoloScore(id: string): number | null {
  if (!roster.has(id)) return null;
  const cached = volatile.get(id);
  if (cached !== undefined) return cached;
  try {
    const score = Number(localStorage.getItem(key(id)));
    return valid(score) ? score : null;
  } catch {
    return null;
  }
}

type Snapshot = Pick<SnapRoyale, 'v' | 'st' | 'cw' | 'tf' | 'score' | 'creditedScore'>;
function personal(r?: Snapshot | null): number {
  if (r?.v !== 'respawn' || r.cw || r.tf || r.st === 'drop') return 0;
  return r.creditedScore ?? r.score ?? 0;
}

// One instance per live Solo presentation, kept across socket redials.
// Freeze the target before observing any points. A page reload may open
// on a held seat with points already scored. Aim for the next point there.
export class SoloScore {
  readonly previous: number | null;
  private saved = 0;

  constructor(
    private readonly champion: string,
    replay: number | null,
    first?: Snapshot | null,
  ) {
    const held = personal(first);
    this.previous = replay ?? (valid(held) ? held : lastSoloScore(champion));
  }

  observe(r?: Snapshot): void {
    this.save(personal(r));
  }

  // A later game can finish below an earlier one. Within a seat, only
  // write a confirmed increase. A zero or a bot's score changes nothing.
  save(score: number | null): void {
    if (score === null || score <= this.saved || !valid(score) || !roster.has(this.champion))
      return;
    this.saved = score;
    try {
      localStorage.setItem(key(this.champion), String(score));
      volatile.delete(this.champion);
    } catch {
      volatile.set(this.champion, score);
    }
  }
}
