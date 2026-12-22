// A Thornfray's round in the battle royale's layer of the HUD (ADR 0035),
// built afresh at each round's start (ui/royale_hud.ts owns it): the top
// line, the line under it and the words over a champion that is out, all of
// ui/bout_text.ts.

import type { FrayStart } from '../net/fray_wire';
import type { SnapRoyale } from '../net/royale_wire';
import { boutOutLine, boutTopLine, boutWinLine } from './bout_text';

export class RoyaleHudBout {
  constructor(readonly start: FrayStart) {}

  topLine(r: SnapRoyale, time: number, compact: boolean): string {
    return boutTopLine(this.start, r, time, compact);
  }

  winLine(r: SnapRoyale): string | null {
    return boutWinLine(this.start, r);
  }

  outLine(place: number | undefined): string {
    return boutOutLine(place);
  }
}
