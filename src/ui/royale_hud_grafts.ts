// The Graft cards over the battle royale's screen (CONTEXT.md: Graft; ADR
// 0032), mounted by ui/royale_hud.ts: the open offer's three big cards in a
// row across the top of the view under a title that says what they are,
// over the globe during the drop and over the play view after an event,
// picked by a click, a tap, or the keys 1, 2 and 3 (game/input.ts). They
// never run out (the maintainer, 2026-10-04: time to read): Later folds them
// into a chip, and so do a fight and the first seconds after landing, and
// on a phone the whole of the play; a click on the chip opens them again.
// A Graft taken shows as a notice. What the cards say and where they stand
// is ui/royale_grafts.ts.

import { graftOfferKey } from '../net/graft_choice';
import type { RoyaleView, SnapGraftOffer, SnapRoyale } from '../net/royale_wire';
import { GRAFTS } from '../sim/content/grafts';
import { setHidden } from './dom_write';
import { graftImageUrl } from './icon_images';
import { activeRally } from './rally';
import { cardsRoomCss } from './royale_cards_room';
import {
  CARD_GAP_PX,
  CARDS_ASIDE,
  CHIP_H_PX,
  CHIP_LEFT_PX,
  CHIP_TOP_PX,
  CHIP_W_PX,
  DESK_CARD_H_PX,
  DESK_CARD_W_PX,
  DESK_TOP_PX,
  GRADE_COLORS,
  GRADE_NAMES,
  GRAFT_REMINDERS,
  GRAFT_SUBTITLE,
  GRAFT_TITLE,
  type GraftReader,
  graftCards,
  graftChip,
  graftFolded,
  graftNotice,
  graftPreview,
  graftSwap,
  LATER_W_PX,
  PHONE_CARD_GAP_PX,
  PHONE_CARD_H_PX,
  PHONE_CARD_W_PX,
  PHONE_TITLE_H_PX,
  PHONE_TOP_PX,
  TITLE_H_PX,
} from './royale_grafts';
import { foldForFight } from './royale_steps';

