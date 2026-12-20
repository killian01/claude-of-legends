// Whether this frame draws the match, or yields it to the page's messages.
// A page whose every frame takes a third of a second to draw (a computer
// drawing in software, at two to four frames a second) reads its socket
// only between frames, a few messages each: the server's twenty snapshots
// a second piled up, and the world on screen fell ten and twenty seconds
// behind the match, the enemies standing where they had been. Leaving out
// the 3D draw of a frame while the snapshots arrive that late lets the page
// read them: the world shown stays within a second of the match, and the
// frames drawn show where things are now.
//
// A frame is left out only when all three hold: the last two frames drawn
// each took a tenth of a second or more (a page drawing smoothly never
// yields, and one slow frame there is a hitch, not a slow page: a hitch
// with its snapshots read late behind it could freeze a smooth picture
// for up to a second; a frame under the tenth but over half of it breaks
// no run, so a slow page whose frames jitter round the line still yields,
// and a gap of a second or more, a hidden tab or the time between two
// matches, is no frame drawn at all), the newest snapshot came behind the quickest
// recent trip by more than the line (snap_pacer.ts), heard lately, and a
// frame was drawn within the last second (one is always drawn by then).
// Pure: the clock is handed in.

import type { SnapLag } from '../net/paced_snaps';

export const YIELD_RULES = {
  slowDrawMs: 100, // a drawn frame this long or longer: the page draws under ten a second
  behindMs: 400, // the newest snapshot this far behind the quickest trip: the page reads late
  slowRun: 2, // drawn frames in a row this slow: one alone is a hitch
  quickDrawMs: 50, // a drawn frame this quick ends a run of slow ones
  heardMs: 2000, // a lag heard longer ago than this is no longer the page's
  longestMs: 1000, // never longer than this without a frame drawn
};

export class DrawYield implements SnapLag {
  private behind = 0;
  private heardAt = Number.NEGATIVE_INFINITY;
  // Drawn frames in a row that took slowDrawMs or more, each from its
  // start to the frame after it.
  private slow = 0;
  private frameAt: number | null = null;
  private drewLast = false;
  private drewAt = Number.NEGATIVE_INFINITY;
  private left = 0;

  // A snapshot arrived `behindMs` behind the quickest recent trip.
  heard(behindMs: number, now: number): void {
    this.behind = behindMs;
    this.heardAt = now;
  }

  // The match screen is done: what it heard and measured is forgotten.
  clear(): void {
    this.behind = 0;
    this.heardAt = Number.NEGATIVE_INFINITY;
    this.slow = 0;
    this.frameAt = null;
    this.drewLast = false;
  }

  // Asked once a frame, at the frame's time: true when it draws.
  draws(now: number): boolean {
    if (this.drewLast && this.frameAt !== null) {
      const took = now - this.frameAt;
      if (took < YIELD_RULES.quickDrawMs) this.slow = 0;
      else if (took >= YIELD_RULES.slowDrawMs && took < YIELD_RULES.longestMs) this.slow++;
    }
    this.frameAt = now;
    const yields =
      this.slow >= YIELD_RULES.slowRun &&
      this.behind > YIELD_RULES.behindMs &&
      now - this.heardAt <= YIELD_RULES.heardMs &&
      now - this.drewAt < YIELD_RULES.longestMs;
    this.drewLast = !yields;
    if (yields) this.left++;
    else this.drewAt = now;
    return !yields;
  }

  // Frames left out so far.
  get yielded(): number {
    return this.left;
  }
}

// The page's own: every online match screen's snapshots tell it, the
// match's frame loop asks it.
export const pageYield = new DrawYield();
