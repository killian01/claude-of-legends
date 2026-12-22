// What a Thornfray's game fights over, on the Wanderseed (docs/design/
// thornfray.md, Labels in the world): on the planet, on the countdown's
// globe and on the minimap, in the colors of the labels over them
// (ui/fray_goals.ts): blue the viewer's, red the other side's, white
// nobody's. A point is a ring of its radius with its ground tinted, stones
// at its heart (point_stones.ts) and a tall column; while a side takes it, a
// bold arc in that side's color runs round the ring as far as it has got.
// The giant of The Hunt is two rings at its feet; while it is only about to
// be, the outer one runs round as the warning does.

import * as THREE from 'three';
import type { Vec3 } from '../sim/geo';
import { FRAY_HEX, FRAY_INK, type FrayGoal } from '../ui/fray_goals';
import type { DotLook } from '../ui/map_dot';
import { loadStones, STONES_COLUMN_LIFT_M, STONES_SCALE, stonesCopy } from './point_stones';

export const MAX_GOALS = 5;
export const COLUMN_M = 14;
const ARC_STEPS = 72;

// The minimap's mark for a goal: a ring of its radius, or a dot for the
// giant, in its color as CSS.
export interface GoalDot {
  at: Vec3;
  radius: number;
  color: string;
  ring: boolean;
  // A point's letter, on its ring.
  letter: string | null;
  // Else a champion's dot, the giant's or its prey's (ui/map_dot.ts).
  look: DotLook;
  giant: boolean;
  unitId: number | null;
}

export function goalDots(goals: readonly FrayGoal[]): GoalDot[] {
  return goals.slice(0, MAX_GOALS).map((g) => ({
    at: g.at,
    radius: g.radius,
    color: FRAY_INK[g.tone],
    ring: g.kind === 'point',
    letter: g.kind === 'point' ? g.word : null,
    look: g.tone === 'mine' ? 'own' : 'enemy',
    giant: g.kind === 'giant',
    unitId: g.unitId,
  }));
}

// How many of the arc's triangles are drawn for a share taken.
export function arcCount(share: number): number {
  return Math.round(Math.max(0, Math.min(1, share)) * ARC_STEPS) * 6;
}

type Mark = Record<'ground' | 'ring' | 'arc' | 'column', THREE.Mesh> & {
  body: THREE.Object3D | null;
  crowns: THREE.MeshBasicMaterial[];
};

export class PlanetGoals {
  readonly group = new THREE.Group();
  private readonly ringGeo = flat(new THREE.RingGeometry(0.92, 1, ARC_STEPS));
  private readonly groundGeo = flat(new THREE.CircleGeometry(1, 48));
  private readonly columnGeo: THREE.CylinderGeometry;
  private readonly pool: Mark[] = [];
  private stones: THREE.Object3D | null = null;
  private asked = false;

  constructor(
    // A mark standing on the ground at p, its up the normal there, lifted
    // and scaled (PlanetMarks.standing).
    private readonly standing: (p: Vec3, lift: number, scale: number) => THREE.Matrix4,
  ) {
    this.group.name = 'planet-goals';
    this.columnGeo = new THREE.CylinderGeometry(0.35, 0.6, 1, 12, 1, true);
    this.columnGeo.translate(0, 0.5, 0);
    // The first mark stands ready, hidden: its programs link with the
    // planet's before its first frame.
    this.take(0);
  }

  private take(i: number): Mark {
    const have = this.pool[i];
    if (have) return have;
    const mesh = (
      geo: THREE.BufferGeometry,
      opacity: number,
      blending: THREE.Blending = THREE.NormalBlending,
    ): THREE.Mesh => {
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity,
        blending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const m = new THREE.Mesh(geo, material);
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
      return m;
    };
    const mark: Mark = {
      ground: mesh(this.groundGeo, 0.16),
      ring: mesh(this.ringGeo, 0.85),
      // Its own geometry: how much of it is drawn is its own.
      arc: mesh(flat(new THREE.RingGeometry(0.84, 1.04, ARC_STEPS)), 1),
      column: mesh(this.columnGeo, 0.4, THREE.AdditiveBlending),
      body: null,
      crowns: [],
    };
    this.pool.push(mark);
    return mark;
  }

