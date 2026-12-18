import { BOUT_SEATS, BOUTS } from '../sim/content/bouts/match';
import type { RoyaleVariant } from '../sim/royale/types';
import { THORNFRAY_TITLE } from './bout_text';
import { wanderseedCard } from './map_cards';
import { el } from './menu';
import { royaleMode } from './royale_modes';

export type RoyaleWay = RoyaleVariant | 'thornfray';

import { modeIcon } from './planet_emblem';

export function buildRoyaleTiles(onPick: (way: RoyaleWay) => void, live?: HTMLElement) {
  const card = wanderseedCard();
  const variants = el('div', 'map-variants');
  const variant = (id: RoyaleWay, rule: string) => {
    const button = el('button', 'map-action royale-tile');
    button.type = 'button';
    button.dataset.way = button.dataset.royale = id;
    const name = id === 'thornfray' ? THORNFRAY_TITLE : royaleMode(id).title;
    button.append(modeIcon(id), name, el('small', '', rule));
    button.addEventListener('click', () => onPick(id));
    return button;
  };
  const thorn = variant('thornfray', `${BOUT_SEATS} players · ${BOUTS} rounds`);
  if (live) thorn.append(live);
  variants.append(
    variant('respawn', 'Back in 5 seconds'),
    variant('one_life', 'Last alive wins'),
    thorn,
  );
  card.append(variants);
  return card;
}