const CSS = `
.br-grafts { position: absolute; left: 50%; top: calc(${DESK_TOP_PX}px + var(--safe-top, env(safe-area-inset-top, 0px)));
  transform: translateX(-50%); display: flex; flex-direction: column; align-items: center;
  pointer-events: none; z-index: 6; }
.br-grafts .ttl { height: ${TITLE_H_PX}px; display: flex; align-items: baseline; gap: 10px;
  color: #fff3d6; font-size: 19px; font-weight: 900; letter-spacing: 0.4px;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85); white-space: nowrap; }
.br-grafts .ttl small { font-size: 13px; font-weight: 600; color: #e6dcbc; letter-spacing: 0; }
.br-grafts .row { display: flex; gap: ${CARD_GAP_PX}px; }
.br-graft { --c: #e8c45a; position: relative; width: ${DESK_CARD_W_PX}px;
  min-height: ${DESK_CARD_H_PX}px; box-sizing: border-box; padding: 10px 12px 10px 44px;
  border-radius: 12px; border: 2px solid var(--c); background: rgba(8, 10, 20, 0.86);
  color: #ece4c8; text-align: left; font: inherit; cursor: pointer; pointer-events: auto;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), inset 0 0 22px rgba(0, 0, 0, 0.4);
  animation: br-graft-in 0.3s ease-out both; touch-action: manipulation;
  -webkit-tap-highlight-color: transparent; transition: transform 0.12s ease, border-color 0.12s ease; }
.br-graft:hover { transform: translateY(-3px); border-color: #fff3cf; }
.br-graft:nth-child(2) { animation-delay: 0.06s; }
.br-graft:nth-child(3) { animation-delay: 0.12s; }
@keyframes br-graft-in { from { opacity: 0; transform: translateY(-12px); } }
.br-graft .k { position: absolute; left: 10px; top: 10px; width: 24px; height: 24px; border-radius: 6px;
  background: var(--c); color: #12100a; font-size: 14px; font-weight: 900; line-height: 24px;
  text-align: center; }
.br-graft .p { float: right; width: 50px; height: 50px; margin: 6px 0 0 6px; border-radius: 8px;
  border: 1px solid var(--c); object-fit: cover; background: #0b0d16;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6); }
.br-graft .n { display: block; font-size: 18px; font-weight: 900; color: #fff3d6; line-height: 1.15; }
.br-graft .g { display: block; margin-top: 2px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px;
  text-transform: uppercase; color: var(--c); }
.br-graft .t { display: block; margin-top: 6px; font-size: 14px; line-height: 1.3; color: #e2d8bc; }
.br-graft .d { display: block; margin-top: 4px; font-size: 13px; font-weight: 700; color: var(--c); }
.br-graft.heartwood { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), 0 0 18px rgba(185, 138, 240, 0.4); }
.br-grafts .later { margin-top: 8px; padding: 5px 16px; border-radius: 999px; pointer-events: auto;
  border: 1px solid rgba(255, 243, 214, 0.45); background: rgba(8, 10, 20, 0.78); color: #e6dcbc;
  font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; touch-action: manipulation; }
.br-grafts .later:hover { border-color: #fff3cf; color: #fff3d6; }
/* A desktop: Later at the right end of the title's line, off the champion
   under the row (ui/royale_grafts.ts laterBox). */
.hud:not(.compact) .br-grafts .later { position: absolute; right: 0; top: 1px; margin-top: 0;
  max-width: ${LATER_W_PX}px; }
.br-graft-chip { position: absolute;
  left: calc(${CHIP_LEFT_PX}px + var(--safe-left, env(safe-area-inset-left, 0px)));
  top: calc(${CHIP_TOP_PX}px + var(--safe-top, env(safe-area-inset-top, 0px)));
  width: ${CHIP_W_PX}px; height: ${CHIP_H_PX}px; box-sizing: border-box;
  padding: 0 10px; border-radius: 999px; border: 2px solid var(--c, #e8c45a); background: rgba(8, 10, 20, 0.9);
  color: #fff3d6; font: inherit; font-size: 13px; font-weight: 900; text-align: center; cursor: pointer;
  pointer-events: auto; touch-action: manipulation; z-index: 6;
  animation: br-graft-pulse 1.1s ease-in-out infinite; }
.br-graft-chip span, .br-graft-chip small { display: block; white-space: nowrap; line-height: 13px; }
.br-graft-chip small { font-size: 11px; font-weight: 600; color: #ffe3a3; }
.br-graft-chip.reminder { pointer-events: none; cursor: default; animation: none;
  padding: 1px 3px; border-width: 1px; border-color: #9c8756; }
.br-graft-chip.reminder small { font-size: 10.5px; }
@media (prefers-reduced-motion: reduce) { .br-graft-chip { animation: none; } }
@keyframes br-graft-pulse { 50% { box-shadow: 0 0 0 7px rgba(232, 196, 90, 0); }
  0%, 100% { box-shadow: 0 0 0 0 rgba(232, 196, 90, 0.6); } }
/* While the cards are open, what they stand over steps aside. */
${CARDS_ASIDE.map((s) => `.hud.br-cards-open ${s}`).join(', ')} {
  visibility: hidden; opacity: 0; transition: none; }
/* And the HUD's lines keep clear of them (ui/royale_cards_room.ts). */
${cardsRoomCss()}
/* A phone: the same row under the top line, smaller; the chip in its corner. */
.hud.compact .br-grafts { top: calc(${PHONE_TOP_PX}px + var(--safe-top, env(safe-area-inset-top, 0px))); }
.hud.compact .br-grafts .ttl { height: ${PHONE_TITLE_H_PX}px; font-size: 15px; }
.hud.compact .br-grafts .ttl small { font-size: 11px; }
.hud.compact .br-grafts .row { gap: ${PHONE_CARD_GAP_PX}px; }
.hud.compact .br-graft { width: ${PHONE_CARD_W_PX}px; min-height: ${PHONE_CARD_H_PX}px;
  padding: 7px 8px 7px 34px; border-radius: 10px; }
.hud.compact .br-graft:hover { transform: none; }
.hud.compact .br-graft .k { left: 7px; top: 7px; width: 20px; height: 20px; line-height: 20px; font-size: 12px; }
.hud.compact .br-graft .p { width: 40px; height: 40px; margin: 3px 0 0 6px; border-radius: 6px; }
.hud.compact .br-graft .n { font-size: 15px; }
.hud.compact .br-graft .g { font-size: 9.5px; }
.hud.compact .br-graft .t { margin-top: 3px; font-size: 12px; line-height: 1.25; }
.hud.compact .br-graft .d { font-size: 11px; }
.hud.compact .br-grafts .later { margin-top: 5px; padding: 3px 14px; font-size: 12px; }
`;

