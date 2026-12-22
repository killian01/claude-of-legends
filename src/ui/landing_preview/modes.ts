import { frayBand } from '../fray_tiles';
import {
  frayDoor,
  HERO_RANKED_LINE,
  HERO_ROYALE_LINE,
  LANDING_WAYS,
  type LandingDoor,
  type LandingWay,
} from '../landing_modes';
import { orchardCard } from '../map_cards';
import { el } from '../menu';
import { buildRoyaleTiles, soloReturnLabel } from '../royale_tiles';
import './modes.css';

function wayFor(id: LandingWay['id']): LandingWay {
  return LANDING_WAYS.find((way) => way.id === id)!;
}

export function door(id: LandingWay['id']): LandingDoor {
  return wayFor(id).door;
}

export function heroButtons(play: (door: LandingDoor) => void) {
  const shortcut = (id: 'classic' | 'respawn', cls: string, description: string) => {
    const target = door(id);
    const button = el('button', cls);
    const hint = id === 'respawn' && soloReturnLabel('solo');
    if (hint) {
      const label = el('span', 'preview-retry', target.call);
      label.append(' ', el('small', '', hint));
      button.append(label);
    } else button.textContent = target.call;
    button.type = 'button';
    button.setAttribute('aria-description', description);
    button.addEventListener('click', () => play(target));
    return button;
  };
  return {
    playBtn: shortcut('classic', 'menu-btn pg-play glow', HERO_RANKED_LINE),
    royale: shortcut('respawn', 'preview-modes', HERO_ROYALE_LINE),
  };
}

export function mapChoices(
  play: (door: LandingDoor) => void,
  weekly: HTMLElement,
  code: HTMLFormElement,
  meetup?: HTMLElement,
): HTMLElement {
  const grid = el('div', 'map-choices');
  const action = (id: 'classic' | 'lobby', text?: string): HTMLButtonElement => {
    const way = wayFor(id);
    const button = el('button', 'map-action', text ?? way.door.call);
    button.type = 'button';
    button.dataset.way = id;
    button.onclick = () => play(way.door);
    return button;
  };
  const classic = orchardCard();
  const team = el('div', 'map-buttons');
  team.append(action('classic'), weekly);
  const privateGame = el('div', 'map-extra');
  privateGame.append(action('lobby', 'Create lobby'), code);
  classic.append(team, privateGame);

  grid.append(
    classic,
    buildRoyaleTiles((id) => play(door(id)), meetup, 'solo'),
    frayBand((game) => play(frayDoor(game))),
  );
  return grid;
}
