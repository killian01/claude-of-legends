import orchard from './landing_preview/orchard.webp';
import wanderseed from './landing_preview/wanderseed.webp';
import { el } from './menu';
import './map_cards.css';

function map(art: string, place: string, title: string, line: string): HTMLElement {
  const card = el('article', 'map-card');
  const image = el('img', '');
  image.src = art;
  image.alt = '';
  image.loading = 'lazy';
  const copy = el('div', 'map-copy');
  copy.append(el('small', '', place), el('h3', '', title), el('p', '', line));
  card.append(image, copy);
  return card;
}

export function orchardCard() {
  return map(
    orchard,
    'Star Orchard',
    'Classic 5v5',
    'Push three lanes and break the enemy Sanctum.',
  );
}

export function wanderseedCard() {
  return map(wanderseed, 'Wanderseed', 'Battle Royale', 'Up to 50 players · Solo, trios or fives');
}