export interface GraftsHost {
  // The line under the title, the battle royale's when absent (a
  // Thornfray's prize lasts the next bout, ui/royale_grafts.ts).
  subtitle?: string;
  // The layer the cards are drawn in (the battle royale's own).
  layer: HTMLElement;
  // The HUD's root, whose classes say a phone (compact) and the drop.
  root: HTMLElement;
  // An offer dismissed on this device has no row to make room for.
  offersHidden?: () => boolean;
  // A card picked: the seat's pick sent.
  pick(card: number, offer: string): void;
  // A notice under the HUD's own clock (ui/royale_hud.ts).
  notice(text: string): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const REMIND_S = 12;
const RETRY_S = 2;

export class RoyaleHudGrafts {
  private readonly style: HTMLStyleElement;
  private readonly box: HTMLElement;
  private readonly row: HTMLElement;
  private readonly subtitle = el('small', '');
  private readonly chip: HTMLButtonElement;
  private readonly chipLabel = el('span', '');
  private readonly chipDetail = el('small', '');
  private readonly reminder = el('div', 'br-graft-chip reminder');
  private readonly name = el('span', '');
  private readonly effect = el('small', '');
  private remindUntil = 0;
  private session = 0;
  private solo = false;
  private now = 0;
  private shown: string | null = null;
  // The offer picked here, kept hidden until the snapshot lets it go.
  private picked: { key: string; at: number; index: number; id: string } | null = null;
  // Put off with Later, and opened again from the chip, for this offer.
  private putOff: string | null = null;
  private reopened: string | null = null;
  private foldedForDuel: string | null = null;
  private fighting = false;
  private waiting = false;
  private offer: SnapGraftOffer | null = null;
  private held: readonly string[] | null = null;

  constructor(private readonly host: GraftsHost) {
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    this.box = el('div', 'br-grafts');
    this.box.hidden = true;
    const title = el('div', 'ttl', GRAFT_TITLE);
    title.appendChild(this.subtitle);
    this.row = el('div', 'row');
    const later = el('button', 'later', 'Later');
    later.type = 'button';
    later.title = 'Fold the cards: they wait for you';
    later.addEventListener('click', () => {
      if (!this.offer) return;
      this.putOff = this.shown;
      this.reopened = null;
      this.showOffer(this.offer, true);
    });
    this.box.append(title, this.row, later);
    this.chip = el('button', 'br-graft-chip');
    this.chip.type = 'button';
    this.chip.hidden = true;
    this.chip.append(this.chipLabel, this.chipDetail);
    this.reminder.hidden = true;
    this.reminder.append(this.name, this.effect);
    this.chip.addEventListener('click', () => {
      if (!this.offer) return;
      this.reopened = this.shown;
      this.showOffer(this.offer, false);
    });
    host.layer.append(this.box, this.chip, this.reminder);
  }

  // Once per world tick: the snapshot's offer and Grafts, the own champion
  // as the cards read it, how long since it was last hit (a fight), how
  // long since it landed (null during the drop), and whether it waits to
  // come back in Respawn.
  update(
    r: SnapRoyale & Pick<RoyaleView, 'graftSession'>,
    time: number,
    me: GraftReader | null,
    sinceHit: number | null,
    sinceLanding: number | null,
    waiting = false,
  ): void {
    this.now = time;
    this.solo = r.v === 'respawn' && !r.cw && !r.tf;
    if (this.session !== (r.graftSession ?? 0)) {
      this.session = r.graftSession ?? 0;
      this.held = this.picked = this.reopened = this.shown = null;
      this.foldedForDuel = null;
      this.remindUntil = 0;
    }
    this.noteTaken(r.gr ?? []);
    // A card opened in Grace steps aside at the first hit. A deliberate
    // tap during the fight or the respawn wait can still open it again.
    const fighting = foldForFight(sinceHit, true);
    const duel = !waiting && activeRally(r, time, this.host.offersHidden?.());
    // The first return gets the same quiet window as landing. A preview
    // opened on the death screen must not cover the player's next move.
    const back = this.solo && this.waiting && !waiting && (sinceLanding === 0 || duel);
    if ((fighting && !this.fighting) || (waiting && !this.waiting) || back) this.reopened = null;
    this.fighting = fighting;
    this.waiting = waiting;
    const offer = r.offer ?? null;
    const key = offer ? graftOfferKey(offer.c, offer.u, r.gr?.length ?? 0) : null;
    // Let a player retry an unchanged offer after a dropped command.
    // Only another deliberate choice can send a second command.
    if (this.picked && (this.picked.key !== key || time - this.picked.at >= RETRY_S))
      this.picked = null;
    this.offer = this.picked ? null : offer;
    if (offer || waiting) this.remindUntil = 0;
    setHidden(this.reminder, r.st !== 'play' || time >= this.remindUntil);
    if (!this.offer || key === null) {
      setHidden(this.box, true);
      setHidden(this.chip, true);
      this.host.root.classList.toggle('br-cards-open', false);
      this.shown = null;
      return;
    }
    // Yield once per hand, even if a player keeps sending requests.
    // Reopening this hand from the chip takes priority over later changes.
    if (duel && this.foldedForDuel !== key) {
      this.foldedForDuel = key;
      this.reopened = null;
    }
    const folded = graftFolded(
      sinceHit,
      r.st === 'drop',
      this.putOff === key || duel,
      this.reopened === key,
      sinceLanding,
      waiting,
      // A phone, or a desktop window too short for the row above the
      // champion (ui/short_window.ts): the cards wait in the chip.
      this.host.root.classList.contains('compact') || this.host.root.classList.contains('short'),
    );
    if (this.shown !== key) this.build(this.offer, me, key);
    this.showOffer(this.offer, folded);
  }

