// The earned skin on the Champions page: the champion wearing it, its name,
// and how far its count is.

import type { Progress } from '../net/progress';
import { earnedState, howToEarn, takedownWords } from './earned_pick';
import { resultHero } from './result_hero';
import './skin_card.css';

export function skinCard(
  progress: Progress | null,
  championId: string,
  championName: string,
): HTMLElement | null {
  const state = earnedState(progress, championId);
  if (!state) return null;
  const card = document.createElement('div');
  card.className = `skin-card${state.locked ? ' locked' : ''}`;
  const words = document.createElement('div');
  const line = (tag: 'small' | 'b' | 'span', text: string) => {
    const e = document.createElement(tag);
    e.textContent = text;
    words.appendChild(e);
  };
  line('small', 'Earned skin');
  line('b', state.name);
  line('span', state.locked ? takedownWords(state) : 'Yours');
  if (state.locked) line('span', howToEarn(championName));
  card.append(resultHero(championId, state.index, true), words);
  return card;
}
