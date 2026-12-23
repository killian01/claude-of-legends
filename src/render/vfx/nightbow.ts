import * as THREE from 'three';
import { championVisualDef } from '../champions/manifest';
import type { Paint } from '../dye';
import { dyeEffect } from '../dye_object';
import { type Figure, figure } from '../figures/duel';
import type { VfxSystem } from './system';
import { disposeEffect } from './timed';

// The wake and signs were authored around the old 2.25 unit figure.
export const BOW_SCALE = (championVisualDef('ashvyn')?.height ?? 4) / 2.25;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// A snapshot in the archer's local space. Only sample at the cast, never
// per frame. The mixer keeps running behind it and owns the real skeleton.
function apparition(model: THREE.Object3D, split: boolean) {
  const ghost = new THREE.Group();
  ghost.name = split ? 'scatteredBones' : 'twinArcher';
  model.updateWorldMatrix(true, false);
  model.updateMatrixWorld(true);
  const inverse = model.matrixWorld.clone().invert();
  const local = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const center = new THREE.Vector3();
  model.traverseVisible((node) => {
    const source = node as THREE.Mesh;
    if (!source.isMesh || node.userData.ghost || node.name === 'teamRing') return;
    const name = node.name;
    const face = /Head|Jaw|Hood|Eyes/.test(name);
    const bow = name.startsWith('ashvyn_bow');
    const material = source.material as THREE.MeshLambertMaterial;
    const geo = new THREE.BufferGeometry();
    const count = source.geometry.getAttribute('position').count;
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    local.multiplyMatrices(inverse, node.matrixWorld);
    for (let i = 0; i < count; i++) {
      source.getVertexPosition(i, point).applyMatrix4(local);
      position.setXYZ(i, point.x, point.y, point.z);
    }
    geo.setAttribute('position', position);
    // Keep ownership independent of pooled champion geometry.
    const index = source.geometry.index;
    if (index) geo.setIndex(index.clone());
    const uv = source.geometry.getAttribute('uv');
    if (uv && material.map) geo.setAttribute('uv', uv.clone());
    geo.computeBoundingBox();
    geo.boundingBox!.getCenter(center);
    geo.translate(-center.x, -center.y, -center.z);
    const piece = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: name.endsWith('Eyes') ? 0xfceaff : face || bow ? 0xd7bdff : 0x9970ff,
        map: material.map ?? null,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: split ? 0.94 : 0.42,
      }),
    );
    // Let the violet form read through the dark hood and cape.
    if (!split) {
      piece.material.color.setHex(face ? 0x8450fb : 0x975cff).multiplyScalar(face ? 1.65 : 3.2);
      piece.material.blending = THREE.AdditiveBlending;
    } else piece.material.color.multiplyScalar(1.65);
    piece.name = name;
    piece.position.copy(center);
    piece.renderOrder = 4;
    ghost.add(piece);
  });
  return ghost;
}

function discard(object?: THREE.Object3D) {
  if (!object) return;
  object.removeFromParent();
  disposeEffect(object);
}

class ScatteredBones {
  readonly body: THREE.Group;
  private peak = 0;
  private readonly threads = figure('soulSmoke');
  private readonly parts: {
    node: THREE.Object3D;
    rest: THREE.Vector3;
    delay: number;
    offset: THREE.Vector3;
  }[];
  constructor(model: THREE.Object3D) {
    this.body = apparition(model, true);
    this.parts = this.body.children.map((node, i) => {
      const head = /Head|Jaw|Hood|Eyes/.test(node.name);
      const bow = node.name.startsWith('ashvyn_bow');
      const sign = node.position.x < 0 ? -1 : 1;
      const offset = head
        ? new THREE.Vector3(0, 0.22, 0.55)
        : bow
          ? new THREE.Vector3(0.82, 0.14, -0.75)
          : new THREE.Vector3(
              sign * (0.43 + 0.38 * Math.cos(i * 3.1)),
              0.46 + 0.41 * Math.sin(i * 1.5),
              -0.65 - 0.84 * Math.sin(i * 2.7) ** 2,
            );
      return {
        node,
        rest: node.position.clone(),
        offset,
        delay: head ? 0 : bow ? 0.12 : (0.23 * (i % 4)) / 3,
      };
    });
    this.threads.material.blending = THREE.AdditiveBlending;
    this.threads.position.set(0, 1.3, 0.44).multiplyScalar(BOW_SCALE);
    this.body.add(this.threads);
    model.add(this.body);
  }

