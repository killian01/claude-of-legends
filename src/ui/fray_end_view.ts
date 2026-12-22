// A Thornfray's end screen on screen (docs/design/thornfray.md, The end),
// from ui/fray_end.ts: the champion with the result and the three ways on at
// the left, the eight champions at the right. This module only draws.

import type { PostMatchAction } from '../game/flow';
import type { FrayResult } from '../net/fray_wire';
import { setPortrait } from './champion_art';
import { END_ROOT } from './end_layout';
import { END_WAYS, type FrayEndGroup, type FrayEndSeat, frayEndModel } from './fray_end';
import { resultHero } from './result_hero';
import './fray_end.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};

function row(s: FrayEndSeat, points: boolean): HTMLElement {
  const line = el('div', `fray-seat${s.self ? ' self' : ''}`);
  const img = el('img', '');
  img.alt = '';
  setPortrait(img, s.championId, 0x6b5a2e);
  const who = el('span', 'who', s.name);
  if (s.bot) who.append(el('i', '', 'BOT'));
  line.append(img, who);
  if (points) line.append(el('b', '', String(s.points ?? 0)));
  line.append(el('b', '', String(s.takedowns)), el('b', 'falls', String(s.falls)));
  return line;
}

function group(g: FrayEndGroup, points: boolean): HTMLElement {
  const box = el('div', `fray-side ${g.tone}`);
  box.append(...g.seats.map((s) => row(s, points)));
  return box;
}

export function frayEnd(
  result: FrayResult,
  skin: number,
  onExit: (action: PostMatchAction) => void,
): HTMLElement {
  const m = frayEndModel(result);
  const points = m.groups.some((g) => g.seats.some((s) => s.points !== null));
  // The HUD hides what is not an end screen's root while one is up.
  const root = el('div', `fray-end ${END_ROOT.slice(1)}`);
  const head = el('section', `fray-end-head${m.won ? ' won' : ''}`);
  if (m.championId) head.append(resultHero(m.championId, skin, m.won));
  const words = el('div', 'fray-end-words');
  words.append(el('small', '', m.title), el('h2', '', m.text), el('p', '', m.line));
  const ways = el('div', 'fray-end-ways');
  for (const action of ['again', 'other', 'menu'] as const) {
    const b = el('button', action === 'again' ? 'primary' : '', END_WAYS[action]);
    b.type = 'button';
    b.dataset.exit = action;
    b.addEventListener('click', () => onExit(action));
    ways.append(b);
  }
  head.append(words, ways);
  const table = el('section', `fray-end-table${points ? ' points' : ''}`);
  const cols = el('div', 'fray-seat cols');
  cols.append(el('span', ''), el('span', ''));
  if (points) cols.append(el('small', '', 'Points'));
  cols.append(el('small', '', 'Takedowns'), el('small', '', 'Falls'));
  table.append(cols, ...m.groups.map((g) => group(g, points)));
  const sheet = el('div', 'fray-end-sheet');
  sheet.append(head, table);
  root.append(sheet);
  return root;
}
