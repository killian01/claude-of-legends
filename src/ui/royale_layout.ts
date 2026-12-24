// Where the battle royale's HUD puts what comes and goes while the
// champion fights, on a desktop (ui/royale_hud.ts and ui/hud.ts draw it):
// the notices' lane left of the bar (the loot as it lands, "Completed:",
// the level) and the first steps' card at the top left. At 960x540 both
// stood in the middle, on the champion and its first fight. Pure numbers
// and the boxes they make on a screen at interface size 1, so a test keeps
// each off the champion, the bar and the hints at every size played.

export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// The keyboard deck is 306px of spells and 26px of frame when stacked.
// At full width the portrait and two rows of loot flank the spells.
// Leave room for a 260px notice beside it at the breakpoint.
export const WIDE_DECK_PX = 1160;
export const STACKED_HALF_PX = 166;
export const WIDE_HALF_PX = 296;
export const NOTES_GAP_PX = 12;

export function barHalfWidth(width: number): number {
  return width >= WIDE_DECK_PX ? WIDE_HALF_PX : STACKED_HALF_PX;
}

export const HINTS_TOP_PX = 12 + 64;

// The notices' lane: its right edge this far left of the screen's middle,
// its foot this high, up to NOTES_MAX notices of up to NOTE_H_PX each (a
// long line wraps to two).
export const NOTES_BOTTOM_PX = 92;
export const NOTES_MAX = 4;
export const NOTE_H_PX = 46;
export const SIDE_MARGIN_PX = 12;

// The first steps' card: its corner, and its width at most STEPS_MAX_W_PX
// and never closer to the middle than STEPS_CLEAR_MIDDLE_PX (the Dusk
// line and the count stand there).
export const STEPS_LEFT_PX = 12;
export const STEPS_TOP_PX = 64;
export const STEPS_MAX_W_PX = 300;
export const STEPS_CLEAR_MIDDLE_PX = 200;
// The card's tallest: the label, three lines and the Hide guide button.
export const STEPS_H_PX = 130;

// The champion on the screen: the camera looks at it, so it stands in the
// middle, its head and its nameplate above.
export function championBox(width: number, height: number): ScreenBox {
  return {
    left: width / 2 - 60,
    top: height / 2 - 90,
    right: width / 2 + 60,
    bottom: height / 2 + 30,
  };
}

export function notesLane(width: number, height: number): ScreenBox {
  const bottom = height - NOTES_BOTTOM_PX;
  return {
    left: SIDE_MARGIN_PX,
    top: bottom - NOTES_MAX * NOTE_H_PX,
    right: width / 2 - barHalfWidth(width) - NOTES_GAP_PX,
    bottom,
  };
}

export function stepsWidth(width: number): number {
  return Math.min(STEPS_MAX_W_PX, width / 2 - STEPS_CLEAR_MIDDLE_PX);
}

export function stepsBox(width: number): ScreenBox {
  return {
    left: STEPS_LEFT_PX,
    top: STEPS_TOP_PX,
    right: STEPS_LEFT_PX + stepsWidth(width),
    bottom: STEPS_TOP_PX + STEPS_H_PX,
  };
}

// A phone's first steps' card: under the top line, its label left out
// (the gold edge says what it is), so it ends above the champion's
// nameplate instead of across it (in the band under the label it reached
// from 96 to 172 px at 844x390, over the head and the health bar). It
// stands between the Menu column at the left and the map at the top right
// (COMPACT_MAP_W_PX wide, as Chrome drew them), at most two lines and the
// Hide guide button beside them (one line drew 33 px, two 41).
export const COMPACT_STEPS_TOP_PX = 60;
export const COMPACT_STEPS_LEFT_PX = 84;
export const COMPACT_STEPS_RIGHT_PX = 140;
// With the thumb controls the allies' portraits stand in a column beside
// the map (ui/combat_hud.ts: 132 px in, 25 wide): the band ends before them.
export const COMPACT_ALLIES_IN_PX = 132;
export const COMPACT_ALLIES_FACE_PX = 25;
export const COMPACT_STEPS_BY_ALLIES_PX = COMPACT_ALLIES_IN_PX + COMPACT_ALLIES_FACE_PX + 8;
export const COMPACT_STEPS_H_PX: readonly [number, number] = [33, 42];
export const COMPACT_MENU_RIGHT_PX = 76;
export const COMPACT_MAP_W_PX = 114;
export const COMPACT_MAP_TOP_PX = 58;

export function compactStepsBox(width: number, lines: 1 | 2 = 2): ScreenBox {
  return {
    left: COMPACT_STEPS_LEFT_PX,
    top: COMPACT_STEPS_TOP_PX,
    right: width - COMPACT_STEPS_RIGHT_PX,
    bottom: COMPACT_STEPS_TOP_PX + (lines === 1 ? COMPACT_STEPS_H_PX[0] : COMPACT_STEPS_H_PX[1]),
  };
}