  update(distance: number, closing: number) {
    // A wall can end a short step before it fully opens.
    this.peak = Math.max(this.peak, clamp(distance / 1.49));
    const amount = this.peak * (1 - closing * closing * (3 - 2 * closing));
    // Only the echo scatters. Leave the live skeleton and bow in front.
    this.body.position.z = -1.32 * BOW_SCALE * amount;
    this.threads.scale.set(2.4, 0.81, 0.75).multiplyScalar(amount * BOW_SCALE);
    this.threads.rotation.set(amount * 3.1, -Math.PI / 2, 0.38, 'YZX');
    this.threads.material.opacity = 0.82 * amount;
    for (const { node, rest, offset, delay } of this.parts) {
      const t = clamp((amount - delay) / (1 - delay));
      (node as Figure).material.opacity = 0.28 * amount;
      node.position.copy(rest).addScaledVector(offset, t * BOW_SCALE);
      node.rotation.z = t * offset.x * 0.68;
      node.rotation.x = t * offset.z * 0.22;
    }
  }

  clear() {
    discard(this.body);
  }
}

// A second shaft on the same homing bolt. Its lateral gap closes over
// the last stretch, with no second collision, target or damage event.
function twinArrow(shot: THREE.Object3D) {
  const echo = figure('quick', 0xd1afff);
  echo.name = 'twinArrow';
  echo.scale.setScalar(0.91);
  const flare = figure('meteor');
  flare.position.x = 0.52;
  flare.scale.set(4.5, 0.49, 0.49);
  flare.material.blending = THREE.AdditiveBlending;
  flare.material.opacity = 0.68;
  echo.add(flare);
  shot.add(echo);
}

export function arrowFlight(shot: THREE.Object3D, remaining: number, reduced: boolean) {
  const twin = shot.getObjectByName('twinArrow');
  if (!twin) return;
  const span = clamp((remaining - 0.74) / 3.3);
  twin.position.set(-0.49 * span, 0.13 + 0.34 * span, 0.13 + 1.17 * span);
  twin.rotation.y = 0.23 * span;
  twin.children[0]!.visible = !reduced;
}

export class Nightbow {
  private split?: ScatteredBones;
  private sign?: Figure;
  private shade?: THREE.Group;
  private releasedAt = -Infinity;
  private reformedAt = -Infinity;
  private kick = 0;
  private kicking?: THREE.Object3D;
  private ready = false;
  private echoed = false;
  private pendingShade = false;
  private reduced = false;

  constructor(
    private readonly holder: THREE.Object3D,
    private readonly paint: Paint | null = null,
  ) {}

  private dyed<T extends THREE.Object3D>(made: T): T {
    if (this.paint) dyeEffect(made, this.paint);
    return made;
  }

