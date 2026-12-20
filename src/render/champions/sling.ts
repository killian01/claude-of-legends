import { Euler, Quaternion, Vector3 } from 'three';
import type { PropAnchor } from './assets';

// Both mounts are in visual-root units. Sweep the stock around the shoulder
// in that frame, even when the scene above the champion is reflected.
export class Sling {
  private drawn = 0;
  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private readonly offset = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();

  constructor(
    private readonly anchor: PropAnchor,
    private readonly arc: readonly [number, number, number],
  ) {}

  seat() {
    this.drawn = 1;
  }

  update(ms: number, untilRelease: number) {
    const { armed, hand, stowed, holder, prop } = this.anchor;
    if (!stowed || !holder.parent) return;
    const t = Math.max(
      0,
      Math.min(1, this.drawn + (armed ? ms / Math.min(210, untilRelease) : -ms / 240)),
    );
    this.drawn = t;
    if (t === 0 || t === 1) return;
    const root = holder.parent;
    const mount = (m: typeof hand, p: Vector3, q: Quaternion) => {
      root.worldToLocal(m.bone.getWorldPosition(p));
      if (m.pos) p.add(this.offset.set(...m.pos));
      if (m.rot) q.setFromEuler(this.euler.set(...m.rot));
      else q.identity();
    };
    mount(stowed, this.start, holder.quaternion);
    mount(hand, this.end, this.rotation);
    holder.quaternion
      .slerp(this.rotation, t)
      .multiply(this.rotation.copy(prop.quaternion).invert());
    holder.position
      .lerpVectors(this.start, this.end, t)
      .addScaledVector(this.offset.set(...this.arc), Math.sin(Math.PI * t))
      .sub(this.offset.copy(prop.position).applyQuaternion(holder.quaternion));
  }
}
