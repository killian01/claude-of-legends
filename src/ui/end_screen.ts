// The end screens' boxes and their look: the battle royale's end card
// (ui/royale_hud.ts) and the 5v5's (ui/hud.ts), laid over the screen
// (ui/end_layout.ts has the grid). Each card makes its own boxes and keeps
// their behavior: the result with its buttons, the ranking or the
// scoreboard, the level bar, and the HUD's ladder box and feedback box.
// This places them and gives them a shared finish. A box
// shows what it holds: a hidden ladder box takes no room, and the grid
// closes over it.

import { END_ROOT, type EndCard, endLayoutCss, ROOT_RULE } from './end_layout';

// Every rule under the end screen's sheet, at a weight above the HUD's
// rules for the boxes it borrows (the ladder, the feedback box,
// the scoreboard's rows) and for a phone's modal overlay, whichever
// stylesheet the page added last.
const R = `.hud ${ROOT_RULE}`;
const RC = `.hud.compact ${ROOT_RULE}`;
const S = `.hud ${END_ROOT} .end-sheet`;
const C = `.hud.compact ${END_ROOT} .end-sheet`;
// The buttons' row: the 5v5's, and the battle royale's (ui/royale_hud.ts).
const BTNS = ':is(.end-btns, .br-end-btns)';