  sync(ready: boolean, landed: boolean, fx: VfxSystem, x: number, z: number) {
    this.reduced = fx.reducedEffects;
    // At point-blank range a bolt can be born and hit between snapshots.
    // A consumed charge still confirms the hit, even without a visible bolt.
    if (this.ready && !ready && !this.echoed && !this.reduced) {
      this.releasedAt = performance.now();
      this.pendingShade = true;
    }
    if (!ready) this.echoed = false;
    this.ready = ready;
    if (landed) {
      this.reformedAt = performance.now();
      if (!this.reduced) {
        fx.glowFlash(x, 1.12, z, 2.1, 0x985aff, 0.18);
        fx.sparkBurst(x, 1.02, z, 0xc797ff, 9, 4.2, { life: 0.26, size: 0.27, gravity: 12 });
      }
    }
    if (this.ready && !this.sign) {
      this.sign = figure('twinSign');
      this.sign.scale.setScalar(BOW_SCALE);
      this.sign.rotation.y = Math.PI / 2;
      this.holder.add(this.dyed(this.sign));
    } else if (!this.ready && this.sign) {
      discard(this.sign);
      this.sign = undefined;
    }
  }

  // This is a real bolt leaving the bow. A cancelled windup never gets here.
  fire(fx: VfxSystem, shot: THREE.Object3D, model?: THREE.Object3D) {
    this.releasedAt = performance.now();
    if (this.ready) {
      this.echoed = true;
      twinArrow(shot);
      const echo = shot.getObjectByName('twinArrow');
      if (echo) this.dyed(echo);
      arrowFlight(shot, 4, this.reduced);
    }
    if (this.reduced || fx.reducedEffects) return;
    // The draw pass has yet to put this arrow on the live bow.
    shot.userData.bowFlash = this.ready ? 1.56 : 1.04;
    if (this.ready) this.pendingShade = true;
    this.showShade(model);
  }

  private showShade(model?: THREE.Object3D) {
    if (!this.pendingShade || !model || this.split) return;
    this.pendingShade = false;
    discard(this.shade);
    this.shade = this.dyed(apparition(model, false));
    this.holder.add(this.shade);
  }

  tick(now: number, dash: boolean, distance: number, model?: THREE.Object3D) {
    const age = now - this.releasedAt;
    const closing = clamp((now - this.reformedAt) / 110);
    if (this.sign) {
      this.sign.visible = !dash;
      this.sign.position
        .set(0, 1.61 + (this.reduced ? 0 : 0.058 * Math.sin(now * 0.008)), -0.77)
        .multiplyScalar(BOW_SCALE);
      this.sign.material.opacity = this.reduced ? 0.62 : 0.91;
    }
    if (dash && !this.reduced && distance > 0 && model && !this.split) {
      this.split = new ScatteredBones(model);
      this.dyed(this.split.body);
    }
    if (this.split) {
      if (this.reduced || (!dash && closing === 1)) {
        this.split.clear();
        this.split = undefined;
      } else this.split.update(distance, dash ? 0 : closing);
    }
    if (dash || this.reduced || age >= 316) this.pendingShade = false;
    else this.showShade(model);
    if (this.shade) {
      const t = clamp(age / 316);
      const draw = 1 - (1 - clamp(age / 95)) ** 3;
      this.shade.position
        .set(-1.32 * draw, 0.13 + t * 0.33, -0.21 * draw)
        .multiplyScalar(BOW_SCALE);
      for (const child of this.shade.children)
        (child as Figure).material.opacity = 0.34 * (1 - t * t);
      if (t >= 1 || dash || this.reduced) {
        discard(this.shade);
        this.shade = undefined;
      }
    }
    this.restoreKick();
    if (model && !this.reduced && age >= 0 && age < 162 && !dash) {
      this.kick = 0.135 * Math.sin(Math.PI * (age / 162) ** 0.61);
      model.position.z -= this.kick;
      this.kicking = model;
    }
  }

  private restoreKick() {
    if (this.kicking) this.kicking.position.z += this.kick;
    this.kicking = undefined;
  }

  clear() {
    this.restoreKick();
    this.split?.clear();
    discard(this.shade);
    discard(this.sign);
    this.split = undefined;
    this.sign = undefined;
    this.shade = undefined;
    this.ready = false;
    this.echoed = this.pendingShade = false;
    this.releasedAt = this.reformedAt = -Infinity;
  }
}
