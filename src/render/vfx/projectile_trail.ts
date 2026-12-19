import type { Vector3 } from 'three';
import type { SchoolColors } from './catalog';
import type { ParticleCloud } from './particles';
import { SPRITE } from './sprites';

export function projectileTrail(
  particles: Pick<ParticleCloud, 'spawn' | 'roomForTrails'>,
  from: Vector3,
  endX: number,
  endY: number,
  endZ: number,
  carried: number,
  colors: SchoolColors,
  spell: boolean,
  sparse = false,
): number {
  const dx = endX - from.x;
  const dy = endY - from.y;
  const dz = endZ - from.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance === 0) return carried;
  if (distance > 8) return 0;
  const spacing = (spell ? 0.34 : 0.52) * (sparse ? 2 : 1);
  // A change of quality can leave a remainder longer than the new step.
  // Never emit those missed drops behind the start of this segment.
  if (carried >= spacing) carried %= spacing;
  const length = carried + distance;
  const count = Math.floor(length / spacing);
  for (let step = count; step > Math.max(0, count - 8) && particles.roomForTrails; step--) {
    const fraction = (step * spacing - carried) / distance;
    particles.spawn({
      x: from.x + dx * fraction,
      y: from.y + dy * fraction,
      z: from.z + dz * fraction,
      absoluteY: true,
      life: spell ? 0.23 : 0.16,
      size0: spell ? 1.28 : 0.82,
      size1: spell ? 0.32 : 0.18,
      color0: spell ? colors.glow : colors.main,
      color1: colors.main,
      alpha0: spell ? 0.91 : 0.68,
      sprite: SPRITE.glow,
    });
  }
  return length - count * spacing;
}
