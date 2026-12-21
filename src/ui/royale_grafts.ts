// The Graft cards, decided (CONTEXT.md: Graft; ADR 0032): what each of the
// three cards of an open offer says (its key, name, grade, what the grade
// does, its line, and for a Sprout what it adds to the own champion now),
// the title over them, when they fold into the chip (put off, a fight, or
// the first seconds after landing),
// the key a press picks, the names the end card lists, and where the cards
// and the chip stand on a screen, as boxes a test checks. The offer never
// runs out. Pure; ui/royale_hud_grafts.ts draws it.

import type { SnapGraftOffer } from '../net/royale_wire';
import {
  BLOODSAP_HEAL,
  GRAFTS,
  graftStacks,
  HUNTERS_EYE_ABOVE,
  HUNTERS_EYE_BONUS,
  LAST_RUSH_EVERY_S,
  LAST_RUSH_LASTS_S,
  LAST_RUSH_SPEED,
  LAST_RUSH_UNDER,
  SECOND_BREATH_AFTER_S,
  SECOND_BREATH_HEAL,
} from '../sim/content/grafts';
import type { GraftGrade } from '../sim/royale/types';
import { championBox, type ScreenBox } from './royale_layout';
import { foldForFight } from './royale_steps';

export const GRADE_NAMES: Readonly<Record<GraftGrade, string>> = {
  sprout: 'Sprout',
  bough: 'Bough',
  heartwood: 'Heartwood',
};

// The grade's color on a card and the chip.
export const GRADE_COLORS: Readonly<Record<GraftGrade, string>> = {
  sprout: '#7ad35a',
  bough: '#e8c45a',
  heartwood: '#b98af0',
};

export interface GraftCardView {
  id: string;
  key: string;
  name: string;
  grade: GraftGrade;
  hint: string;
  text: string;
  // What a Sprout adds to the own champion now ("+18 attack damage"),
  // null for anything else or when unknown.
  delta: string | null;
}

// The own champion as the cards read it: its attack damage, its maximum
// health and the Grafts it holds.
export interface GraftReader {
  ad: number;
  maxHp: number;
  grafts: readonly string[];
}

function sproutDelta(id: string, me: GraftReader | null): string | null {
  const stat = GRAFTS[id]?.stat;
  if (!stat || !me) return null;
  // The numbers now carry the stacks held: one more adds the base share.
  const of = (now: number, share: number | undefined): number => {
    if (!share || now <= 0) return 0;
    return (now / (1 + share * graftStacks(me, id))) * share;
  };
  if (stat.ad) {
    const n = Math.round(of(me.ad, stat.ad));
    return n > 0 ? `+${n} attack damage now` : null;
  }
  if (stat.hp) {
    const n = Math.round(of(me.maxHp, stat.hp));
    return n > 0 ? `+${n} health now` : null;
  }
  return null;
}

// A Bough's grade line has room for a move to try. Keep the effect on the
// line below it, so the three choices still fit across a phone.
const BOUGH_MOVES: Readonly<Record<string, string>> = {
  hunters_eye: 'Strike first',
  bloodsap: 'Finish a foe',
  second_breath: 'Back off',
  last_rush: 'Chase or flee',
  stoneblood: 'Stay in combat',
  thornhide: 'Trade hits',
  quakestep: 'Jump from pads',
  dusksap: 'Skirt the Dusk',
  giantfell: 'Hunt giants',
};

const pct = (share: number): string => `${Math.round(share * 100)}%`;
const BOUGH_EFFECTS: Readonly<Record<string, string>> = {
  // The heal falls off on a streak (royale/mode.ts onDeath).
  bloodsap: `A kill heals up to ${pct(BLOODSAP_HEAL)} of max health.`,
  second_breath: `In light, heal ${pct(SECOND_BREATH_HEAL)}/s after ${SECOND_BREATH_AFTER_S}s out of combat.`,
  last_rush: `Drop below ${pct(LAST_RUSH_UNDER)} HP. +${pct(LAST_RUSH_SPEED)} speed for ${LAST_RUSH_LASTS_S}s, once per ${LAST_RUSH_EVERY_S}s.`,
};

export function graftNotice(id: string): string {
  const name = GRAFTS[id]?.name ?? id;
  const move = BOUGH_MOVES[id];
  return move ? `${name} · ${move}` : `Graft: ${name}`;
}

export function graftCards(offer: SnapGraftOffer, me: GraftReader | null): GraftCardView[] {
  return offer.c.map((id, i) => {
    const def = GRAFTS[id];
    const grade = def?.grade ?? offer.g;
    return {
      id,
      key: String(i + 1),
      name: def?.name ?? id,
      grade,
      hint: BOUGH_MOVES[id] ?? GRADE_HINTS[grade],
      text: BOUGH_EFFECTS[id] ?? def?.text ?? '',
      delta: sproutDelta(id, me),
    };
  });
}

