import type { PropAnchor } from './assets';
import { RAMPART_SCALE } from './manifest';

export function adjustGrip(a: PropAnchor, grip: NonNullable<PropAnchor['grip']>): void {
  const { holder, prop } = a;
  const height = holder.position.y;
  if (grip === 'shield') {
    prop.position.y = Math.max(0, 1.61 * RAMPART_SCALE - height);
  }
}