  // Later and the chip change what can be picked immediately, even
  // between two world ticks.
  private showOffer(offer: SnapGraftOffer, folded: boolean): void {
    setHidden(this.box, folded);
    setHidden(this.chip, !folded);
    this.host.root.classList.toggle('br-cards-open', !folded);
    if (folded) {
      const grade = GRADE_COLORS[offer.g];
      if (this.chip.style.getPropertyValue('--c') !== grade)
        this.chip.style.setProperty('--c', grade);
    }
  }

  // A key or a tap on card `i`: true when an offer was open to take it.
  pick(i: number): boolean {
    const o = this.offer;
    if (!o || !this.shown || !this.isOpen() || !Number.isInteger(i) || i < 0 || i >= o.c.length)
      return false;
    this.picked = { key: this.shown, at: this.now, index: this.held?.length ?? 0, id: o.c[i]! };
    this.offer = null;
    this.box.hidden = true;
    this.chip.hidden = true;
    this.host.root.classList.remove('br-cards-open');
    this.shown = null;
    this.host.pick(i, this.picked.key);
    return true;
  }

  isOpen(): boolean {
    return (
      !this.box.hidden &&
      !this.host.layer.hidden &&
      !this.host.root.classList.contains('overlay-open')
    );
  }

  private build(offer: SnapGraftOffer, me: GraftReader | null, key: string): void {
    this.shown = key;
    const swap = graftSwap(offer);
    this.subtitle.textContent = swap ?? this.host.subtitle ?? GRAFT_SUBTITLE;
    this.chipLabel.textContent = swap ? 'Choose again' : this.solo ? 'Pick a power' : graftChip();
    this.chipDetail.textContent = this.solo ? (graftPreview(offer.c) ?? 'Choose 1 of 3') : '';
    this.row.replaceChildren();
    for (const [i, card] of graftCards(offer, me).entries()) {
      const b = el('button', `br-graft ${card.grade}`);
      b.type = 'button';
      b.style.setProperty('--c', GRADE_COLORS[card.grade]);
      b.append(
        el('span', 'k', card.key),
        el('span', 'n', card.name),
        el('span', 'g', `${GRADE_NAMES[card.grade]} · ${card.hint}`),
      );
      // The painting stands beside the card's line, under its name.
      const painting = graftImageUrl(card.id);
      if (painting) {
        const img = el('img', 'p');
        img.src = painting;
        img.alt = '';
        img.draggable = false;
        b.appendChild(img);
      }
      b.appendChild(el('span', 't', card.text));
      if (card.delta) b.appendChild(el('span', 'd', card.delta));
      b.title = `${card.name} (${card.key})`;
      b.addEventListener('click', () => {
        if (key === this.shown) this.pick(i);
      });
      this.row.appendChild(b);
    }
  }

  // A Graft newly held: told once as a notice. The first list heard is
  // what the seat already held (a drop-in takes a bot's Grafts): not news.
  private noteTaken(gr: readonly string[]): void {
    if (this.held === null) {
      this.held = gr;
      return;
    }
    if (gr.length > this.held.length) {
      // Only a locally selected card confirmed at the expected index.
      // A replacement bot can also add to the list during a disconnect.
      const pick = this.picked;
      const effect = pick && GRAFT_REMINDERS[pick.id];
      if (this.solo && pick && effect && gr[pick.index] === pick.id) {
        this.name.textContent = GRAFTS[pick.id]!.name;
        this.effect.textContent = effect;
        this.remindUntil = this.now + REMIND_S;
      }
      for (const id of gr.slice(this.held.length)) {
        this.host.notice(graftNotice(id));
      }
    }
    this.held = gr;
  }

  dispose(): void {
    this.host.root.classList.remove('br-cards-open');
    this.box.remove();
    this.chip.remove();
    this.reminder.remove();
    this.style.remove();
  }
}
