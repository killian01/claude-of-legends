// The choice between two matches of a Thornfray: "Another game" on the end
// screen comes back to the menu's own band of games (ui/fray_tiles.ts),
// alone on its screen, with a way home.

import type { FrayGameId } from '../sim/content/bouts/games';
import { frayBand } from './fray_tiles';
import { el, screen } from './menu';

export function showFrayChoice(
  container: HTMLElement,
  opts: { onPick: (game: FrayGameId) => void; onBack: () => void },
): { remove(): void } {
  const { root, card } = screen(container);
  card.classList.add('fray-choice');
  const back = el('button', 'menu-btn', 'Home') as HTMLButtonElement;
  back.type = 'button';
  back.addEventListener('click', opts.onBack);
  card.append(frayBand(opts.onPick), back);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    opts.onBack();
  };
  window.addEventListener('keydown', onKey);
  return {
    remove: () => {
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