  // A round with points is on: their stones are asked for.
  wantStones(): void {
    if (this.asked) return;
    this.asked = true;
    void loadStones().then((scene) => {
      this.stones = scene;
    });
  }

  // One frame. The giant's rings stand where it is drawn, when `drawnAt`
  // knows it: the snapshot's point trails its walk.
  update(goals: readonly FrayGoal[], nowMs: number, drawnAt?: (id: number) => Vec3 | null): void {
    // The hunter's prey has its arrow and its dot, and nothing at its feet.
    const shown = goals.filter((g) => g.kind !== 'prey').slice(0, MAX_GOALS);
    const pulse = 0.5 + 0.5 * Math.sin((nowMs / 1000) * 2.2 * Math.PI);
    for (const [i, g] of shown.entries()) {
      const m = this.take(i);
      const giant = g.unitId !== null;
      const at = (giant ? drawnAt?.(g.unitId as number) : null) ?? g.at;
      const r = Math.max(0.5, g.radius);
      paint(m.ground, FRAY_HEX[g.tone], giant ? 0.3 : 0.16 + (g.contested ? 0.14 * pulse : 0));
      paint(m.ring, FRAY_HEX[g.tone], 0.85);
      m.ground.matrix.copy(this.standing(at, 0.08, r));
      m.ring.matrix.copy(this.standing(at, 0.1, r));
      m.ground.visible = m.ring.visible = true;

      const share = giant ? (g.coming ?? 1) : (g.taking?.share ?? 0);
      m.arc.visible = share > 0;
      if (m.arc.visible) {
        m.arc.geometry.setDrawRange(0, arcCount(share));
        paint(m.arc, FRAY_HEX[g.taking?.tone ?? g.tone], giant ? 0.45 + 0.4 * pulse : 1);
        m.arc.matrix.copy(this.standing(at, 0.14, giant ? r * 1.3 : r));
      }

      const stones = !giant && this.stones !== null;
      m.column.visible = !giant;
      if (!giant) {
        paint(m.column, FRAY_HEX[g.tone], 0.4);
        m.column.matrix
          .copy(this.standing(at, stones ? STONES_COLUMN_LIFT_M : 0, 1))
          .multiply(new THREE.Matrix4().makeScale(1, COLUMN_M, 1));
      }
      if (stones && !m.body) {
        const copy = stonesCopy(this.stones as THREE.Object3D);
        m.body = copy.body;
        m.crowns = copy.crowns;
        this.group.add(m.body);
      }
      if (m.body) {
        m.body.visible = stones;
        m.body.matrix.copy(this.standing(at, 0, STONES_SCALE));
        for (const c of m.crowns) c.color.setHex(FRAY_HEX[g.tone]);
      }
    }
    for (const m of this.pool.slice(shown.length)) {
      for (const mesh of [m.ground, m.ring, m.arc, m.column]) mesh.visible = false;
      if (m.body) m.body.visible = false;
    }
  }

  dispose(): void {
    for (const m of this.pool) {
      // The stones share the loaded model's geometry and materials, kept
      // for the next match: only taken off, their own crowns freed.
      if (m.body) this.group.remove(m.body);
      for (const c of m.crowns) c.dispose();
      for (const mesh of [m.ground, m.ring, m.arc, m.column]) {
        this.group.remove(mesh);
        (mesh.material as THREE.Material).dispose();
      }
      m.arc.geometry.dispose();
    }
    this.pool.length = 0;
    this.ringGeo.dispose();
    this.groundGeo.dispose();
    this.columnGeo.dispose();
  }
}

// Laid on the ground, its up the ground's.
function flat<T extends THREE.BufferGeometry>(geo: T): T {
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function paint(mesh: THREE.Mesh, hex: number, opacity: number): void {
  const m = mesh.material as THREE.MeshBasicMaterial;
  m.color.setHex(hex);
  m.opacity = opacity;
}
