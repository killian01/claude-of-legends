// The skin chips of a pick (champion select and the battle royale's card):
// the free skins, then the earned one with its own colours, a lock and the
// count until it is earned.

import type { Progress } from '../net/progress';
import { SKINS, type SkinDef } from '../sim/content/skins';
import { earnedState, howToEarn, takedownWords } from './earned_pick';
import './skin_row.css';

export interface SkinRowPick {
  championId: string;
  championName: string;
  // The skin on the turning body.
  shown: number;
  // What the team colour paints where a skin names no colour of its own.
  teamCss: string;
  progress: Progress | null;
  onPick: (index: number, locked: boolean) => void;
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

export function swatchOf(def: SkinDef, teamCss: string): string {
  if (def.earned) {
    const [deep, main, light] = def.earned.spell;
    return `linear-gradient(135deg, ${hex(deep)}, ${hex(main)} 50%, ${hex(light)})`;
  }
  const body = def.body === null ? teamCss : hex(def.body);
  return `linear-gradient(135deg, ${body} 55%, ${hex(def.accent)} 55%)`;
}

function span(cls: string, text = ''): HTMLSpanElement {
  const e = document.createElement('span');
  e.className = cls;
  e.textContent = text;
  return e;
}

export function paintSkinRow(row: HTMLElement, pick: SkinRowPick): void {
  row.textContent = '';
  const earned = earnedState(pick.progress, pick.championId);
  for (const [i, def] of (SKINS[pick.championId] ?? []).entries()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-skin';
    btn.classList.toggle('picked', i === pick.shown);
    const swatch = span('menu-skin-swatch');
    swatch.style.background = swatchOf(def, pick.teamCss);
    const locked = earned?.index === i && earned.locked;
    if (earned?.index === i) {
      btn.classList.add('earned');
      btn.classList.toggle('locked', locked);
      btn.style.setProperty('--skin-glow', hex(def.accent));
      btn.append(swatch, span('menu-skin-name', def.name));
      if (locked) {
        btn.append(span('menu-skin-lock'), span('menu-skin-count', takedownWords(earned)));
        btn.style.setProperty('--skin-part', `${(100 * earned.takedowns) / earned.goal}%`);
        btn.setAttribute('aria-label', `${def.name}, locked, ${takedownWords(earned)}`);
      }
    } else {
      btn.textContent = def.name;
      btn.appendChild(swatch);
    }
    btn.addEventListener('click', () => pick.onPick(i, locked));
    row.appendChild(btn);
  }
  if (earned?.locked && earned.index === pick.shown) {
    const hint = document.createElement('div');
    hint.className = 'menu-skin-hint';
    hint.textContent = howToEarn(pick.championName);
    row.appendChild(hint);
  }
}
