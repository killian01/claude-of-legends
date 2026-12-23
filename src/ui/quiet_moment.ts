// When a line that can wait may stand on the screen: not while an enemy
// champion is on it or about to be, whose name and health it would cover
// (ui/hud.ts quiet).

export const QUIET_CLEAR_M = 20;

interface Body {
  kind: string;
  team: number;
  dead: boolean;
  pos: { x: number; z: number; y?: number };
}

export function foeNear(self: Body, units: Iterable<Body>): boolean {
  for (const u of units) {
    if (u.kind !== 'champion' || u.team === self.team || u.dead) continue;
    const dy = (u.pos.y ?? 0) - (self.pos.y ?? 0);
    if (Math.hypot(u.pos.x - self.pos.x, dy, u.pos.z - self.pos.z) < QUIET_CLEAR_M) return true;
  }
  return false;
}
