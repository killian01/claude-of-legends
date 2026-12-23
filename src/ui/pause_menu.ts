// The pause menu (the Escape menu): the title, then its boxes laid over the
// screen (ui/pause_layout.ts has the grid): the actions (Resume, Toggle
// fullscreen, Copy invite in public Solo, Leave match), the settings panel, and the ladder box over the
// feedback box. While a Respawn champion is down, the title's row says when
// it comes back (pauseWaitLine; in a 5v5, ui/five_wait.ts fiveBackLine), so the menu opened over a fall does not
// read as the match's end. The HUD makes the overlay, the ladder box, the feedback box
// and the settings panel, and keeps their behavior; this places them and
// gives the menu its look. A box shows what it holds: the ladder box stays
// hidden in a match that does not score, and the feedback box takes the
// stack's height then.

import { soloInviteUrl, validSoloKey } from '../game/solo_invite';
import type { RoyaleView } from '../net/royale_wire';
import { keyed } from './keyed';
import { pauseLayoutCss } from './pause_layout';
import { backLine } from './royale_text';

export const PAUSE_TITLE = 'Paused view';
export const PAUSE_RESUME = 'Resume';
export const PAUSE_FULLSCREEN = 'Toggle fullscreen';
export const PAUSE_LEAVE = 'Leave match';
export const PAUSE_SETTINGS = 'Settings';
export const INVITE_GAP_PX = 6;

// The title row's line over a fall: in Respawn, while the own champion is
// down and the match goes on, when it comes back and that it keeps its
// level and build (royale_text.ts backLine); null anywhere else, the line
// hidden.
export function pauseWaitLine(
  variant: 'respawn' | 'one_life' | null,
  dead: boolean,
  over: boolean,
  left: number,
): string | null {
  if (variant !== 'respawn' || !dead || over) return null;
  return backLine(left, true);
}

// Every rule under the menu's own class, at a weight above the HUD's
// rules for its modal overlays and the boxes' rules on the end screen
// (ui/hud.ts), whichever stylesheet the page added last.
const M = '.hud .hud-overlay.modal.hud-pause';
const C = '.hud.compact .hud-overlay.modal.hud-pause';

