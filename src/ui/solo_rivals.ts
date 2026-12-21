// Solo Respawn. The server counts connected people including this seat.
// A late arrival never gets their own player_joined, and either page can
// miss the feed under its loading screen. Both see the same count.
import type { SnapRoyale } from '../net/royale_wire';

import { HumanArrival } from './human_arrival';

type Population = Pick<SnapRoyale, 'people' | 'st' | 'v' | 'tf' | 'cw'>;

export function humanRivals(r: Population): number {
  if (
    r.st !== 'play' ||
    r.v !== 'respawn' ||
    r.tf ||
    r.cw ||
    !Number.isInteger(r.people) ||
    r.people < 2
  )
    return 0;
  return r.people - 1;
}

export class SoloRivals {
  private readonly arrival = new HumanArrival();

  step(r: Population, time: number, covered: boolean, chime?: () => void): string | null {
    if (r.st !== 'play') return null;
    return this.arrival.notice(0, humanRivals(r), time, covered, chime);
  }
}
