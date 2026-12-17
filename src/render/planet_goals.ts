// A bout's goals on the Wanderseed (ADR 0035, the closed set of goal
// primitives: a circle, a carrier, a target), drawn by the engine for every
// kind from the shape alone, so a kind brings no drawing of its own (save a
// carried thing's body, named in sunpith.ts CARRIED_MODELS): on the
// planet and on the globe (the same marks, in sphere coordinates, turned
// with it), and on the minimap (planet_minimap.ts paints goalDots). A
// circle is a ring of its radius on the ground with a tall column at its
// heart; a carrier a ring at the holder's feet and a short column over it;
// a target a ring with a column, ringed twice. The color says who holds
// it: the viewer gold, another seat red, nobody the light's pale blue. The
// primitives come from the snapshot's tf block (net/thornfray_client.ts
// boutLineOf), their holder a unit id.

import * as THREE from 'three';
import type { WireGoal } from '../net/goal_wire';
import type { Vec3 } from '../sim/geo';
import {
  CARRIED_SCALE,
  carriedModelFor,
  carriedPose,
  loadCarried,
  STANDING_COLUMN_LIFT_M,
  STANDING_CROWN,
  STANDING_SCALE,
  standingModelFor,
} from './sunpith';

export const MAX_GOALS = 8;
export const GOAL_SELF = 0xffd35a;
export const GOAL_OTHER = 0xff5a4a;
export const GOAL_NONE = 0xbfe0ff;
// A goal nobody holds, in the matter of its kind where the kind has one:
// Sapchase's Sapwell glows the amber of the sap it wells up.
export const GOAL_SAP = 0xffa43a;
const FREE_COLORS: Readonly<Record<string, number>> = { sapchase: GOAL_SAP };

function freeColor(kindId: string | null): number {
  return kindId !== null && Object.hasOwn(FREE_COLORS, kindId)
    ? (FREE_COLORS[kindId] ?? GOAL_NONE)
    : GOAL_NONE;
}

export interface GoalLook {
  color: number;
  // The column over it, meters; and a second ring for a target.
  column: number;
  double: boolean;
}

// How a goal is drawn, from its shape, its holder and the bout's kind.
export function goalLook(
  goal: Pick<WireGoal, 'shape' | 'holder'>,
  selfId: number | null,
  kindId: string | null = null,
): GoalLook {
  const color =
    goal.holder === null ? freeColor(kindId) : goal.holder === selfId ? GOAL_SELF : GOAL_OTHER;
  if (goal.shape === 'carrier') return { color, column: 4, double: false };
  return { color, column: 14, double: goal.shape === 'target' };
}

// The minimap's dot for a goal: its point, its radius in meters and its
// color as CSS.
export interface GoalDot {
  at: Vec3;
  radius: number;
  color: string;
  ring: boolean;
}

export function goalDots(
  goals: readonly WireGoal[],
  selfId: number | null,
  kindId: string | null = null,
): GoalDot[] {
  return goals.slice(0, MAX_GOALS).map((g) => {
    const look = goalLook(g, selfId, kindId);
    return {
      at: g.at,
      radius: g.radius,
      color: `#${look.color.toString(16).padStart(6, '0')}`,
      ring: g.shape !== 'carrier',
    };
  });
}

interface Mark {
  ring: THREE.Mesh;
  outer: THREE.Mesh;
  column: THREE.Mesh;
  // The carried thing's own body (sunpith.ts), for a kind that has one,
  // or the body standing at a circle's heart (a cairn).
  body: THREE.Object3D | null;
  // A standing body's crown materials, its own clones, in the holder color.
  crowns: THREE.MeshBasicMaterial[];
}

export class PlanetGoals {
  readonly group = new THREE.Group();
  private readonly ringGeo: THREE.RingGeometry;
  private readonly columnGeo: THREE.CylinderGeometry;
  private readonly pool: Mark[] = [];
  // The body a carrier goal of this bout's kind is drawn as, once loaded.
  private carriedUrl: string | null = null;
  private carried: THREE.Object3D | null = null;
  // The body a circle goal of this bout's kind stands as, once loaded.
  private standingUrl: string | null = null;
  private standingBody: THREE.Object3D | null = null;
  // The bout's kind, for the color of a goal nobody holds.
  private kindId: string | null = null;
  private readonly spin = new THREE.Matrix4();

  constructor(
    // A mark standing on the ground at p, its up the normal there, lifted
    // and scaled (PlanetMarks.standing).
    private readonly standing: (p: Vec3, lift: number, scale: number) => THREE.Matrix4,
  ) {
    this.group.name = 'planet-goals';
    this.ringGeo = new THREE.RingGeometry(0.9, 1, 48);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.columnGeo = new THREE.CylinderGeometry(0.35, 0.6, 1, 12, 1, true);
    this.columnGeo.translate(0, 0.5, 0);
    // The first mark stands ready, hidden: its programs link with the
    // planet's before its first frame.
    this.take(0);
  }

  private take(i: number): Mark {
    const have = this.pool[i];
    if (have) return have;
    const mat = (): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
    const m: Mark = {
      ring: new THREE.Mesh(this.ringGeo, mat()),
      outer: new THREE.Mesh(this.ringGeo, mat()),
      column: new THREE.Mesh(this.columnGeo, mat()),
      body: null,
      crowns: [],
    };
    for (const mesh of [m.ring, m.outer, m.column]) {
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
    }
    this.pool.push(m);
    return m;
  }