// The cards' title, and what each grade does, in words a newcomer reads
// (the maintainer, 2026-10-04: "on comprend pas").
export const GRAFT_TITLE = 'Choose a Graft';
export const GRAFT_SUBTITLE = 'A power for the rest of this match. Take your time.';

export function graftSwap(offer: SnapGraftOffer): string | null {
  const id = offer.prev === undefined ? undefined : offer.c[offer.prev];
  const name = id && GRAFTS[id]?.name;
  return name ? `Take ${name} again or switch.` : null;
}

// A Thornfray's prize (ADR 0035, PRIZE_LASTS): a power for the bout it
// leads into, or for the rest of the match.
export function prizeSubtitle(lasts: 'next' | 'all'): string {
  return lasts === 'next'
    ? 'A power for the next bout. Take your time.'
    : 'A power for the rest of this match. Take your time.';
}
export const GRADE_HINTS: Readonly<Record<GraftGrade, string>> = {
  sprout: 'Stat boost, stacks twice',
  bough: 'Changes a rule',
  heartwood: 'Changes your spells',
};

// The folded chip's words: the cards wait, with no time limit.
export function graftChip(): string {
  return GRAFT_TITLE;
}

// Two real options in the current hand. A late arrival can inherit a
// different offer, or run out of eligible Boughs.
export function graftPreview(cards: readonly string[]): string | null {
  if (cards.includes('hunters_eye')) {
    if (cards.includes('second_breath')) return 'Damage or healing';
    if (cards.includes('last_rush')) return 'Damage or speed';
  }
  if (cards.includes('bloodsap')) {
    if (cards.includes('second_breath')) return 'Heal on kill or rest';
    if (cards.includes('last_rush')) return 'Healing or speed';
  }
  return null;
}

// Show the condition to try, without claiming it has fired.
export const GRAFT_REMINDERS: Readonly<Record<string, string>> = {
  hunters_eye: `+${pct(HUNTERS_EYE_BONUS)} vs foes over ${pct(HUNTERS_EYE_ABOVE)}`,
  bloodsap: `Kill to heal up to ${pct(BLOODSAP_HEAL)}`,
  second_breath: `Rest ${SECOND_BREATH_AFTER_S}s in light to heal`,
  last_rush: `Speed below ${pct(LAST_RUSH_UNDER)} HP`,
};

// The cards wait this long after the champion lands, folded into the chip:
// the first seconds are for the fight and the caches. Open, they covered
// the top third of a desktop and half a phone, over the first fight.
export const GRAFT_SETTLE_S = 12;

// Whether the cards fold into the chip: only on Later during the drop;
// otherwise when the person put them off (Later), is in a fight (a hit in
// the last FIGHT_FOLD_S), landed less than GRAFT_SETTLE_S ago, or waits
// to come back in Respawn (`waiting`: the death wash's lines and the globe
// of where to come back are the wait's, and the cards open over the top
// third of a desktop and half a phone covered them), on a phone as on a
// desktop, unless they opened them again from the chip. On a phone
// (`compact`) in play they stay in the chip until it is tapped: the row
// there stands over the champion's nameplate and health bar (at 844x390
// it ends at 188 px, the champion's box starts at 105 px), and it would
// open by itself over every quiet moment. A short desktop window
// (`compact` too: ui/short_window.ts, under SHORT_MAX_H_PX rows) does the
// same: there the row ends below the top of the champion (at 960x540 the
// row reaches 258 px, the champion stands from 180 px), so the cards open
// over it. Over the globe in the drop they open on a phone too.
// The offer never runs out, so folding costs nothing but the look.
export function graftFolded(
  sinceHit: number | null,
  dropping: boolean,
  putOff: boolean,
  reopened: boolean,
  sinceLanding: number | null,
  waiting = false,
  compact = false,
): boolean {
  if (reopened) return false;
  if (dropping) return putOff;
  const settling = sinceLanding !== null && sinceLanding < GRAFT_SETTLE_S;
  return compact || putOff || waiting || foldForFight(sinceHit, true) || settling;
}

// The card a key picks: 1, 2 and 3 on the top row or the number pad.
export function cardOfKey(key: string): 0 | 1 | 2 | null {
  return key === '1' ? 0 : key === '2' ? 1 : key === '3' ? 2 : null;
}

// The Grafts as the end card lists them: names in the order taken, a
// Sprout's second stack shown once with x2.
export function graftNames(ids: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const id of ids) {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    const name = GRAFTS[id]?.name ?? id;
    if (n === 1) out.push(name);
    else out[out.indexOf(name)] = `${name} x${n}`;
  }
  return out;
}

