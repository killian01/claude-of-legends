// Timed effect objects: an authored mesh (a burst that expands through its
// morph poses, roots that erupt and sink back) dropped into the scene for
// a fixed life, ticked with its age every frame, then removed and released.
// The pooled primitives cover sparks and rings; this is the seam for
// effects that are geometry of their own. Presentation only.

import type * as THREE from 'three';
import type { Paint } from '../dye';
import { dyeEffect } from '../dye_object';
import { framed, type SpawnFrame } from './chart_shift';

interface TimedEffect {
  object: THREE.Object3D;
  bornAt: number;
  durationMs: number;
  tick?: (ageMs: number) => void;
  // The paint it was made under, which its ticks spawn under too.
  paint?: Paint | null;
}

// Releases what an effect owns: its materials, and any geometry it did not
// borrow from a template (those carry userData.sharedGeo).
export function disposeEffect(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    if (!mesh.userData.sharedGeo) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material.dispose();
  });
}

export class TimedEffects {
  private readonly live: TimedEffect[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly frame?: SpawnFrame,
  ) {}

  // Adds the object for `durationMs`; `tick` runs at once with age 0 and
  // then every update, so the first frame already shows the authored start.
  attach(
    object: THREE.Object3D,
    durationMs: number,
    tick?: (ageMs: number) => void,
    now = performance.now(),
  ): void {
    if (this.frame?.map) {
      const at = framed(this.frame, object.position.x, object.position.z);
      object.position.x = at.x;
      object.position.z = at.z;
    }
    this.scene.add(object);
    this.start({ object, bornAt: now, durationMs, tick, paint: this.frame?.paint });
  }

  // Adds the object to a moving parent (a champion's body) in the parent's
  // own space, for `durationMs`: an effect that rides its caster.
  attachTo(
    parent: THREE.Object3D,
    object: THREE.Object3D,
    durationMs: number,
    tick?: (ageMs: number) => void,
    now = performance.now(),
  ): void {
    parent.add(object);
    this.start({ object, bornAt: now, durationMs, tick, paint: this.frame?.paint });
  }

  private start(effect: TimedEffect): void {
    this.live.push(effect);
    this.run(effect, 0);
  }

  // One tick under the effect's own paint; what the tick added is painted.
  private run(effect: TimedEffect, age: number): void {
    const { paint, object } = effect;
    if (!paint || !this.frame) {
      effect.tick?.(age);
      return;
    }
    const before = this.frame.paint;
    this.frame.paint = paint;
    try {
      effect.tick?.(age);
      dyeEffect(object, paint);
    } finally {
      this.frame.paint = before;
    }
  }

  get count(): number {
    return this.live.length;
  }

  update(now: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const effect = this.live[i]!;
      const age = now - effect.bornAt;
      if (age >= effect.durationMs) {
        this.live.splice(i, 1);
        effect.object.removeFromParent();
        disposeEffect(effect.object);
        continue;
      }
      this.run(effect, age);
    }
  }

  dispose(): void {
    for (const effect of this.live) {
      effect.object.removeFromParent();
      disposeEffect(effect.object);
    }
    this.live.length = 0;
  }
}
