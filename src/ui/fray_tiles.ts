// The games of a Thornfray on the menu (docs/design/thornfray.md): one band
// under the two maps, on the landing and on the home alike, with the mode's
// name, its one line, and a tile for each released game: a picture of it,
// who is against whom, its title, its line, and nothing else. The same band is the choice
// "Another game" goes back to (ui/fray_choice.ts).

import { type FrayGame, type FrayGameId, openFrayGames } from '../sim/content/bouts/games';
import hunt from './fray_art/hunt.webp';
import last_standing from './fray_art/last_standing.webp';
import points from './fray_art/points.webp';
import team_takedowns from './fray_art/team_takedowns.webp';
import { FRAY_LINE, FRAY_TITLE } from './fray_text';
import './fray_tiles.css';

export const FRAY_ART: Readonly<Record<FrayGameId, string>> = {
  team_takedowns,
  hunt,
  points,
  last_standing,
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};

export function frayBand(
  onPick: (game: FrayGameId) => void,
  games: readonly FrayGame[] = openFrayGames(),
): HTMLElement {
  const band = el('section', 'fray-band');
  const head = el('header', '');
  head.append(el('h3', '', FRAY_TITLE), el('p', '', FRAY_LINE));
  const tiles = el('div', 'fray-tiles');
  for (const game of games) {
    const tile = el('button', 'fray-tile');
    tile.type = 'button';
    tile.dataset.fray = game.id;
    const art = el('img', '');
    art.src = FRAY_ART[game.id];
    art.alt = '';
    art.loading = 'lazy';
    tile.append(art, el('i', '', game.who), el('b', '', game.title), el('span', '', game.line));
    tile.addEventListener('click', () => onPick(game.id));
    tiles.append(tile);
  }
  band.append(head, tiles);
  return band;
}
