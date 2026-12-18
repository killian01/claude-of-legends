// One symbol for a mode from its button through champion pick and the queue.
import type { RoyaleVariant } from '../sim/royale/types';

export type PlanetEmblemKind = RoyaleVariant | 'thornfray';

export const emblems = {
  respawn:
    'M33 16a14 14 0 0 0-25-3l-2 4m0-8v8l8-2M7 24a14 14 0 0 0 25 3l2-4m0 8v-8l-8 2M20 10l3 7 6 3-6 3-3 7-3-7-6-3 6-3Z',
  one_life: 'M20 2l5 8-2 15h-6l-2-15ZM20 10v15m-10-4 3 4h14l3-4M20 25v7m-3 3 3-3 3 3-3 3Z',
  thornfray: 'M6 27 3 11l10 9 7-15 7 15 10-9-3 16-14 3ZM7 32l13 3 13-3M20 16l3 5-3 4-3-4Z',
};

export function modeIcon(id: keyof typeof emblems): SVGSVGElement {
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
