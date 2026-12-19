import { Vector3 } from 'three';
import type { GameMap } from '../sim/content/map';
import type { ChartRemap } from './vfx/chart_shift';

// The back row of the Orchard looks out over empty sky. Lead toward the
// Sanctum on that terrace, then give back the centre before the lanes split.
// The champion and the terrain under its feet stay at their drawn position.
export function courtFocus(
  map: Pick<GameMap, 'fountains' | 'sanctums'>,
  team: number,
  feet: Vector3,
  zoom: number,
  aspect: number,
  height: number,
): Vector3 {
  const fountain = map.fountains.find((f) => f.team === team);
  if (!fountain?.crescent) return feet;
  const distance = Math.hypot(feet.x - fountain.x, feet.z - fountain.z);
  if (distance >= 36) return feet;
  const home = map.sanctums.find((s) => s.team === team);
  if (!home) return feet;
  // The outermost seat is eleven metres from the middle. All five seats
  // get the full lead. Smooth both ends so walking out never snaps.
  const t = Math.min(1, (36 - distance) / 25);
  const lead = t * t * (3 - 2 * t) * zoom;
  // The tilted view has more horizontal room than vertical room. Bound
  // the offset in both directions, including at the closest pinch zoom.
  const x = Math.min(8.5, 5 * aspect) * Math.sign(home.x - fountain.x);
  // On a short window the casting bar can be just below the feet.
  const room = Math.max(0, Math.min(1, (height - 400) / 200));
  const z = 3.65 * room * Math.sign(home.z - fountain.z);
  return new Vector3(feet.x + x * lead, feet.y, feet.z + z * lead);
}

// Only ease a handover. During normal play the lens follows the drawn
// unit exactly, including its local movement prediction.
export class FollowCamera {
  private id: number | null | undefined;
  private returning = false;
  private readonly origin = new Vector3();
  private readonly shown = new Vector3();
  private started = 0;
  private duration = 0;

  respawn(id: number) {
    if (this.id === id) this.returning = true;
  }

  get moving() {
    return this.duration > 0;
  }

  // While the planet rolls, keep the old focus and the interpolation's
  // start point on the same spots on the ground.
  rechart(map: ChartRemap) {
    if (this.id === undefined) return;
    for (const point of [this.shown, this.origin]) {
      const q = map(point.x, point.z);
      point.x = q.x;
      point.z = q.z;
    }
  }

  focus(now: number, target: Vector3, id: number | null, immediate: boolean) {
    if (immediate || id === null || this.id === undefined) {
      this.duration = 0;
    } else if (this.id !== id || this.returning) {
      this.origin.copy(this.shown);
      this.started = now;
      const travel = this.origin.distanceTo(target);
      this.duration = travel < 0.1 ? 0 : Math.min(270, 110 + 3 * travel);
    }
    this.returning = false;
    this.id = id;
    if (this.duration > 0) {
      const t = Math.max(0, (now - this.started) / this.duration);
      if (t < 1) return this.shown.lerpVectors(this.origin, target, t * t * (3 - 2 * t));
      this.duration = 0;
    }
    return this.shown.copy(target);
  }
}
