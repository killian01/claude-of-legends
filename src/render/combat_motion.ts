// The visual offset never feeds back into the simulation or targeting.
// Time here is in milliseconds, including the remaining windup reported
// by an online snapshot.
export const RECOVERY_MS = 165;

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

// A small shift back, a quick step into contact, then a soft recovery.
// The peak is the server's strike time at any attack speed.
export function swingPose(elapsed: number, windup: number): number {
  if (elapsed <= 0 || elapsed >= windup + RECOVERY_MS) return 0;
  if (elapsed >= windup) return 1 - ease((elapsed - windup) / RECOVERY_MS);
  const phase = elapsed / windup;
  if (phase < 0.56) return -0.22 * ease(phase / 0.56);
  return -0.22 + 1.22 * ease((phase - 0.56) / 0.44);
}

// Move the same fraction towards the goal over the same wall time,
// including on a phone drawing only a few frames per second.
export function blendMotion(dtMs: number, responseMs: number): number {
  return 1 - Math.exp(-dtMs / responseMs);
}

// The procedural gait follows distance, with a ceiling for dashes,
// teleports and the first snapshot after a stall.
export function strideStep(speed: number, dtMs: number): number {
  return Math.min(speed, 6) * Math.min(dtMs, 100) * 0.0035;
}