// A phone's toast (a refused press: a blocked flight, no mana, a buy
// away from the fountain) stands in the same band, the card stepping
// aside while it shows (ui/hud.ts toast-cover): at the desktop's 196 px
// from the bottom it was a wide band across the champion on a phone
// sideways, for the whole of its hold after each refused press. As for
// the card, one line clears the nameplate on every phone, two on the one
// most played; the longest toast takes one line at 812 wide.
export const COMPACT_TOAST_FONT_PX = 12;

export function compactToastBox(width: number, lines: 1 | 2 = 2): ScreenBox {
  return compactStepsBox(width, lines);
}

// The 5v5 on a phone keeps the same card in the same band, and its lane
// card and the nudge (one title and one line, 42 px as Chrome drew
// them) stand under it while a step shows, at the card's own height (one
// line or two) and a small gap: the card stacked under them stood from 146
// to 190 px at 844x390, over the champion itself.
export const COMPACT_UNDER_STEPS_GAP_PX = 4;
export const COMPACT_LANE_CARD_H_PX = 42;

export function compactUnderStepsBox(width: number, lines: 1 | 2 = 2): ScreenBox {
  const top = compactStepsBox(width, lines).bottom + COMPACT_UNDER_STEPS_GAP_PX;
  return {
    left: width / 2 - 160,
    top,
    right: width / 2 + 160,
    bottom: top + COMPACT_LANE_CARD_H_PX,
  };
}

// A phone's announcement ("+5 points. You are on the ladder", "The Dusk
// closes") under the top line, centered, one line at its 20 px: in the
// first steps' band, so the card steps aside while a line shows and comes
// back once it has faded (ui/hud.ts announce-cover), as for the spotlight.
// Drawn over the card, the two read as one smear of words.
export const COMPACT_ANNOUNCE_TOP_PX = 70;
export const COMPACT_ANNOUNCE_LINE_PX = 26;

export function compactAnnounceBox(width: number): ScreenBox {
  return {
    left: width / 4,
    top: COMPACT_ANNOUNCE_TOP_PX,
    right: (width * 3) / 4,
    bottom: COMPACT_ANNOUNCE_TOP_PX + COMPACT_ANNOUNCE_LINE_PX,
  };
}

// The 5v5's announcement on a phone while a target's frame is open (ui/hud.ts
// .hud-target: 46 px down, 52 tall): under the frame, over the champion's
// nameplate, one line of 15 px.
export const COMPACT_UNDER_TARGET_PX = 102;
export const COMPACT_UNDER_TARGET_LINE_PX = 20;

export function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

// The kill feed at the top right (ui/royale_hud.ts): under the K/D/A box,
// a line at most FEED_MAX_W_PX wide (a long name is cut short), up to four
// lines and the "+N elsewhere" fold.
export const FEED_TOP_PX = 62;
export const FEED_RIGHT_PX = 12;
export const FEED_MAX_W_PX = 280;
// A name in the feed at most this wide, so a line with two names and
// their bot marks keeps inside FEED_MAX_W_PX.
export const FEED_NAME_MAX_W_PX = 86;
export const FEED_LINE_H_PX = 27;
export const FEED_LINES = 5;

export function feedBox(width: number): ScreenBox {
  return {
    left: width - FEED_RIGHT_PX - FEED_MAX_W_PX,
    top: FEED_TOP_PX,
    right: width - FEED_RIGHT_PX,
    bottom: FEED_TOP_PX + FEED_LINES * FEED_LINE_H_PX,
  };
}

// A phone's feed: at the right, COMPACT_FEED_TOP_PCT percent of the screen
// down and COMPACT_FEED_TOP_PX more, clear of the map in the corner; with
// the thumb controls, whose map stands at the top right, at
// THUMBS_FEED_TOP_PX. Two kept lines and the fold, each line its height
// and its gap.
export const COMPACT_FEED_TOP_PCT = 40;
export const COMPACT_FEED_TOP_PX = 58;
export const THUMBS_FEED_TOP_PX = 178;
export const COMPACT_FEED_LINE_H_PX = 24;
export const COMPACT_FEED_LINES = 3;

export function compactFeedTop(height: number, thumbs: boolean): number {
  return thumbs ? THUMBS_FEED_TOP_PX : (height * COMPACT_FEED_TOP_PCT) / 100 + COMPACT_FEED_TOP_PX;
}

export function compactFeedBox(width: number, height: number, thumbs: boolean): ScreenBox {
  const top = compactFeedTop(height, thumbs);
  return {
    left: width - FEED_RIGHT_PX - FEED_MAX_W_PX,
    top,
    right: width - FEED_RIGHT_PX,
    bottom: top + COMPACT_FEED_LINES * COMPACT_FEED_LINE_H_PX,
  };
}

