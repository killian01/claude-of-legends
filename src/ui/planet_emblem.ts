// One symbol for a mode from its button through champion pick and the
// queue: the battle royale's two rule sets, and each of a Thornfray's games.
import type { FrayGameId } from '../sim/content/bouts/games';
import type { RoyaleVariant } from '../sim/royale/types';

export type PlanetEmblemKind = RoyaleVariant | FrayGameId;

export const emblems: Readonly<Record<PlanetEmblemKind, string>> = {
  respawn:
    'M33 16a14 14 0 0 0-25-3l-2 4m0-8v8l8-2M7 24a14 14 0 0 0 25 3l2-4m0 8v-8l-8 2M20 10l3 7 6 3-6 3-3 7-3-7-6-3 6-3Z',
  one_life: 'M20 2l5 8-2 15h-6l-2-15ZM20 10v15m-10-4 3 4h14l3-4M20 25v7m-3 3 3-3 3 3-3 3Z',
  // Two blades crossed.
  team_takedowns:
    'M6 5l3 9 15 15 5-5L14 9ZM22 31l9-9m-2 2 6 6m-3 4 5-5M34 5l-3 9-7 7M26 9l-6 6M16 29l-5-5 3-3M18 31l-9-9m2 2-6 6m3 4-5-5Z',
  // The giant's horned head.
  hunt: 'M8 5c-3 8 0 13 5 15v7l7 8 7-8v-7c5-2 8-7 5-15-1 6-5 8-8 8h-8c-3 0-7-2-8-8ZM15 22l4 2m6-2-4 2m-3 6h4Z',
  // A flag planted.
  points: 'M11 36V4M6 36h10M11 6c7-4 11 4 21 0v14c-10 4-14-4-21 0Z',
  // The last crown.
  last_standing: 'M6 27 3 11l10 9 7-15 7 15 10-9-3 16-14 3ZM7 32l13 3 13-3M20 16l3 5-3 4-3-4Z',
};

export function modeIcon(id: PlanetEmblemKind): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', emblems[id]);
  svg.append(path);
  return svg;
}

export function planetEmblem(kind: PlanetEmblemKind): HTMLElement {
  const mark = document.createElement('span');
  mark.className = `planet-emblem ${kind}`;
  mark.setAttribute('aria-hidden', 'true');
  mark.append(modeIcon(kind));
  return mark;
}
