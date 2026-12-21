// Whether what the page measured between two answers to the server's
// round-trip probe was a match's alone. The page counts its frames from
// its start (frame_rate.ts), the menus' among them, and each answer
// carries the rate since the one before: a seat held half a minute after
// two minutes in a queue and at a champion select was told by its menus,
// drawn at the screen's own rate, and a page that then drew its match at
// twelve frames a second read as a fast one. So the frame rate and the
// longest standstill are told only when a match was being drawn at this
// answer and at the one before, the whole stretch between them a match's.
// The answer after a match comes on screen says nothing: its stretch
// began in a menu, and holds the load.

export class MatchSpan {
  private drewLast = false;

  // Asked once an answer, `drawing` saying whether a match is drawn now.
  whole(drawing: boolean): boolean {
    const whole = drawing && this.drewLast;
    this.drewLast = drawing;
    return whole;
  }
}