// A seat changing hands (ui/seat_lines.ts) is one line of the feed: the
// person's name, then the words, never cut; on a desktop the words a
// little smaller (SEAT_WORDS_EM), a phone's at the feed's size, its column
// having room to spare. The name has the room the words leave rather than
// FEED_NAME_MAX_W_PX, so a Guest's whole "Wanderer 0000" shows; a longer
// name is cut short. The feed's sizes, a line's padding, border and gap,
// and a regular system face's widest average letter in ems as Chrome
// measured the words and the names (the words 0.46 to 0.53, a Guest's
// name 0.59), rounded up.
export const FEED_FONT_PX = 12.5;
export const COMPACT_FEED_FONT_PX = 10.5;
export const SEAT_WORDS_EM = 0.88;
export const FEED_LINE_CHROME_PX = 9 * 2 + 2 + 6;
export const COMPACT_FEED_LINE_CHROME_PX = 7 * 2 + 2 + 6;
export const WORDS_EM_PER_CHAR = 0.54;
export const NAME_EM_PER_CHAR = 0.6;

export function seatLineWidth(name: string, words: string, compact: boolean): number {
  const font = compact ? COMPACT_FEED_FONT_PX : FEED_FONT_PX;
  const wordsEm = compact ? 1 : SEAT_WORDS_EM;
  const chrome = compact ? COMPACT_FEED_LINE_CHROME_PX : FEED_LINE_CHROME_PX;
  return (
    chrome +
    name.length * font * NAME_EM_PER_CHAR +
    words.length * font * wordsEm * WORDS_EM_PER_CHAR
  );
}

// The announcement (ui/hud.ts announce: "You took down Rushlantern", "Two
// Seedfalls have landed"): centered under the top line, and never wider
// than the room between the first steps' card and the feed, with
// ANNOUNCE_GAP_PX either side, so a long one wraps rather than runs under
// the feed (at 960x540 with four lines up, "Rushlantern" read
// "Rushlanterr"). Two lines at most.
export const ANNOUNCE_TOP_PX = 112;
export const ANNOUNCE_GAP_PX = 12;
export const ANNOUNCE_LINE_PX = 32;
export const ANNOUNCE_LINES = 2;

// How far in from each side the widest of the two reaches.
export function announceReach(width: number): number {
  return Math.max(FEED_RIGHT_PX + FEED_MAX_W_PX, STEPS_LEFT_PX + stepsWidth(width));
}

export function announceWidth(width: number): number {
  return width - 2 * (announceReach(width) + ANNOUNCE_GAP_PX);
}

export function announceBox(width: number): ScreenBox {
  const half = announceWidth(width) / 2;
  return {
    left: width / 2 - half,
    top: ANNOUNCE_TOP_PX,
    right: width / 2 + half,
    bottom: ANNOUNCE_TOP_PX + ANNOUNCE_LINES * ANNOUNCE_LINE_PX,
  };
}

// The announcement's max-width as CSS: announceWidth with the card's
// width as the stylesheet computes it (ui/hud.ts).
export function announceMaxWidthCss(): string {
  const steps = `(${STEPS_LEFT_PX}px + min(${STEPS_MAX_W_PX}px, 50% - ${STEPS_CLEAR_MIDDLE_PX}px))`;
  const reach = `max(${FEED_RIGHT_PX + FEED_MAX_W_PX}px, ${steps})`;
  return `calc(100% - 2 * (${reach} + ${ANNOUNCE_GAP_PX}px))`;
}

// The wash over a dead champion (ui/hud.ts .hud-overlay, SLAIN or OUT)
// stands over the field, and the announcement over the wash: SLAIN dimmed
// "Two Seedfalls have landed" under it. The modal screens (the pause
// menu, the end card) stand over both.
export const WASH_Z = 10;
export const ANNOUNCE_Z = 11;
export const MODAL_Z = 41;

// The wash's title and line, centered on the screen.
export function slainBox(width: number, height: number): ScreenBox {
  return {
    left: width / 2 - 260,
    top: height / 2 - 40,
    right: width / 2 + 260,
    bottom: height / 2 + 40,
  };
}

// The spotlight (ui/royale_hud_moments.ts: ABLAZE, WILDFIRE) fades in and
// out over SPOT_FADE_MS. On a phone it stands in the first steps' band, so
// the card is gone from its first frame until its fade out is over: from
// the call for `holdMs` and SPOT_FADE_MS more.
export const SPOT_FADE_MS = 220;

export function spotCoverMs(holdMs: number): number {
  return Math.max(0, holdMs) + SPOT_FADE_MS;
}

