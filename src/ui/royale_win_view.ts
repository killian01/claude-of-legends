// The win card and the win line on the battle royale's screen (CONTEXT.md:
// Win card), drawn in the mode's own layer (ui/royale_hud.ts): the card
// on the landing, at the left, closed by its button or its clock
// (ui/royale_win_card.ts), and the line under the top line, in a row of
// its own with the Dusk's pill (ui/royale_win_line.ts says it). This
// module only draws.

import type { SnapRoyale } from '../net/royale_wire';
import type { SoloCrestAward } from '../net/solo_crests';
import type { RoyaleVariant } from '../sim/royale/types';
import { setHidden } from './dom_write';
import { humanCount } from './human_arrival';
import {
  cacheWords,
  type DuelInput,
  type OpeningFrame,
  openingLine,
  openingWords,
} from './opening_duel';
import { activeRally, type RallyControls, RallyView } from './rally';
import { type ReturnControls, ReturnWalkView } from './return_walk_view';
import { clockText } from './royale_text';
import {
  closeWinCard,
  holdsSteps,
  stepsLanding,
  stepWinCard,
  WIN_CARD_CLOSE,
  WIN_DESK_LEFT_PX,
  WIN_DESK_TOP_PX,
  WIN_DESK_TYPE,
  WIN_PHONE_TYPE,
  WIN_TAPS_LEFT_PX,
  WIN_TAPS_TOP_PX,
  WIN_THUMBS_LEFT_PX,
  WIN_THUMBS_TOP_PX,
  type WinCardState,
  type WinCardType,
  type WinCardWords,
  winCardStart,
  winCardUp,
  winCardWidthCss,
  winCardWords,
} from './royale_win_card';
import {
  ScoreChase,
  WIN_COMPACT_LINE_PAD_PX,
  WIN_COMPACT_LINE_PX,
  WIN_LINE_PAD_PX,
  WIN_LINE_PX,
  WIN_ROW_GAP_PX,
  winLine,
  winLineAside,
} from './royale_win_line';
import { humanRivals } from './solo_rivals';

const SAFE_LEFT = 'var(--safe-left, env(safe-area-inset-left, 0px))';
const SAFE_TOP = 'var(--safe-top, env(safe-area-inset-top, 0px))';

const type = (scope: string, t: WinCardType): string => `
${scope} .br-win-card { padding: ${t.padY}px ${t.padX}px; }
${scope} .br-win-card h3 { font-size: ${t.titlePx}px; line-height: ${t.titleLh}px;
  padding-right: ${t.close}px; }
${scope} .br-win-card ul { margin-top: ${t.gap}px; }
${scope} .br-win-card li { font-size: ${t.linePx}px; line-height: ${t.lineLh}px; }
${scope} .br-win-close { width: ${t.close - 2}px; height: ${t.close - 2}px; }`;

