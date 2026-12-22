import { CODE_MAX, normalizeJoinCode } from '../game/invite';
import type { FrayGameId } from '../sim/content/bouts/games';
import type { RoyaleVariant } from '../sim/royale/types';
import { frayBand } from './fray_tiles';
import { PLAY_TILES, type PlayTile, type TileId } from './home_tiles';
import { orchardCard } from './map_cards';
import { el } from './menu';
import { buildRoyaleTiles } from './royale_tiles';
import './play_tiles.css';

export function buildPlayTiles(
  onPick: (tile: PlayTile) => void,
  onRoyale: (way: RoyaleVariant) => void,
  onFray: (game: FrayGameId) => void,
  join: HTMLElement,
  meetup?: HTMLElement,
) {
  const tile = (id: TileId, label?: string) => {
    const entry = PLAY_TILES.find((t) => t.id === id)!;
    const button = el('button', 'tile map-action', label ?? entry.title);
    button.type = 'button';
    button.dataset.tile = id;
    button.title = entry.line;
    button.onclick = () => onPick(entry);
    return button;
  };
  const grid = el('div', 'map-choices');
  const classic = orchardCard();
  const actions = el('div', 'map-buttons');
  const ranked = tile('ranked', 'Play ranked');
  ranked.dataset.way = 'classic';
  actions.append(ranked, tile('practice'));
  const other = el('div', 'map-extra');
  other.append(tile('bots', 'Bot Academy'), tile('forge'));
  classic.append(actions, other);
  grid.append(classic, buildRoyaleTiles(onRoyale, meetup), frayBand(onFray));
  join.prepend(tile('lobby', 'Create lobby'));
  return grid;
}

// The join line. A code carried in by an invite link lights it up and
// takes the focus, so Enter is all that is left to press.
export function buildJoinLine(
  prefill: string | undefined,
  onJoin: (code: string) => void,
): HTMLElement {
  const line = el('div', 'home-join');
  const label = el('label', '', 'Lobby code');
  const code = el('input', 'menu-input');
  code.id = 'home-join-code';
  label.htmlFor = code.id;
  code.placeholder = 'Lobby code';
  code.maxLength = CODE_MAX;
  code.autocomplete = 'off';
  code.spellcheck = false;
  code.setAttribute('autocapitalize', 'characters');
  const join = el('button', 'menu-btn', 'Join');
  join.type = 'button';
  const submit = (): void => {
    const normalized = normalizeJoinCode(code.value);
    if (normalized) onJoin(normalized);
  };
  join.addEventListener('click', submit);
  code.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  if (prefill) {
    code.value = prefill;
    line.classList.add('lit');
    join.classList.add('primary');
    // The line is not in the document yet; focus once it is.
    queueMicrotask(() => code.focus());
  }
  line.append(label, code, join);
  return line;
}