  // The bout's kind, by id (null outside a bout): a carrier goal of a kind
  // with a body of its own (sunpith.ts CARRIED_MODELS) is drawn as it, and
  // a circle goal of a kind with a standing body (STANDING_MODELS) shows it
  // at its heart.
  setKind(kindId: string | null): void {
    this.kindId = kindId;
    const url = carriedModelFor(kindId);
    const standingUrl = standingModelFor(kindId);
    if (url === this.carriedUrl && standingUrl === this.standingUrl) return;
    this.carriedUrl = url;
    this.carried = null;
    this.standingUrl = standingUrl;
    this.standingBody = null;
    for (const m of this.pool) this.dropBody(m);
    if (url) {
      void loadCarried(url).then((scene) => {
        if (this.carriedUrl === url) this.carried = scene;
      });
    }
    if (standingUrl) {
      void loadCarried(standingUrl).then((scene) => {
        if (this.standingUrl === standingUrl) this.standingBody = scene;
      });
    }
  }

  // The bout's kind as setKind last told it.
  kind(): string | null {
    return this.kindId;
  }

  private dropBody(m: Mark): void {
    if (!m.body) return;
    this.group.remove(m.body);
    m.body = null;
    for (const c of m.crowns) c.dispose();
    m.crowns = [];
  }

  // A standing body's own clone, its crown materials cloned so each goal
  // takes its own holder's color.
  private standingClone(m: Mark): THREE.Object3D {
    const body = this.standingBody!.clone();
    body.matrixAutoUpdate = false;
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const swap = (mat: THREE.Material): THREE.Material => {
        if (mat.name !== STANDING_CROWN) return mat;
        const own = (mat as THREE.MeshBasicMaterial).clone();
        m.crowns.push(own);
        return own;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    this.group.add(body);
    return body;
  }

  // One frame: the bout's goals, the viewer's unit for the holder's color.
  // A carried goal stands where its holder is drawn, when `holderAt` knows it
  // (the snapshot's point trails the walk between two snapshots); a circle
  // stands where it is, whoever holds it.
  update(
    goals: readonly WireGoal[],
    selfId: number | null,
    nowMs: number,
    holderAt?: (id: number) => Vec3 | null,
  ): void {
    const shown = goals.slice(0, MAX_GOALS);
    const pulse = 0.55 + 0.2 * Math.sin((nowMs / 1000) * 2.2 * Math.PI);
    for (const [i, raw] of shown.entries()) {
      const m = this.take(i);
      const drawn =
        raw.shape === 'carrier' && raw.holder !== null ? (holderAt?.(raw.holder) ?? null) : null;
      const g = drawn ? { ...raw, at: drawn } : raw;
      const look = goalLook(g, selfId, this.kindId);
      for (const mesh of [m.ring, m.outer, m.column]) {
        (mesh.material as THREE.MeshBasicMaterial).color.setHex(look.color);
      }
      const r = Math.max(0.5, g.radius);
      m.ring.matrix.copy(this.standing(g.at, 0.1, r));
      (m.ring.material as THREE.MeshBasicMaterial).opacity = pulse;
      m.ring.visible = true;
      m.outer.visible = look.double;
      if (look.double) {
        m.outer.matrix.copy(this.standing(g.at, 0.12, r * 1.35));
        (m.outer.material as THREE.MeshBasicMaterial).opacity = pulse * 0.6;
      }
      const standing = g.shape === 'circle' && this.standingBody !== null;
      const column = this.standing(g.at, standing ? STANDING_COLUMN_LIFT_M : 0, 1);
      column.multiply(new THREE.Matrix4().makeScale(1, look.column, 1));
      m.column.matrix.copy(column);
      (m.column.material as THREE.MeshBasicMaterial).opacity = 0.35;
      // A carrier with a body of its own shows it in place of the column:
      // over its carrier's head, or lying loose and bobbing. A circle with a
      // standing body shows it at its heart under the column, its crown in
      // the holder's color.
      const bodied = g.shape === 'carrier' && this.carried !== null;
      m.column.visible = !bodied;
      if (bodied) {
        if (!m.body) {
          m.body = this.carried!.clone();
          m.body.matrixAutoUpdate = false;
          this.group.add(m.body);
        }
        const pose = carriedPose(g.holder !== null, nowMs);
        m.body.matrix
          .copy(this.standing(g.at, pose.lift, CARRIED_SCALE))
          .multiply(this.spin.makeRotationY(pose.spin));
        m.body.visible = true;
      } else if (standing) {
        if (!m.body) m.body = this.standingClone(m);
        m.body.matrix.copy(this.standing(g.at, 0, STANDING_SCALE));
        for (const c of m.crowns) c.color.setHex(look.color);
        m.body.visible = true;
      } else if (m.body) {
        m.body.visible = false;
      }
    }
    for (let i = shown.length; i < this.pool.length; i++) {
      const m = this.pool[i]!;
      m.ring.visible = false;
      m.outer.visible = false;
      m.column.visible = false;
      if (m.body) m.body.visible = false;
    }
  }

  dispose(): void {
    for (const m of this.pool) {
      // A body shares the loaded model's geometry and materials (kept for
      // the next bout): only taken off, its own crown clones freed.
      this.dropBody(m);
      this.group.remove(m.ring, m.outer, m.column);
      for (const mesh of [m.ring, m.outer, m.column]) {
        (mesh.material as THREE.Material).dispose();
      }
    }
    this.pool.length = 0;
    this.ringGeo.dispose();
    this.columnGeo.dispose();
  }
}