// Where the cards stand, at interface size 1: a row of three big cards
// across the top of the view, under the top line, the title above them,
// so the world and the champion's body stay in sight below (the
// maintainer: "faut quand meme qu'on voit le jeu"). A phone uses the same
// row, smaller, its title under the Dusk's pill (at 54 px the pill
// touched it; ui/royale_layout.ts topLineBox).
export const DESK_CARD_W_PX = 248;
export const DESK_CARD_H_PX = 132;
export const DESK_TOP_PX = 96;
export const PHONE_CARD_W_PX = 222;
export const PHONE_CARD_H_PX = 104;
export const PHONE_TOP_PX = 62;
export const TITLE_H_PX = 30;
export const PHONE_TITLE_H_PX = 22;
export const CARD_GAP_PX = 12;
export const PHONE_CARD_GAP_PX = 8;
// The folded chip: in the top left corner, on a desktop as on a phone,
// above the first steps' card and the thumbs' hints. Under the top line
// in the middle it stood where the announcements come (at 112 px, over
// it from the first takedown) and the mark's badge and the Dusk's pill
// stack; above a phone's bar it stood on the notices ("Completed:").
export const CHIP_LEFT_PX = 12;
export const CHIP_TOP_PX = 8;
export const CHIP_W_PX = 150;
export const CHIP_H_PX = 30;

export function cardsBox(width: number, compact: boolean): ScreenBox {
  const w = compact ? PHONE_CARD_W_PX : DESK_CARD_W_PX;
  const h = compact ? PHONE_CARD_H_PX : DESK_CARD_H_PX;
  const gap = compact ? PHONE_CARD_GAP_PX : CARD_GAP_PX;
  const top = (compact ? PHONE_TOP_PX : DESK_TOP_PX) + (compact ? PHONE_TITLE_H_PX : TITLE_H_PX);
  const row = 3 * w + 2 * gap;
  return { left: width / 2 - row / 2, top, right: width / 2 + row / 2, bottom: top + h };
}

// The whole of the open cards: the title over the row, and on a phone the
// Later button under it (its margin and its height), what the edge
// arrows' lines keep off (ui/royale_edges.ts layoutArrows covers). On a
// desktop Later stands on the title's line instead: under the row it came
// down on the champion's nameplate at 720 rows.
export const PHONE_LATER_H_PX = 34;

export function cardsCoverBox(width: number, compact: boolean): ScreenBox {
  const row = cardsBox(width, compact);
  return {
    left: row.left,
    top: compact ? PHONE_TOP_PX : DESK_TOP_PX,
    right: row.right,
    bottom: compact ? row.bottom + PHONE_LATER_H_PX : row.bottom,
  };
}

// The Later button alone, at most LATER_W_PX wide: on a desktop at the
// right end of the title's line, clear of the title's words (at 960 wide
// they end at 753 px, the button starts at 768); on a phone centered
// under the row. The room either side of it under the row is free (the
// feed stands there while the cards are open, ui/royale_cards_room.ts).
export const LATER_W_PX = 96;

export function laterBox(width: number, compact: boolean): ScreenBox {
  const row = cardsBox(width, compact);
  if (!compact) {
    return { left: row.right - LATER_W_PX, top: DESK_TOP_PX, right: row.right, bottom: row.top };
  }
  return {
    left: width / 2 - LATER_W_PX / 2,
    top: row.bottom,
    right: width / 2 + LATER_W_PX / 2,
    bottom: row.bottom + PHONE_LATER_H_PX,
  };
}

// The title's line over the row, as wide as the row.
export function titleBox(width: number, compact: boolean): ScreenBox {
  const row = cardsBox(width, compact);
  return {
    left: row.left,
    top: compact ? PHONE_TOP_PX : DESK_TOP_PX,
    right: row.right,
    bottom: row.top,
  };
}

// What steps aside while the cards are open: the first steps' card and
// the controls' hints, which the cards' row stands over (at 960x540 the
// card's right end, on a phone the whole card and the thumbs' hints) and
// which showed through them.
export const CARDS_ASIDE: readonly string[] = ['.hud-steps', '.hud-hints'];

export function chipBox(_width: number, _height: number, _compact: boolean): ScreenBox {
  return {
    left: CHIP_LEFT_PX,
    top: CHIP_TOP_PX,
    right: CHIP_LEFT_PX + CHIP_W_PX,
    bottom: CHIP_TOP_PX + CHIP_H_PX,
  };
}

// Whether the champion's body stays in sight under the cards: the row ends
// above the middle of the screen, where the camera holds the champion.
export function cardsLeaveChampionInSight(
  width: number,
  height: number,
  compact: boolean,
): boolean {
  return cardsBox(width, compact).bottom <= championBox(width, height).bottom - 30;
}
