// The kill feed of a Thornfray's game: who took whom down, each name in its
// side's color (blue the viewer's, red the other side's, plain where each
// plays alone), and a seat changing hands. A few lines in the corner, each
// gone after its while. This module only draws; the names come with the
// death (ui/fray_hud.ts).

import { SEAT_LINE_MS, type SeatLine } from './seat_lines';

export const FEED_KEPT = 4;
const BLADES = 'M4 4 16 16M16 4 4 16M3 13l4 4M17 13l-4 4';

export interface FeedName {
  text: string;
  tone: 'mine' | 'theirs' | '';
}

export class FrayFeed {
  readonly el = document.createElement('div');

  constructor() {
    this.el.className = 'fray-feed';
  }

  private push(own: boolean, ...parts: Element[]): void {
    const line = document.createElement('div');
    if (own) line.className = 'fray-own';
    line.append(...parts);
    this.el.prepend(line);
    while (this.el.children.length > FEED_KEPT) this.el.lastElementChild?.remove();
    window.setTimeout(() => line.remove(), SEAT_LINE_MS);
  }

  private name(n: FeedName): HTMLElement {
    const e = document.createElement('span');
    e.className = n.tone;
    e.textContent = n.text;
    return e;
  }

  // `by` is null when nobody did it: the ground burned the champion.
  fall(by: FeedName | null, who: FeedName, own: boolean): void {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', BLADES);
    svg.append(path);
    if (by) this.push(own, this.name(by), svg, this.name(who));
    else this.push(own, this.name(who), this.words('burned'));
  }

  private words(text: string): HTMLElement {
    const e = document.createElement('span');
    e.className = 'words';
    e.textContent = text;
    return e;
  }

  seat(line: SeatLine): void {
    this.push(false, this.name({ text: line.name, tone: '' }), this.words(line.words));
  }
}