export const PAUSE_MENU_CSS = `
/* While the menu is up, the HUD's own blocks and what the match stage
   draws over the HUD (the battle royale's edge arrows, the minimap) stand
   down: between the boxes only the dimmed match shows, and nothing stands
   over them. Hidden rather than removed, so nothing moves under the menu.
   The turn wall keeps its dark ground under the menu, its words already
   let go (ui/hud.ts). At once, not at the end of a block's own fade (the
   first steps' card fades out over 0.4 s): fading, it still showed and
   its button still took the keyboard's Tab. */
.hud.paused > :not(.hud-pause):not(.hud-turn), .hud.paused ~ * {
  visibility: hidden; transition: none;
}
${M} {
  justify-content: flex-start; align-items: stretch; gap: 0; overflow-y: auto;
  background: radial-gradient(ellipse at 50% 40%, #10273eab, #030916ed);
  text-shadow: none; scrollbar-width: thin; scrollbar-color: #6e5a24 transparent;
}
${C} { justify-content: flex-start; overflow-y: auto; gap: 0; }
${M} .hud-pause-sheet { width: 100%; margin: auto; flex: none; min-height: 0; }
${M} .hud-pause-head { display: flex; align-items: center; gap: 16px; min-width: 0; }
/* The title in the menus' display face, like the battle royale's. */
${M} .hud-pause-title {
  font-family: Cinzel, Georgia, serif; font-size: 30px; font-weight: 700; letter-spacing: 2px;
  line-height: 1; color: #ffebbe; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8); white-space: nowrap;
}
${M} .hud-pause-title { display:flex; align-items:center; gap:12px; }
${M} .hud-pause-title::before {
  content: ''; width: .44em; height: .62em; box-sizing:border-box;
  border-inline: .14em solid #eac57b;
}
${M} .hud-pause-live {
  flex:none; border: 1px solid #ca924b88; border-radius: 4px; background:#201b1a;
  color:#ffdaa4; padding: 4px 8px; font: 700 11px system-ui; letter-spacing:.04em;
}
${M} .hud-pause-head:has(.hud-pause-wait:not([hidden])) .hud-pause-live { display:none; }
/* The wait's line beside the title: one line, cut short before it wraps. */
${M} .hud-pause-wait {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 15px; font-weight: 700; color: #f0d27a; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8);
}
${M} .hud-pause-head::after {
  content: ''; flex: 1; height: 1px;
  background: linear-gradient(90deg, rgba(201, 168, 74, 0.6), rgba(201, 168, 74, 0));
}
${M} .hud-pause-card {
  pointer-events: auto; min-width: 0; margin: 0; width: auto; border-style: solid;
  border-color: #91764b9c; border-radius: 8px; color: #dce8f8; text-align: left;
  background: linear-gradient(155deg, #172d44fa, #0b182afa 58%, #07101efc);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}
${M} .hud-pause-label {
  display: flex; align-items: flex-start; gap: 10px; font-size: 11px; font-weight: 800;
  letter-spacing: 1.6px; text-transform: uppercase; color: #f6d794;
}
${M} .hud-pause-label::after {
  content: ''; flex: 1; height: 1px; margin-top: 7px; background: rgba(201, 168, 74, 0.22);
}
/* The actions: Resume first and lit, Leave match at the foot in a
   warning's color. */
${M} .hud-pause-actions {
  display:flex; flex-direction:column; position:relative; isolation:isolate; overflow:hidden;
  border-color: #b39356;
}
${M} .hud-pause-portrait {
  position:absolute; bottom:0; left:0; width:100%; height:68%; object-fit:cover; object-position:50% 24%;
  pointer-events:none; z-index:-1; mask-image:linear-gradient(transparent, #000e 18%, #000d 48%, transparent 98%);
}
${M} .hud-pause-btn, ${M} .hud-feedback-row .hud-menu-btn {
  background:#0b1829; border:1px solid #a68b57; color:#ffe4ac; border-radius:5px;
  cursor:pointer; transition: background-color .15s, border-color .15s;
}
${M} .hud-pause-btn:hover, ${M} .hud-feedback-row .hud-menu-btn:hover {
  background:#1b3249; border-color:#ffdc91; color:#fff1cf;
}
${M} .hud-pause-btn {
  margin: 0; width: 100%; flex: none; padding: 0 14px; display: flex; align-items: center;
  justify-content: center; font-size: 14px; font-weight: 700;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
${M} .hud-pause-btn.resume {
  border-color: #f0deae; color: #241a08; font-weight:800;
  background: linear-gradient(115deg,#ffedb9,#e0ad5b);
}
${M} .hud-pause-btn.resume:hover { filter:brightness(1.09); }
/* Share the fullscreen row. Its button keeps its normal height and bottom
   margin even when a manual copy field takes the invite's place. */
${M} .hud-pause-tools { display: flex; flex: none; align-items: flex-start; gap: ${INVITE_GAP_PX}px; }
${M} .hud-pause-tools [hidden] { display: none; }
${M} .hud-pause-tools.sharing > :is(.hud-pause-btn, .hud-pause-manual) {
  width: auto; min-width: 0; flex: 1 1 0; padding: 0 2px; white-space: normal; line-height: 1.15;
}
${M} .hud-pause-manual {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px;
  text-align: center; font: 600 11px/14px system-ui; color: #ffe4ac;
}
${M} .hud-pause-manual input {
  width: 100%; min-width: 0; height: 26px; border: 1px solid #a68b57; border-radius: 4px;
  font-size: 16px; background: #071222; color: #e4eeff; user-select: text; -webkit-user-select: text;
}
${M} .hud-pause-btn.leave {
  margin-top: auto; border-color: #ad6456; color: #ffb6a8; background: #291721;
}
${M} .hud-pause-btn.leave:hover { border-color: #f49074; background:#47202b; }
${M} :is(.hud-menu-btn, input, select, textarea):focus-visible {
  outline: 2px solid #ffdc91; outline-offset: 2px;
}
/* The settings: their rows, scrolled inside the box when the screen is
   shorter than the list. */
${M} .hud-pause-settings {
  display: flex; flex-direction: column; min-height: 0; overflow-y: auto;
  scrollbar-width: thin; scrollbar-color: #6e5a24 transparent;
}
${M} .hud-pause-settings .set-panel { margin: 0; flex: none; }
${M} .hud-pause-settings .set-row { font-size: 13px; }
${M} .hud-pause-settings .set-row,
${M} .hud-pause-settings .set-row label { color: #d9e7fa; }
${M} .set-row .set-val { color: #ffe3a2; }
${M} .set-row input { accent-color: #eabe6a; }
${M} .set-row select, ${M} .hud-feedback-field {
  color-scheme: dark; background:#071222; border-color:#48627e; color:#e4eeff;
}
${M} .set-row select:hover, ${M} .hud-feedback-field:focus { border-color: #e3b764; }
${M} .hud-feedback-field::placeholder {color:#9baec7}
${M} .hud-feedback-words b, ${M} .hud-feedback-thanks {color:#ffebbe}
${M} .hud-feedback-words span, ${M} .hud-ladder-level {color:#bdcee5}
${M} .hud-pause-settings .set-row select { min-height: 26px; min-width: 0; }
${M} .hud-pause-settings .set-row input[type='range'] { min-width: 0; }
/* The ladder box over the feedback box; the feedback field takes the
   height the ladder leaves. */
${M} .hud-pause-stack { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
${M} .hud-ladder {
  flex: none; border-color: #ab8a52;
  background: linear-gradient(115deg, #283044, #121d30 70%);
}
${M} .hud-feedback { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
/* Send at the field's foot, a button's height, rather than stretched
   along a field that grows with the box. */
${M} .hud-feedback-row { flex: 1 1 auto; min-height: 0; align-items: flex-end; }
${M} .hud-feedback-row .hud-menu-btn { margin: 0; }
${M} .hud-feedback-row .hud-menu-btn { align-self: flex-end; min-height: 40px; }
${M} .hud-feedback-field { align-self: stretch; min-height: 72px; }
/* A phone: smaller words, the buttons still a finger wide. */
${C} .hud-pause-title { font-size: 20px; letter-spacing: 1.5px; }
${C} .hud-pause-head { gap: 10px; }
${C} .hud-pause-card { border-radius: 10px; }
${C} .hud-pause-label { font-size: 10px; letter-spacing: 1.3px; }
${C} .hud-pause-label::after { margin-top: 6px; }
${C} .hud-pause-btn { font-size: 13px; padding: 0 8px; border-radius: 7px; }
${C} .hud-pause-settings .set-row { font-size: 12px; gap: 8px; }
${C} .hud-pause-settings .set-row select { min-height: 28px; }
${C} .hud-feedback-field { min-height: 44px; }
${C} .hud-feedback-row .hud-menu-btn { min-height: 44px; padding: 0 16px; }
${pauseLayoutCss()}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = PAUSE_MENU_CSS;
  document.head.appendChild(style);
}

export interface PauseMenuParts {
  online: boolean;
  inviteView?: () => RoyaleView | null | undefined;
  duelOffers?: () => { offersHidden: boolean; restoreOffers(): void } | undefined;
  portrait?: HTMLImageElement;
  settings: HTMLElement;
  ladder: HTMLElement;
  feedback: HTMLElement;
  // The wait's line (pauseWaitLine), kept by the HUD.
  wait: HTMLElement;
  // Played by touch: the buttons name no key.
  touch: boolean;
  onResume: () => void;
  onFullscreen: () => void;
  onLeave: () => void;
}

function div(cls: string, text?: string): HTMLElement {
  const e = document.createElement('div');
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = `hud-menu-btn hud-pause-btn ${cls}`;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

// An invite is for this public Solo only. Check again at the actual click,
// since the match keeps running while the menu is up.
function inviteKey(r: RoyaleView | null | undefined): string | undefined {
  if (r?.v !== 'respawn' || r.cw || r.tf || r.st === 'over') return;
  if (validSoloKey(r.inviteKey)) return r.inviteKey;
}

function inviteRow(
  fullscreen: HTMLButtonElement,
  read: NonNullable<PauseMenuParts['inviteView']>,
  offers: PauseMenuParts['duelOffers'],
) {
  const row = div('hud-pause-tools');
  fullscreen.title = PAUSE_FULLSCREEN;
  const copy = button('invite', 'Copy invite', () => void copyLink());
  copy.type = 'button';
  copy.setAttribute('aria-live', 'polite');
  const manual = document.createElement('label');
  manual.className = 'hud-pause-manual';
  manual.textContent = 'Copy URL';
  const field = document.createElement('input');
  field.readOnly = true;
  field.setAttribute('aria-label', 'Copy the Solo Respawn invite link manually');
  field.setAttribute('aria-description', 'Automatic copy failed. The link is selected.');
  field.addEventListener('click', () => field.select());
  manual.appendChild(field);
  row.append(fullscreen, copy, manual);
  copy.hidden = manual.hidden = true;

  let key: string | undefined;
  let shared: string | undefined;
  let restore = false;
  let revision = 0;
  function update(open: boolean): void {
    const next = open ? inviteKey(read()) : undefined;
    if (next === key) return;
    key = next;
    revision++;
    row.classList.toggle('sharing', !!key);
    fullscreen.textContent = key ? 'Full screen' : PAUSE_FULLSCREEN;
    restore = !!key && !!offers?.()?.offersHidden;
    const changed = !!key && !!shared && shared !== key;
    copy.textContent = restore ? 'Copy + show duels' : changed ? 'Copy new invite' : 'Copy invite';
    copy.title =
      (changed ? 'The previous invite expired on reconnect. ' : '') +
      'Copy invite link to this public Solo Respawn match' +
      (restore ? ' and show duel offers again' : '');
    copy.setAttribute('aria-description', copy.title);
    copy.hidden = !key;
    manual.hidden = true;
    field.value = '';
  }

  async function copyLink(): Promise<void> {
    if (copy.hidden) return;
    update(true);
    if (!key) return;
    if (restore) offers?.()?.restoreOffers();
    shared = key;
    const request = ++revision;
    const url = soloInviteUrl(key);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      if (request !== revision || key !== inviteKey(read())) return;
      copy.hidden = true;
      field.value = url;
      manual.hidden = false;
      field.focus({ preventScroll: true });
      field.select();
      return;
    }
    if (request === revision && key === inviteKey(read())) copy.textContent = 'Link copied!';
  }
  return { row, update };
}

// Where the keyboard stands as the menu opens or closes (the HUD calls it
// on every toggle): on Resume when it opens, so Enter resumes and Tab
// walks the boxes from the top; out of the menu when it closes, so no key
// is left in a hidden field, whose keys never reach the match.
export function settlePauseFocus(overlay: HTMLElement, open: boolean): void {
  if (open) {
    overlay.querySelector<HTMLElement>('.hud-pause-btn.resume')?.focus({ preventScroll: true });
    return;
  }
  const active = document.activeElement;
  if (active instanceof HTMLElement && overlay.contains(active)) active.blur();
}

// The HUD refreshes the invitation on toggle and as snapshots arrive.
export function fillPauseMenu(overlay: HTMLElement, parts: PauseMenuParts) {
  ensureCss();
  overlay.classList.add('hud-pause');
  const sheet = div('hud-pause-sheet');

  const head = div('hud-pause-head');
  parts.wait.classList.add('hud-pause-wait');
  const title = div('hud-pause-title', PAUSE_TITLE);
  title.id = 'pause-title';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-labelledby', title.id);
  head.append(title, parts.wait);
  if (parts.online) head.append(div('hud-pause-live', 'Match in progress'));

  const actions = div('hud-pause-card hud-pause-actions');
  if (parts.portrait) {
    parts.portrait.classList.add('hud-pause-portrait');
    parts.portrait.alt = '';
    actions.append(parts.portrait);
  }
  const fullscreen = button('fullscreen', PAUSE_FULLSCREEN, parts.onFullscreen);
  const invite =
    parts.online && parts.inviteView
      ? inviteRow(fullscreen, parts.inviteView, parts.duelOffers)
      : null;
  actions.append(
    button('resume', keyed(PAUSE_RESUME, 'Esc', parts.touch), parts.onResume),
    invite?.row ?? fullscreen,
    button('leave', PAUSE_LEAVE, parts.onLeave),
  );

  const settings = div('hud-pause-card hud-pause-settings');
  settings.append(div('hud-pause-label', PAUSE_SETTINGS), parts.settings);

  const stack = div('hud-pause-stack');
  parts.ladder.classList.add('hud-pause-card');
  parts.feedback.classList.add('hud-pause-card');
  stack.append(parts.ladder, parts.feedback);

  sheet.append(head, actions, settings, stack);
  overlay.appendChild(sheet);
  return invite?.update;
}
