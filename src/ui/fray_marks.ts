// The labels of what a Thornfray's game fights over, drawn on the stage
// beside the HUD (docs/design/thornfray.md, Labels in the world): each goal's
// word over it, or at the screen's edge with an arrow and how far it is. Its
// ink is who holds it, its rim fills as it is taken. Projected every
// picture through the planet's projector (render/royale_cues.ts), placed by
// ui/fray_place.ts. This module only draws.

import { rectOnStage } from '../game/match_stage';
import { type RoyaleProjector, royaleProjector } from '../render/royale_cues';
import { setData } from './dom_write';
import type { FrayGoal } from './fray_goals';
import { type MarkPlace, type MarkTarget, placeMarks, wayAround } from './fray_place';
import { distanceLabel, type EdgeRect, type EdgeView } from './royale_edges';
import { arcDistance } from './royale_moments';
import './fray_marks.css';

// How high over the ground a point's label hangs, over its stones; the
// giant's hangs over its nameplate.
const POINT_LIFT_M = 5;
const NAME_PX = 24;
// How often the boxes the labels keep off are measured.
const MEASURE_MS = 500;
const COVERS = '.fray-panel, .fray-down';
const OBSTACLES =
  '.hud-slot, .hud-attack, .hud-bottom, .stick-base, .stick-ghost, .touchbar, .fray-feed, ' +
  '.co-quick, canvas[style*="right"]';

interface Node {
  root: HTMLElement;
  pin: HTMLElement;
  way: HTMLElement;
  far: HTMLElement;
  w: number;
  h: number;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};

export class FrayMarks {
  private readonly layer = el('div', 'fray-marks');
  private readonly nodes = new Map<string, Node>();
  private goals: readonly FrayGoal[] = [];
  private covers: EdgeRect[] = [];
  private obstacles: EdgeRect[] = [];
  private measuredAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly root: HTMLElement,
    // The champion the screen follows: its own label needs no arrow.
    private readonly selfId: number,
  ) {
    (root.parentElement ?? root).appendChild(this.layer);
  }

  show(goals: readonly FrayGoal[]): void {
    this.goals = goals;
  }

  private node(g: FrayGoal): Node {
    let n = this.nodes.get(g.key);
    if (!n) {
      const root = el('div', `fray-mark${g.word.length > 1 ? ' word' : ''}`);
      const pin = el('div', 'fray-pin');
      pin.append(el('b', '', g.word));
      const way = el('i', 'fray-way');
      const far = el('small', '');
      root.append(way, pin, far);
      this.layer.appendChild(root);
      n = { root, pin, way, far, w: pin.offsetWidth, h: pin.offsetHeight };
      this.nodes.set(g.key, n);
    }
    setData(n.root, 'tone', g.tone);
    setData(n.root, 'take', g.taking?.tone ?? '');
    n.root.classList.toggle('both', g.contested);
    const share = (g.taking ? g.taking.share : 1).toFixed(2);
    if (n.pin.style.getPropertyValue('--f') !== share) n.pin.style.setProperty('--f', share);
    return n;
  }

  private target(g: FrayGoal, n: Node, eye: RoyaleProjector, k: number): MarkTarget | null {
    const body = (over: boolean) => (g.unitId !== null ? eye.unit?.(g.unitId, over) : null);
    const feet = body(false) ?? eye.project(g.at, 0.1);
    const top = body(true);
    // Clear of the name over the giant's bar.
    const head = top ? { ...top, y: top.y - NAME_PX * k } : eye.project(g.at, POINT_LIFT_M);
    if (!feet || !head) return null;
    const bearing = feet.hidden ? (eye.bearing(g.at) ?? undefined) : undefined;
    const plated = top !== null && top !== undefined;
    return { key: g.key, feet, head, bearing, w: n.w * k, h: n.h * k, plated };
  }

  // Every picture, once it is drawn (game/boot.ts): placed before it, the
  // labels swam a frame behind the ground they stand on.
  place(): void {
    const eye = royaleProjector();
    const seen = new Set<string>();
    if (eye && this.goals.length > 0) {
      const compact = this.root.classList.contains('compact');
      const size = eye.view();
      // The interface size (game/ui_scale.ts), which the HUD beside it has.
      const k = Number(this.root.style.zoom) || 1;
      const side = (compact ? 30 : 46) * k;
      const view: EdgeView = { ...size, top: side, right: side, bottom: side + 16 * k, left: side };
      this.measure();
      const targets: MarkTarget[] = [];
      for (const g of this.goals) {
        const t = this.target(g, this.node(g), eye, k);
        if (t) targets.push(t);
      }
      const self = eye.self();
      for (const p of placeMarks(targets, view, this.covers, this.obstacles, compact, k)) {
        const g = this.goals.find((x) => x.key === p.key);
        const n = this.nodes.get(p.key);
        if (!g || !n || (!p.stands && g.unitId === this.selfId)) continue;
        // Prey in view is a red champion like the others: only the way to it
        // is said.
        if (p.stands && g.kind === 'prey') continue;
        seen.add(p.key);
        this.draw(n, p, k, self ? distanceLabel(arcDistance(self, g.at)) : '');
      }
    }
    for (const [key, n] of this.nodes) {
      if (seen.has(key)) continue;
      n.root.remove();
      this.nodes.delete(key);
    }
  }

  private draw(n: Node, p: MarkPlace, k: number, far: string): void {
    n.root.classList.toggle('stands', p.stands);
    n.root.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${k})`;
    if (p.stands) return;
    const way = wayAround(p.angle, n.w, n.h);
    n.way.style.transform = `translate(${way.x.toFixed(1)}px, ${way.y.toFixed(1)}px) rotate(${p.angle.toFixed(3)}rad)`;
    n.far.style.top = `${way.under ? n.h / 2 + 3 : -n.h / 2 - 19}px`;
    if (n.far.textContent !== far) n.far.textContent = far;
  }

  // What the labels keep off, in the stage's pixels.
  private measure(): void {
    const now = performance.now();
    if (now - this.measuredAt < MEASURE_MS) return;
    this.measuredAt = now;
    const stage = this.layer.parentElement;
    if (!stage) return;
    const boxes = (pick: string): EdgeRect[] => {
      const out: EdgeRect[] = [];
      for (const node of stage.querySelectorAll<HTMLElement>(pick)) {
        const b = node.getBoundingClientRect();
        if (b.width <= 0 || b.height <= 0) continue;
        if (getComputedStyle(node).visibility === 'hidden') continue;
        const r = rectOnStage(node, b);
        out.push({ left: r.left - 4, top: r.top - 4, right: r.right + 4, bottom: r.bottom + 4 });
      }
      return out;
    };
    this.covers = boxes(COVERS);
    this.obstacles = boxes(OBSTACLES);
  }

  dispose(): void {
    this.layer.remove();
    this.nodes.clear();
  }
}
