// The Siltwights in the match: what the renderer says of each wight becomes
// an instance of the one field (siltwights.ts), and the beats of its life
// throw earth. The renderer keeps the wight's place, facing and visibility as
// it does any unit's; nothing here reads the world.

import type * as THREE from 'three';
import { loadedSiltwight, SiltwightField, type WightModel, type WightShown } from './siltwights';
import type { ChartRemap } from './vfx/chart_shift';
import { SOIL, throwEarth } from './vfx/sabran_fx';
import type { VfxSystem } from './vfx/system';
import type { WarmArt } from './warm_samples';

// A wight first met this long after it rose is shown climbing out; an older
// one (walking out of the fog) only stands there.
export const FRESH_S = 0.6;

export interface WightSeen {
  hp: number;
  maxHp: number;
  mourner: boolean;
  // Match time it rose.
  bornAt: number;
}

export interface WightPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
  moving: boolean;
  speed: number;
  dtMs: number;
  // The light of its master's earned skin (dye.ts), absent for any other.
  light?: number;
}

export class WightLayer {
  private field: SiltwightField | null = null;
  // Set by the renderer: the light body is enough for this screen.
  coarse = false;
  // Set on a low quality rung: where the view looks, for the flat cut-outs.
  focus: { x: number; z: number } | null = null;

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly fx: VfxSystem,
    private readonly model: () => WightModel | null = loadedSiltwight,
  ) {}

  get standing(): number {
    return this.field?.standing ?? 0;
  }

  // The field is made once the model is in; until then nothing is drawn.
  private built(): SiltwightField | null {
    if (this.field) return this.field;
    const model = this.model();
    if (!model) return null;
    this.field = new SiltwightField(model, {
      rose: (x, z, mourner) => throwEarth(this.fx, x, z, mourner ? 1 : 0.55),
      broke: (x, z, mourner) => {
        throwEarth(this.fx, x, z, mourner ? 1.2 : 0.6);
        this.fx.debris.burst(x, z, SOIL.bone, mourner ? 7 : 3, {
          speed: 3.6,
          up: 6,
          size: 0.09,
          life: 0.7,
        });
      },
    });
    this.scene.add(this.field.root);
    return this.field;
  }

  // A wight in sight, where the match draws it this frame. `look` is 0 for
  // the viewer's own side and 1 for a foe; `bar` the colour of its health,
  // shown once it has been hurt.
  place(
    id: number,
    seen: WightSeen,
    at: WightPlace,
    look: 0 | 1,
    barColor: number,
    worldTime: number,
    now: number,
  ): void {
    const field = this.built();
    if (!field) return;
    const fill = seen.maxHp > 0 ? seen.hp / seen.maxHp : 1;
    const shown: WightShown = {
      ...at,
      mourner: seen.mourner,
      look,
      bar: fill < 0.999 ? { fill, color: barColor } : null,
    };
    field.show(id, shown, worldTime - seen.bornAt < FRESH_S, now);
  }

  hide(id: number): void {
    this.field?.drop(id);
  }

  strike(id: number, windupMs: number, now: number): void {
    this.field?.strike(id, windupMs, now);
  }

  // Gone from the world: it falls apart if it was struck down, and only
  // leaves the picture if it walked out of sight.
  remove(id: number, killed: boolean, now: number): void {
    if (killed) this.field?.die(id, now);
    else this.field?.drop(id);
  }

  rechart(map: ChartRemap): void {
    this.field?.rechart(map);
  }

  draw(now: number): void {
    if (!this.field) return;
    this.field.coarse = this.coarse;
    this.field.focus = this.focus;
    this.field.draw(now);
  }

  dispose(): void {
    this.field?.dispose();
    this.field = null;
  }
}

// One Mourner, compiled with the fight's warm-up (warm_samples.ts).
export function wightWarmArt(): WarmArt | null {
  const model = loadedSiltwight();
  if (!model) return null;
  const field = new SiltwightField(model);
  field.sample(performance.now());
  return {
    root: field.root,
    age: (seconds) => field.draw(performance.now() + seconds * 1000),
    dispose: () => field.dispose(),
  };
}
