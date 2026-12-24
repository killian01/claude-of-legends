// The tower's reach drawn on the ground (src/render/tower_reach.ts decides
// which towers and how strongly): a ring where the fire starts and a soft
// band just inside it, draped over the terrain so a slope never swallows
// it, in the tower's own amber, brightening toward its ivory core on each
// shot at the viewer's champion. While the tower aims at that champion both
// turn red and beat, and a thin line runs from its crown to the champion's
// chest. One pair of meshes per tower, built the
// first time it shows and kept hidden after. Presentation only.

import * as THREE from 'three';
import type { GroundHeight } from '../terrain';
import { aimPulse, type ReachSelf, type ReachTower, reachRings } from '../tower_reach';
import { CORE, GOLD } from '../tower_shot';
import { basicMat } from './shapes';

const SEGMENTS = 128;
const LIFT = 0.13;
const RING_WIDTH = 0.26;
const BAND_WIDTH = 1.6;
const RING_OPACITY = 0.6;
const BAND_OPACITY = 0.12;
const FLASH_RING_OPACITY = 0.35;
const FLASH_BAND_OPACITY = 0.2;
const AIM_RED = 0xff2a1a;
const AIM_BAND_OPACITY = 0.5;
const LINE_RADIUS = 0.07;
const LINE_OPACITY = 0.8;
const CHEST = 1.7;
const UP = new THREE.Vector3(0, 1, 0);

interface Drawn {
  radius: number;
  group: THREE.Group;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  band: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

// A flat annulus around (cx, cz) whose every vertex sits on the ground.
function drapedBand(
  cx: number,
  cz: number,
  rIn: number,
  rOut: number,
  heightAt: GroundHeight,
): THREE.BufferGeometry {
  const pos = new Float32Array((SEGMENTS + 1) * 2 * 3);
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let j = 0; j < 2; j++) {
      const r = j === 0 ? rIn : rOut;
      const x = cx + c * r;
      const z = cz + s * r;
      const k = (i * 2 + j) * 3;
      pos[k] = x;
      pos[k + 1] = heightAt(x, z) + LIFT;
      pos[k + 2] = z;
    }
    if (i < SEGMENTS) {
      const b = i * 2;
      index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

export class TowerReachFx {
  private readonly drawn = new Map<number, Drawn>();
  private readonly shotAt = new Map<number, number>();
  private readonly gold = new THREE.Color(GOLD);
  private readonly core = new THREE.Color(CORE);
  private readonly red = new THREE.Color(AIM_RED);
  private readonly aimedAt = new Map<number, number>();
  private readonly crownY = new Map<number, number>();
  private line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly heightAt: GroundHeight,
  ) {}

  // A tower just fired at the viewer's own champion.
  noteShot(towerId: number, nowMs: number): void {
    this.shotAt.set(towerId, nowMs);
  }

  // A tower takes aim at the viewer's own champion, from its crown.
  noteAim(towerId: number, crownY: number, nowMs: number): void {
    this.aimedAt.set(towerId, nowMs);
    this.crownY.set(towerId, crownY);
  }

  // The warning is up: the tower aims and the champion stands in its reach.
  aiming(towerId: number): boolean {
    return this.line?.visible === true && this.aimedAt.has(towerId);
  }

  update(
    self: ReachSelf | null,
    at: { x: number; z: number } | null,
    units: Iterable<ReachTower>,
    nowMs: number,
  ): void {
    const rings = reachRings(self, at, units, this.shotAt, nowMs, this.aimedAt);
    if (this.line) this.line.visible = false;
    const shown = new Set<number>();
    for (const r of rings) {
      shown.add(r.towerId);
      const d = this.drawnFor(r.towerId, r.x, r.z, r.radius);
      d.group.visible = true;
      d.ring.material.opacity = r.strength * RING_OPACITY + r.flash * FLASH_RING_OPACITY;
      d.band.material.opacity = r.strength * BAND_OPACITY + r.flash * FLASH_BAND_OPACITY;
      d.ring.material.color.copy(this.gold).lerp(this.core, r.flash);
      d.band.material.color.copy(this.gold);
      if (r.aim > 0 && at) {
        const beat = aimPulse(r.aim);
        d.ring.material.opacity = 1;
        d.band.material.opacity = AIM_BAND_OPACITY * beat;
        d.ring.material.color.copy(this.red);
        d.band.material.color.copy(this.red);
        this.drawLine(r.x, this.crownY.get(r.towerId) ?? 0, r.z, at, beat);
      }
    }
    for (const [id, d] of this.drawn) if (!shown.has(id)) d.group.visible = false;
  }

  private drawLine(
    x: number,
    y: number,
    z: number,
    at: { x: number; z: number },
    beat: number,
  ): void {
    if (!this.line) {
      this.line = new THREE.Mesh(
        new THREE.CylinderGeometry(LINE_RADIUS, LINE_RADIUS, 1, 6, 1, true),
        basicMat(AIM_RED, LINE_OPACITY),
      );
      this.scene.add(this.line);
    }
    this.from.set(x, y, z);
    this.to.set(at.x, this.heightAt(at.x, at.z) + CHEST, at.z);
    const line = this.line;
    line.visible = true;
    line.position.copy(this.from).lerp(this.to, 0.5);
    this.to.sub(this.from);
    line.scale.set(1, Math.max(0.01, this.to.length()), 1);
    line.quaternion.setFromUnitVectors(UP, this.to.normalize());
    line.material.opacity = LINE_OPACITY * beat;
  }

  private drawnFor(towerId: number, x: number, z: number, radius: number): Drawn {
    const had = this.drawn.get(towerId);
    if (had && Math.abs(had.radius - radius) < 0.01) return had;
    if (had) this.drop(towerId, had);
    const ring = new THREE.Mesh(
      drapedBand(x, z, radius - RING_WIDTH, radius, this.heightAt),
      basicMat(GOLD, RING_OPACITY),
    );
    const band = new THREE.Mesh(
      drapedBand(x, z, radius - RING_WIDTH - BAND_WIDTH, radius - RING_WIDTH, this.heightAt),
      basicMat(GOLD, BAND_OPACITY),
    );
    ring.renderOrder = 1;
    const group = new THREE.Group();
    group.add(band, ring);
    this.scene.add(group);
    const d: Drawn = { radius, group, ring, band };
    this.drawn.set(towerId, d);
    return d;
  }

  private drop(towerId: number, d: Drawn): void {
    this.scene.remove(d.group);
    for (const m of [d.ring, d.band]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.drawn.delete(towerId);
  }

  dispose(): void {
    for (const [id, d] of [...this.drawn]) this.drop(id, d);
    this.shotAt.clear();
    this.aimedAt.clear();
    this.crownY.clear();
    if (this.line) {
      this.scene.remove(this.line);
      this.line.geometry.dispose();
      this.line.material.dispose();
      this.line = null;
    }
  }
}
