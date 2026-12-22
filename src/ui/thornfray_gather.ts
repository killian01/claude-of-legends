// A Thornfray's gathering on screen (docs/design/thornfray.md): the few
// seconds before a game's match, one card with the game's title and its
// line, the eight seats as marks that light as people come in, a bar that
// runs out as it starts, its opener's Start now, and Cancel. It stays over
// the match it starts until the match's first frame is drawn
// (game/first_frame.ts), as the battle royale's joining card does. The
// server's thornfray_gather tells the numbers, each second and on a change.

import type { FrayGather } from '../net/fray_wire';
import type { FrayGame } from '../sim/content/bouts/games';
import { BOUT_SEATS } from '../sim/content/bouts/match';
import { el, screen } from './menu';
import { planetEmblem } from './planet_emblem';
import './thornfray_gather.css';

// The longest a gathering waits, seconds: the bar is full there.
export const GATHER_FULL_S = 10;

export function gatherShare(startsIn: number): number {
  return Math.max(0, Math.min(1, startsIn / GATHER_FULL_S));
}

export interface GatherController {
  // What the server told of the gathering.
  update(g: FrayGather): void;
  // The match is built under the card: it rises over the match until it
  // is removed.
  overMatch(): void;
  remove(): void;
}

export function showThornfrayGathering(
  container: HTMLElement,
  game: FrayGame,
  opts: { onCancel: () => void; onStart: () => void },
): GatherController {
  const { root, card } = screen(container);
  card.classList.add('tf-gather');
  const seats = el('div', 'tf-gather-seats');
  const marks = Array.from({ length: BOUT_SEATS }, () => el('i', ''));
  seats.append(...marks);
  const bar = el('div', 'menu-progress');
  const fill = el('i', '');
  fill.style.width = '100%';
  bar.appendChild(fill);
  const start = el('button', 'menu-btn primary', 'Start now') as HTMLButtonElement;
  start.type = 'button';
  start.hidden = true;
  start.addEventListener('click', () => {
    start.disabled = true;
    opts.onStart();
  });
  const cancel = el('button', 'menu-btn', 'Cancel') as HTMLButtonElement;
  cancel.type = 'button';
  cancel.addEventListener('click', opts.onCancel);
  const btns = el('div', 'tf-gather-btns');
  btns.append(start, cancel);
  card.append(
    planetEmblem(game.id),
    el('h1', 'menu-title', game.title),
    el('p', 'tf-gather-line', game.line),
    seats,
    bar,
    btns,
  );
  return {
    update: (g) => {
      for (const [i, m] of marks.entries()) m.classList.toggle('in', i < g.people);
      seats.setAttribute('aria-label', `${g.people} of ${g.of}`);
      fill.style.width = `${Math.round(gatherShare(g.startsIn) * 100)}%`;
      start.hidden = !g.opener;
    },
    overMatch: () => root.classList.add('tf-gather-over'),
    remove: () => root.remove(),
  };
}