export const END_SCREEN_CSS = `
/* While an end screen is up, the HUD's own blocks and what the match stage
   draws over the HUD (the minimap, the battle royale's edge arrows) stand
   down, as behind the pause menu: between the boxes and round the sheet
   only the dimmed match shows. The pause menu and the turn wall keep
   their places over it, and a replay its bar (ui/replay_bar.ts), so a
   replay played to its end still rewinds. */
.hud.ended > :not(${END_ROOT}):not(.hud-pause):not(.hud-turn):not(.community-match), .hud.ended ~ :not(.replay-bar) {
  visibility: hidden; transition: none;
}
${R}, ${RC} {
  justify-content: flex-start; align-items: stretch; gap: 0; overflow-x: hidden; overflow-y: auto;
  pointer-events: auto; text-shadow: none;
  background: radial-gradient(ellipse at 50% 42%, rgba(9, 21, 39, 0.69), rgba(3, 8, 18, 0.93));
  scrollbar-width: thin; scrollbar-color: #6e5a24 transparent;
}
${S} {
  width: 100%; margin: auto; flex: none; min-height: 0; box-sizing: border-box;
  animation: end-in 0.45s ease-out;
}
@keyframes end-in { from { opacity: 0; transform: translateY(12px); } }
@media (prefers-reduced-motion: reduce) { ${S} { animation: none; } }
${S} .end-lead, ${S} .end-side {
  display: flex; flex-direction: column; min-width: 0; min-height: 0;
}
${S} .end-box {
  box-sizing: border-box; min-width: 0; margin: 0; width: auto; max-width: none;
  border-style: solid; border-color: #a68e605e; border-radius: 4px; color: #d4dfef;
  text-align: left; text-shadow: none; pointer-events: auto;
  background: linear-gradient(180deg, rgba(18, 30, 48, 0.98), rgba(8, 16, 30, 0.98));
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}
/* The result: the first box, edged in gold, its words in the middle and
   the ways on at their foot. It takes the height its column leaves. */
${S} .end-head {
  flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center;
  text-align: center; border-color: #6e5c26;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(201, 168, 74, 0.16), rgba(201, 168, 74, 0) 70%),
    linear-gradient(180deg, rgba(20, 35, 55, 0.98), rgba(8, 16, 30, 0.98));
}
${S} .end-head.won { border-color: #b8963f;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5), 0 0 28px rgba(232, 196, 108, 0.16),
    inset 0 1px 0 rgba(255, 255, 255, 0.05); }
${S} .end-head > * { margin: 0; flex: none; }
${S} .br-end-kicker {
  font-size: 11px; font-weight: 800; letter-spacing: 1.6px; text-transform: uppercase;
  color: #c9a84a;
}
${S} .end-title, ${S} .br-end-card h2 {
  margin: 0; font-family: Cinzel, Georgia, serif; font-size: 30px; font-weight: 700;
  letter-spacing: 2px; line-height: 1.12; text-transform: uppercase; color: #f2e6c0;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.7); text-wrap: balance; overflow-wrap: anywhere;
}
${S} .end-head.won h2 { color: #ffe08a; text-shadow: 0 0 22px rgba(240, 206, 120, 0.5); }
${S} .end-lines { display: flex; flex-direction: column; gap: 2px; }
${S} .end-lines > * { margin: 0; font-size: 13.5px; line-height: 16px; color: #c9bd93;
  text-wrap: balance; }
${S} .end-lines > :first-child { font-size: 15px; font-weight: 700; color: #f2e6c0; }
${S} .hud-end-rating { min-height: 0; font-weight: 700; }
/* The ways on: the first in gold, the others dark; the battle royale's
   first across the box, the two others side by side under it. */
${S} ${BTNS} {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); margin: 0;
}
${S}.royale ${BTNS} > .primary { grid-column: 1 / -1; }
${S} ${BTNS} button {
  margin: 0; min-width: 0; padding: 6px 12px; border-radius: 2px; cursor: pointer;
  font: inherit; font-size: 14px; font-weight: 700; line-height: 1.2; letter-spacing: 0.2px;
  border: 1px solid #95815e; color: #ffe4ab; text-shadow: none;
  background: #0e1c30;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
${S} ${BTNS} button:hover { border-color: #c9a84a; color: #fff3cf; transform: translateY(-1px); }
${S} ${BTNS} button.primary {
  font-weight: 800; letter-spacing: 0.6px; color: #241a08; border-color: #f0deae;
  background: linear-gradient(115deg, #ffedb9, #e0ad5b);
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.25);
}
${S} ${BTNS} button:focus-visible { outline: 2px solid #c9a84a; outline-offset: 2px; }
/* A box's own label, gold over a rule, like the pause menu's. */
${S} .end-label {
  display: flex; align-items: center; gap: 10px; margin: 0; font-size: 11px; font-weight: 800;
  letter-spacing: 1.6px; text-transform: uppercase; color: #c9a84a;
}
${S} .end-label::after { content: ''; flex: 1; height: 1px; background: rgba(201, 168, 74, 0.28); }
/* The battle royale's level bar and Grafts, under the result. */
${S} .end-progress { display: flex; flex-direction: column; }
/* Past the longest the column was measured for (a long match's Grafts),
   this box gives up its height and scrolls inside itself, never the
   result over it or the page. */
${S} .end-head { flex-shrink: 0; }
${S} .end-progress { flex: 0 1 auto; min-height: 0; overflow-y: auto;
  scrollbar-width: thin; scrollbar-color: #6e5a24 transparent; }
${S} .end-progress .br-goal { margin: 0; width: auto; }
${S} .end-progress .br-end-grafts { margin: 0; font-size: 13px; line-height: 17px; }
/* The tables: the ranking and the scoreboard. They give up their height
   first, and scroll inside their box. */
${S} .end-table { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
${S} .end-rows {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; margin-top: 4px;
  scrollbar-width: thin; scrollbar-color: #6e5a24 transparent;
}
${S} .br-end-row { box-sizing: border-box; padding: 0 8px; gap: 10px; font-size: 13.5px; }
${S} .br-end-row img { border-color: #4a5c34; background: #10160c; }
${S} .hud-end-card.end-table {
  overflow-y: auto; scrollbar-width: thin; scrollbar-color: #6e5a24 transparent;
}
${S} .hud-score-team h4 { display: flex; align-items: center; margin: 0; box-sizing: border-box; }
${S} .hud-score-team + .hud-score-team .hud-score-row.head { display: none; }
${S} .hud-score-row { box-sizing: border-box; padding: 0 6px; gap: 6px; font-size: 13px; }
${S} .hud-score-row.head { padding-bottom: 0; align-items: end; }
/* The HUD's boxes in the grid: the ladder in gold, the feedback box in
   the column's green, its field taking the height the column leaves. */
${S} .hud-ladder {
  border-color: #6e5c26;
  background: linear-gradient(180deg, rgba(22, 34, 52, 0.97), rgba(8, 16, 30, 0.97));
}
${S} .hud-feedback-row .hud-menu-btn { margin: 0; min-height: 36px; }
${S} .hud-feedback { display: flex; flex-direction: column; container: feedback / inline-size; }
${S} .end-side > .hud-feedback { flex: 1 1 auto; }
${S} .hud-feedback-row { flex: 1 1 auto; min-height: 0; align-items: flex-end; }
${S} .hud-feedback-row .hud-menu-btn { align-self: flex-end; }
${S} .hud-feedback-field { align-self: stretch; min-height: 60px; }
${S} .hud-feedback-field { background: #070f1c; border-color:#384b65; color:#dce7fa; }
${S} .hud-feedback-field::placeholder { color:#91a5bd; }
${S} .hud-feedback-words span, ${S} .hud-score-champ, ${S} .hud-score-cs { color:#aabed6; }
${S} .hud-feedback-row .hud-menu-btn { color:#ffde9a; background:#0b1528; border:1px solid #9c8050; }
${S} .hud-score-row + .hud-score-row { border-color:#34456088; }
${S} .hud-score-row.self { color:#ffedc5; background:#bc8e3f22; }
${S} .hud-score-row.head { color:#d2bc98; }
${S} .end-head:has(.result-hero) {position:relative; isolation:isolate; justify-content:flex-end; overflow:hidden}
${S} .end-head .result-hero {
  --halo:#658fcc80;
  position:relative; display:grid;place-items:center; flex:1 1 152px; min-height:96px;
  max-height:240px; background:radial-gradient(ellipse closest-side,var(--halo),transparent);
}
${S} .end-head.won .result-hero {--halo:#f2bc5780}
${S} .result-hero img {position:absolute;height:100%;width:100%;object-fit:cover;object-position:50% 25%;mask-image:linear-gradient(transparent,black 15%,black 78%,transparent)}
${S} .result-hero.rendered img {object-fit:contain; object-position:center;mask-image:none;filter:drop-shadow(0 6px 6px #000b)}
${S} .result-hero.rendered:before {content:'';position:absolute;inset:5% auto;height:88%;aspect-ratio:1;border:1px solid #e6c58760;border-radius:50%;box-shadow:0 0 0 5px #ffe2a212}
@media (max-height:620px) {
  ${S} .end-head .result-hero.rendered img {object-position:center top}
  ${S} .end-head .result-hero {position:absolute;inset:0;max-height:none;z-index:-1;opacity:.72;mask-image:linear-gradient(black 15%,transparent 75%)}
}
${S}.teams .end-title { text-shadow:0 2px 6px black,0 0 20px #000; }
${S}.teams .match-honors { background:#081427dc; border-radius:3px; }
${S}.teams .end-lines>* { font-size:12px; color:#d4dfef; }
${S} .end-missions { display:grid; gap:9px; font-size:13px; }
${S} .end-missions strong { color:#ffe3a3; font: bold 16px Cinzel, Georgia, serif; }
/* A narrow column: the field keeps the room for its three lines of
   words, Send drawn tighter beside it. */
@container feedback (width < 300px) {
  ${S} .hud-feedback-field { font-size: 12px; line-height: 15px; min-height: 78px; }
  ${S} .hud-feedback-row .hud-menu-btn { padding: 0 10px; }
}
/* The 5v5's Discord line, under the feedback box. */
${S} .hud-end-join { margin: 0; flex: none; font-size: 12.5px; line-height: 16px;
  color: #9fb089; text-shadow: none; }
/* A phone: smaller words, the buttons still a finger wide. */
${C} .end-box { border-radius: 10px; }
${C} .br-end-kicker { font-size: 10px; letter-spacing: 1.3px; }
${C} .end-title, ${C} .br-end-card h2 { font-size: 20px; letter-spacing: 1.2px; }
${C} .end-lines > * { font-size: 11.5px; line-height: 13px; }
${C} .end-lines > :first-child { font-size: 12.5px; }
${C} ${BTNS} button { font-size: 13px; padding: 4px 8px; border-radius: 7px; }
${C} .end-label { font-size: 10px; letter-spacing: 1.3px; }
${C} .end-progress .br-goal-line { font-size: 11px; }
${C} .end-progress .br-end-grafts { font-size: 11.5px; line-height: 14px; }
${C} .br-end-row { font-size: 12px; padding: 0 6px; gap: 6px; }
${C} .hud-score-row { font-size: 11.5px; padding: 0 5px; gap: 5px; }
${C} .hud-feedback-row .hud-menu-btn { min-height: 44px; }
${C} .hud-feedback-field { min-height: 44px; }
@container feedback (width < 300px) {
  ${C} .hud-feedback-words b { font-size: 11px; }
  ${C} .hud-feedback-field { font-size: 10.5px; line-height: 13px; padding: 4px 6px; min-height: 60px; }
}
${C} .hud-end-join { font-size: 11px; line-height: 14px; }
${endLayoutCss()}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = END_SCREEN_CSS;
  document.head.appendChild(style);
}

// What a card hands the screen: the result with its buttons, the boxes
// under it, its table, the boxes of the side column and the words under
// them, and the box with a place of its own. The battle royale's lead
// holds the level bar and the Grafts, its side the ladder over the
// feedback box; the 5v5's side holds the feedback box and the Discord
// line under it, and its ladder stands under the result (under the
// scoreboard on a phone).
export interface EndParts {
  head: HTMLElement;
  lead: readonly HTMLElement[];
  table: HTMLElement | null;
  side: readonly HTMLElement[];
  foot: HTMLElement | null;
  ladder: HTMLElement | null;
}

function div(cls: string): HTMLElement {
  const e = document.createElement('div');
  e.className = cls;
  return e;
}

// The sheet's parts in the document's order, which is the order Tab walks
// them in (the grid places them by name, whatever the order): the result
// and its buttons first, the 5v5's ladder next (it stands under the
// result), then the table and the side column.
export const END_ORDER = ['lead', 'ladder', 'table', 'side'] as const;

// Fills a card's root (the battle royale's screen, the HUD's overlay) with
// the sheet of boxes.
export function fillEndScreen(root: HTMLElement, card: EndCard, parts: EndParts): HTMLElement {
  ensureCss();
  root.classList.add(END_ROOT.slice(1));
  const sheet = div(`end-sheet ${card}`);
  const lead = div('end-lead');
  parts.head.classList.add('end-box', 'end-head');
  lead.appendChild(parts.head);
  for (const b of parts.lead) {
    b.classList.add('end-box');
    lead.appendChild(b);
  }
  parts.table?.classList.add('end-box', 'end-table');
  const side = div('end-side');
  for (const b of parts.side) {
    b.classList.add('end-box');
    side.appendChild(b);
  }
  if (parts.foot) side.appendChild(parts.foot);
  parts.ladder?.classList.add('end-box');
  const placed: Record<(typeof END_ORDER)[number], HTMLElement | null> = {
    lead,
    ladder: parts.ladder,
    table: parts.table,
    side,
  };
  for (const key of END_ORDER) {
    const part = placed[key];
    if (part) sheet.appendChild(part);
  }
  root.appendChild(sheet);
  return sheet;
}