// A phone's notices (ui/royale_hud_moments.ts): a loot line wraps in a
// column COMPACT_NOTE_MAX_W_PX wide, but a finished item's line ("Completed:
// Doombrand · Deathmark", the names only on a phone) and "Build complete"
// hold one line, up to COMPACT_DONE_MAX_W_PX wide (border included); the
// chrome is the icon, its gap, the padding and the border.
export const COMPACT_NOTE_MAX_W_PX = 300;
export const COMPACT_DONE_MAX_W_PX = 360;
export const COMPACT_NOTE_FONT_PX = 12.5;
export const COMPACT_NOTE_CHROME_PX = 22 + 8 + 14 + 2;
// A bold system face's widest average letter, in ems.
export const BOLD_EM_PER_CHAR = 0.64;

export function compactNoteWidth(text: string): number {
  return text.length * COMPACT_NOTE_FONT_PX * BOLD_EM_PER_CHAR + COMPACT_NOTE_CHROME_PX;
}

// The top line (ui/royale_hud.ts .br-top) at its fullest, a test's
// worst case: the Dusk's line and the count (its head, all the drop
// shows), the mark's badge and the Dusk's pill under them, the win line
// (ui/royale_win_view.ts) stepping aside for the pill (ui/royale_win_line.ts
// winLineAside); on a phone the line, the count and the badge share a row,
// the win line and the pill the row under it. As Chrome drew them: the
// head 53 px, the badge 22, the win line 18, the pill 25; a phone's row
// 26, its pill 21 beside the win line's 17.
export const TOP_LINE_TOP_PX = 8;
export const TOP_LINE_HALF_W_PX = 170;
export const TOP_LINE_H_PX = 108;
export const TOP_HEAD_H_PX = 54;
export const COMPACT_TOP_LINE_HALF_W_PX = 190;
export const COMPACT_TOP_LINE_H_PX = 52;
export const COMPACT_TOP_HEAD_H_PX = 26;

export function topLineBox(width: number, compact: boolean): ScreenBox {
  const half = compact ? COMPACT_TOP_LINE_HALF_W_PX : TOP_LINE_HALF_W_PX;
  return {
    left: width / 2 - half,
    top: TOP_LINE_TOP_PX,
    right: width / 2 + half,
    bottom: TOP_LINE_TOP_PX + (compact ? COMPACT_TOP_LINE_H_PX : TOP_LINE_H_PX),
  };
}

// The spotlight (ui/royale_hud_moments.ts .br-spot, ABLAZE, WILDFIRE) at
// its biggest: 30 percent down a desktop, under the announcement on a
// phone.
export const SPOT_TOP_SHARE = 0.3;
export const SPOT_HALF_W_PX = 330;
export const SPOT_H_PX = 84;
export const COMPACT_SPOT_TOP_PX = 98;
export const COMPACT_SPOT_HALF_W_PX = 190;
export const COMPACT_SPOT_H_PX = 46;

export function spotBox(width: number, height: number, compact: boolean): ScreenBox {
  const top = compact ? COMPACT_SPOT_TOP_PX : height * SPOT_TOP_SHARE;
  const half = compact ? COMPACT_SPOT_HALF_W_PX : SPOT_HALF_W_PX;
  return {
    left: width / 2 - half,
    top,
    right: width / 2 + half,
    bottom: top + (compact ? COMPACT_SPOT_H_PX : SPOT_H_PX),
  };
}

// A phone's notices' column (ui/royale_hud_moments.ts .br-notes): centered
// over the bar, or with the thumb controls left of the middle between the
// stick and the ability buttons, its foot this high; two notices show, a
// loot line wrapped to two lines at most, a finished item's on one line
// up to COMPACT_DONE_MAX_W_PX wide.
export const COMPACT_NOTES_BOTTOM_PX = 112;
export const THUMBS_NOTES_BOTTOM_PX = 82;
export const THUMBS_NOTES_LEFT_PCT = 44;
export const COMPACT_NOTES_SHOWN = 2;
export const COMPACT_NOTE_H_PX = 40;
export const COMPACT_NOTES_GAP_PX = 6;

export function compactNotesBox(
  width: number,
  height: number,
  thumbs: boolean,
  shown = COMPACT_NOTES_SHOWN,
): ScreenBox {
  const mid = thumbs ? (width * THUMBS_NOTES_LEFT_PCT) / 100 : width / 2;
  const bottom = height - (thumbs ? THUMBS_NOTES_BOTTOM_PX : COMPACT_NOTES_BOTTOM_PX);
  const tall = shown * COMPACT_NOTE_H_PX + (shown - 1) * COMPACT_NOTES_GAP_PX;
  return {
    left: mid - COMPACT_DONE_MAX_W_PX / 2,
    top: bottom - tall,
    right: mid + COMPACT_DONE_MAX_W_PX / 2,
    bottom,
  };
}