const CSS = `
/* The win line: under the head of the top line, small and on a dark
   ground so it reads over the planet. On a desktop the Dusk's pill takes
   its place while it shows (beside it while the Graft cards are open, ui/
   royale_cards_room.ts); on a phone beside it, the row under the head's. */
.br-sub { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.hud.compact .br-sub { flex-direction: row; gap: ${WIN_ROW_GAP_PX}px; }
.br-win { padding: 1px ${WIN_LINE_PAD_PX}px; border-radius: 999px; background: rgba(6, 10, 20, 0.62);
  color: #e9dcae; font-size: ${WIN_LINE_PX}px; font-weight: 700; letter-spacing: 0.2px;
  line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.hud.compact .br-win { font-size: ${WIN_COMPACT_LINE_PX}px; line-height: 15px;
  padding: 1px ${WIN_COMPACT_LINE_PAD_PX}px; }
.br-win.challenge { color: #ffe192; background: rgba(37, 22, 8, 0.9);
  box-shadow: inset 0 0 0 1px #b58b3b; }
.br-win.with-rivals { color: #aeffe7; background: #07252bea; }
.br-rally:not([hidden]) { display:flex; gap:4px; pointer-events:auto; }
.br-rally button { position:relative; border:1px solid #6abec7; background:#0b2836ed;
  border-radius:14px; color:#dcfeff; font:700 12px/20px Arial,sans-serif;
  cursor:pointer; padding:0 10px; white-space:nowrap; font-variant-numeric:tabular-nums; }
.br-rally button::after { content:''; position:absolute; inset:-4px 0; }
.br-rally button[data-between="1"] { white-space: pre; line-height: 15px; padding: 2px 9px; }
.br-rally button:disabled { border-color:#70a776; color:#c2f5af; cursor:default; }
.br-rally button + button { border-color:#737d8d; background:#121b2d; min-width:32px; }
.br-rally button[hidden] { display:none; }
.br-return-walk[data-walk="rival"] button { border-color:#ff7798; color:#ffe4ef; background:#381728ed; }
.br-return-walk[data-walk="cache"] button { border-color:#a8c8ff; color:#ecf4ff; background:#152647ed; }
/* The win card, at the left: gold edged like the first steps' card it
   stands in for, and gone the same way. */
.br-win-card { position: absolute; box-sizing: border-box;
  left: calc(${WIN_DESK_LEFT_PX}px + ${SAFE_LEFT}); top: calc(${WIN_DESK_TOP_PX}px + ${SAFE_TOP});
  width: ${winCardWidthCss(false, false)};
  border-radius: 10px; border: 1px solid #8a7430; border-left: 4px solid #e8c46c;
  background: rgba(12, 16, 26, 0.93); color: #f2e6c0; text-shadow: none;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55); pointer-events: none;
  opacity: 0; visibility: hidden; transform: translateY(-6px);
  transition: opacity 0.35s, visibility 0.35s, transform 0.35s; }
.br-win-card.on { opacity: 1; visibility: visible; transform: none; }
.br-win-card h3 { margin: 0; font-weight: 800; color: #ffe08a; letter-spacing: 0.2px; }
.br-win-card ul { margin-bottom: 0; padding: 0; list-style: none; }
.br-win-card li { position: relative; padding-left: 13px; font-weight: 600; }
.br-win-card li::before { content: ''; position: absolute; left: 1px; top: calc(50% - 3px);
  width: 6px; height: 6px; transform: rotate(45deg); background: #e8c46c; }
.br-win-card[data-need] li::before { background: transparent; outline: 1px solid #e8c46c; }
.br-win-card[data-need='q'] li:first-child::before,
.br-win-card[data-need='strike'] li:nth-child(2)::before,
.br-win-card[data-need='done'] li::before { background: #ffe192; box-shadow: 0 0 7px #f1aa38; }
.br-win-card[data-need] li:last-child { padding-left: 0; color: #ffe192; font-weight: 800; }
.br-win-card[data-need] li:last-child::before { display: none; }
.br-win-card[data-need='done'] { border-color: #ffe192; }
.br-win-close { position: absolute; top: 5px; right: 5px; padding: 0; border-radius: 50%;
  border: 1px solid #6e5a24; background: transparent; color: #c9bd93; font: inherit;
  font-size: 15px; line-height: 1; cursor: pointer; pointer-events: auto;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.br-win-close:hover { color: #fff3cf; border-color: #c9a84a; }
/* A finger's reach round the button on a phone. */
.br-win-close::after { content: ''; position: absolute; inset: -11px; }
${type('.hud:not(.compact)', WIN_DESK_TYPE)}
${type('.hud.compact', WIN_PHONE_TYPE)}
.hud.compact .br-win-card { left: calc(${WIN_TAPS_LEFT_PX}px + ${SAFE_LEFT});
  top: calc(${WIN_TAPS_TOP_PX}px + ${SAFE_TOP}); width: ${winCardWidthCss(true, false)}; }
.hud.compact.thumbs .br-win-card { left: calc(${WIN_THUMBS_LEFT_PX}px + ${SAFE_LEFT});
  top: calc(${WIN_THUMBS_TOP_PX}px + ${SAFE_TOP}); width: ${winCardWidthCss(true, true)}; }
/* It steps aside, as the first steps' card does, while the Graft cards are
   opened again or a spotlight's word shows, and under the pause menu. */
.hud.br-cards-open .br-win-card, .hud.br-spotting .br-win-card,
.hud.overlay-open .br-win-card { visibility: hidden; opacity: 0; transition: none; }
`;

