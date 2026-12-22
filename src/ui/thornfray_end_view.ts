// A Thornfray's end screen on screen (docs/design/thornfray.md, The end): the
// battle royale's end screen (ui/end_screen.ts, its 'royale' card) holding
// the result with its three ways on and the table of the eight seats. What it says is
// ui/thornfray_end.ts; ui/royale_hud.ts lays it over the screen. This
// module only draws.

import type { PostMatchAction } from '../game/flow';
import type { FrayResult } from '../net/fray_wire';
import { CHAMPIONS } from '../sim/content/champions';
import { setPortrait } from './champion_art';
import { type ThornfrayEndModel, thornfrayEnd } from './thornfray_end';

const CSS = `
.br-end-row .won { margin-left: auto; padding-right: 8px; font-size: 11px; font-weight: 700;
  color: #93a87c; white-space: nowrap; }
.br-end-row .won.short { display: none; }
/* A phone's narrow table: the name first, the takedowns short, no
   champion's name. */
.hud.compact .br-end-row.tf .who small, .hud.compact .br-end-row .won.long { display: none; }
.hud.compact .br-end-row .won.short { display: inline; padding-right: 4px; }
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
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

function head(model: ThornfrayEndModel, onExit: (action: PostMatchAction) => void): HTMLElement {
  const card = el('div', `br-end-card${model.won ? ' won' : ''}`);
  const lines = el('div', 'end-lines');
  for (const line of model.lines) lines.appendChild(el('p', 'br-end-line', line));
  card.append(el('div', 'br-end-kicker', model.kicker), el('h2', '', model.title), lines);
  const btns = el('div', 'br-end-btns');
  const button = (text: string, action: PostMatchAction, primary = false): HTMLButtonElement => {
    const b = el('button', primary ? 'primary' : '', text);
    b.type = 'button';
    b.dataset.exit = action;
    b.addEventListener('click', () => onExit(action));
    return b;
  };
  btns.append(
    button(model.again, 'again', true),
    button(model.other, 'other'),
    button(model.home, 'menu'),
  );
  card.appendChild(btns);
  return card;
}

function table(model: ThornfrayEndModel): HTMLElement {
  const rank = el('div', 'br-end-rank');
  const rows = el('div', 'end-rows');
  for (const row of model.rows) {
    const line = el('div', `br-end-row tf${row.self ? ' self' : ''}`);
    const img = el('img', '');
    img.alt = '';
    setPortrait(img, row.championId, 0x6b5a2e);
    const who = el('span', 'who');
    who.appendChild(el('b', '', row.name));
    if (row.bot) who.appendChild(el('span', 'br-bot', 'BOT'));
    const champ = CHAMPIONS[row.championId]?.name.split(',')[0];
    if (champ) who.appendChild(el('small', '', champ));
    who.append(
      el('span', 'won long', `${row.takedowns} takedowns, ${row.falls} falls`),
      el('span', 'won short', `${row.takedowns}/${row.falls}`),
    );
    line.append(
      el('span', 'place', String(row.place)),
      img,
      who,
      el('span', 'score', String(row.count)),
    );
    rows.appendChild(line);
  }
  rank.append(el('h3', 'end-label end-rank-head', model.heading), rows);
  return rank;
}

// The boxes the end screen lays out: the result and the table.
export function thornfrayEndParts(
  result: FrayResult,
  onExit: (action: PostMatchAction) => void,
): { head: HTMLElement; lead: HTMLElement[]; table: HTMLElement | null } {
  ensureCss();
  const model = thornfrayEnd(result);
  return {
    head: head(model, onExit),
    lead: [],
    table: model.rows.length > 0 ? table(model) : null,
  };
}
