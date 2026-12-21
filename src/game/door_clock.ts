// How long a match took to show, by the page's own clock: from the moment
// the player was sent to wait for it (the click that chose a battle royale,
// the server's word that a 5v5 starts) to its first picture. The seat
// report's load time (server/seat_report.ts) starts at the seat, which a
// battle royale opens only once its downloads are in: the longest part of
// that wait was the one nothing counted. Time spent with the tab in the
// background is left out: a person who looked away did not wait that long
// for a picture. Pure but for the clock it is handed, so
// tests/door_clock.test.ts can drive it.

export class DoorClock {
  private openedAt: number | null = null;
  private hiddenAt: number | null = null;
  private hiddenMs = 0;

  // The wait starts, at `now` ms; `hidden`: the tab is in the background.
  open(now: number, hidden = false): void {
    this.openedAt = now;
    this.hiddenMs = 0;
    this.hiddenAt = hidden ? now : null;
  }

  // The tab went to the background, or came back.
  seen(now: number, hidden: boolean): void {
    if (this.openedAt === null) return;
    if (hidden) {
      if (this.hiddenAt === null) this.hiddenAt = now;
    } else if (this.hiddenAt !== null) {
      this.hiddenMs += now - this.hiddenAt;
      this.hiddenAt = null;
    }
  }

  // The first picture: the ms waited in view, told once; null when no wait
  // was started (a second picture, a match with no door).
  drawn(now: number): number | null {
    if (this.openedAt === null) return null;
    this.seen(now, false);
    const ms = Math.max(0, Math.round(now - this.openedAt - this.hiddenMs));
    this.openedAt = null;
    return ms;
  }

  // The wait is called off: the match never opened.
  close(): void {
    this.openedAt = null;
  }
}