// The stylesheet, for a test to read.
export function winViewCss(): string {
  return CSS;
}

export interface WinViewHost {
  // The battle royale's layer the card is drawn in.
  layer: HTMLElement;
  // The HUD's root, whose classes say what covers the card.
  root: HTMLElement;
  variant: RoyaleVariant;
  // A person plays the seat: the card is theirs.
  playing: boolean;
  previousScore?: number | null;
  learnedCombo?: boolean;
  cacheGuide?: () => DuelInput | null;
  rally?: RallyControls;
  returning?: ReturnControls;
  // A Thornfray's bout (ADR 0035): the card's words are the kind's
  // (ui/bout_card.ts) and the line its own (ui/bout_text.ts boutWinLine),
  // the view built afresh at each bout so the card comes at its landing.
  bout?: {
    words: WinCardWords;
    line: (r: SnapRoyale, time: number, compact: boolean) => string | null;
  };
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class RoyaleWinView {
  private readonly host: WinViewHost;
  private readonly style: HTMLStyleElement;
  private readonly card: HTMLElement;
  // The win line, for the top line's row under the head.
  readonly line: HTMLElement;
  readonly rally?: RallyView;
  readonly returning?: ReturnWalkView;
  private state: WinCardState;
  private time = 0;
  private readonly title: HTMLElement;
  private readonly rows: HTMLElement[] = [];
  private readonly chase: ScoreChase | null;

  earnCrest(award: SoloCrestAward): void {
    this.chase?.earnCrest(award);
  }

  get crestLine(): string | null {
    return this.chase?.crestLine ?? null;
  }
  private crews = false;
  dismissed = false;

  constructor(host: WinViewHost) {
    this.host = host;
    this.chase =
      host.playing && !host.bout && host.variant === 'respawn'
        ? new ScoreChase(host.previousScore ?? null)
        : null;
    this.state = winCardStart(host.playing);
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    this.line = el('span', 'br-win');
    if (host.rally && host.playing && host.variant === 'respawn' && !host.bout)
      this.rally = new RallyView(host.rally);
    if (host.returning && host.playing && host.variant === 'respawn' && !host.bout)
      this.returning = new ReturnWalkView(host.root, host.returning);
    this.line.hidden = true;
    this.card = el('div', 'br-win-card');
    this.card.setAttribute('role', 'status');
    this.title = el('h3', '', '');
    const list = el('ul', '');
    const lines = host.bout?.words.lines ?? winCardWords(host.variant).lines;
    for (const _ of lines) this.rows.push(list.appendChild(el('li', '')));
    this.say(false);
    const close = el('button', 'br-win-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', WIN_CARD_CLOSE);
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismissed = true;
      this.state = closeWinCard(this.state, this.time);
      this.card.classList.remove('on');
    });
    this.card.append(this.title, list, close);
    host.layer.appendChild(this.card);
  }

  // The card's words, Solo's or the crews' (the first snapshot tells), or
  // the bout's.
  private say(crews: boolean, opening: OpeningFrame | null = null, cache?: WinCardWords): void {
    this.crews = crews;
    const words = opening
      ? openingWords(opening)
      : (cache ?? this.host.bout?.words ?? winCardWords(this.host.variant, crews));
    const need = opening?.need ?? (cache ? 'cache' : undefined);
    if (this.card.dataset.need !== need) {
      if (need) this.card.dataset.need = need;
      else delete this.card.dataset.need;
    }
    if (this.title.textContent !== words.title) this.title.textContent = words.title;
    this.rows.forEach((row, i) => {
      if (row.textContent !== words.lines[i]) row.textContent = words.lines[i] ?? '';
    });
  }

  // One update: the card's clock, from the landing (`since`, null before
  // it) while nothing covers it, and the line's words, aside on a desktop
  // while the Dusk's pill shows (`burning`, winLineAside).
  update(
    r: SnapRoyale,
    time: number,
    since: number | null,
    covered: boolean,
    burning = false,
    opening: OpeningFrame | null = null,
  ): void {
    this.time = time;
    const root = this.host.root;
    const cardsOpen = root.classList.contains('br-cards-open');
    const aside =
      covered ||
      cardsOpen ||
      root.classList.contains('br-spotting') ||
      root.classList.contains('overlay-open');
    // Once learned, keep only the contextual follow-up. Don't bring back
    // the eight-second tutorial on every replay or hold the cache step.
    if (
      !this.state.done &&
      this.host.learnedCombo &&
      !this.host.bout &&
      r.v === 'respawn' &&
      !r.cw &&
      !r.tf &&
      r.st === 'play'
    )
      this.state = winCardStart(false);
    const frame = !burning && !aside && !this.dismissed && r.st === 'play' ? opening : null;
    const invite = !r.rally && r.people === 1 && since !== null && since >= 15 && since < 27;
    const passive = (r.rally === 'open' && r.rallyLink === undefined) || invite;
    const active = activeRally(r, time, this.rally?.offersHidden);
    // A first fall can leave more tutorial time than the entire return
    // window. Pause the card only while there is a move to show.
    const walking = this.returning?.update(aside || burning || !!frame || !!active);
    const cardCovered = aside || !!walking;
    this.state = stepWinCard(this.state, { time, landed: since !== null, covered: cardCovered });
    const up = winCardUp(this.state, cardCovered);
    if (up) {
      const quiet =
        !frame &&
        !burning &&
        !this.host.bout &&
        r.st === 'play' &&
        r.v === 'respawn' &&
        !r.cw &&
        !r.tf &&
        !active;
      const input = quiet ? this.host.cacheGuide?.() : null;
      if (frame || input || this.card.dataset.need || (r.cw !== undefined) !== this.crews)
        this.say(r.cw !== undefined, frame, input ? cacheWords(input, !!r.opening) : undefined);
    }
    this.card.classList.toggle('on', up);
    const compact = root.classList.contains('compact');
    const said = this.host.bout ? this.host.bout.line(r, time, compact) : winLine(r, time, compact);
    const prompt = !up && frame ? openingLine(frame) : null;
    // A replay already promised its target on the result. Show it on
    // landing beside the card. Start the score's clock only on a free line.
    const clear = !cardCovered && !burning && !prompt && (!up || this.host.previousScore != null);
    if (!clear || active) this.chase?.cover(time);
    const progress = clear && !active ? this.chase?.line(r, time) : null;
    const meeting = this.rally?.update(
      r,
      time,
      aside || burning || !!walking || (passive && (up || !!prompt || !!progress)),
      invite,
    );
    const rivals =
      this.rally && !up && !prompt && !progress && !meeting && !walking ? humanRivals(r) : 0;
    const text =
      walking || meeting || winLineAside({ compact, cardsOpen, burning })
        ? null
        : rivals
          ? `${humanCount(0, rivals)} · ${clockText(r.end - time)} left`
          : (prompt ?? progress ?? said);
    this.line.classList.toggle('with-rivals', rivals > 0);
    this.line.classList.toggle('challenge', !!progress);
    setHidden(this.line, text === null);
    if (text !== null && this.line.textContent !== text) this.line.textContent = text;
  }

  // The first steps wait while the card is still to come or up.
  holdsSteps(): boolean {
    return holdsSteps(this.state);
  }

  // The steps' landing, counted from the card's going.
  stepsLanding(since: number | null, time: number): number | null {
    return stepsLanding(this.state, since, time);
  }

  dispose(): void {
    this.returning?.row.remove();
    this.rally?.row.remove();
    this.card.remove();
    this.line.remove();
    this.style.remove();
  }
}
