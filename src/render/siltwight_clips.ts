// Which frames of its animation texture a Siltwight shows: the clips of
// public/models/creatures/siltwight.glb (scripts/build_siltwights.py) read
// back, and the one rule that picks between them. Pure over its arguments;
// siltwights.ts draws what this says.

export type ClipName = 'climb' | 'idle' | 'walk' | 'strike' | 'crumble';

export interface WightAnim {
  fps: number;
  parts: readonly string[];
  // Each clip's first frame and how many it has.
  clips: Readonly<Record<ClipName, readonly [number, number]>>;
  frames: number;
  // 3 rows of 4 a part, part by part, frame by frame.
  matrices: Float32Array;
}

interface Packed {
  fps: number;
  step: number;
  parts: string[];
  clips: Record<ClipName, [number, number]>;
  frames: number;
  matrices: string;
}

// The node's extras as the file carries them: 16 bit integers in base64.
export function readAnim(json: string): WightAnim {
  const packed = JSON.parse(json) as Packed;
  const bytes = Uint8Array.from(atob(packed.matrices), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const matrices = new Float32Array(bytes.length / 2);
  for (let i = 0; i < matrices.length; i++) {
    matrices[i] = view.getInt16(i * 2, true) / packed.step;
  }
  return {
    fps: packed.fps,
    parts: packed.parts,
    clips: packed.clips,
    frames: packed.frames,
    matrices,
  };
}

// What a wight is doing, as the renderer knows it. Times in milliseconds of
// the page's clock, null for what has not happened.
export interface WightDoing {
  // When it broke out of the ground; null for one first met already up.
  roseAt: number | null;
  strikeAt: number | null;
  // How long after `strikeAt` the sim's blow lands.
  windupMs: number;
  diedAt: number | null;
  moving: boolean;
  // Meters walked, which drive the legs.
  walked: number;
  // Its own start in the loops, so a pack never breathes or steps as one.
  seed: number;
}

// Two frames of the whole table and how far from the first to the second.
export interface Pose {
  clip: ClipName;
  a: number;
  b: number;
  mix: number;
}

// The meters one walk cycle covers, and where in the strike clip the blow
// lands (scripts/build_siltwights.py strike_pose: half way).
export const WALK_CYCLE_M = 1.7;
export const STRIKE_CONTACT = 0.5;
// A clip change is eased over this long (siltwights.ts).
export const BLEND_MS = 110;

export function clipMs(anim: WightAnim, clip: ClipName): number {
  return ((anim.clips[clip][1] - 1) / anim.fps) * 1000;
}

function once(anim: WightAnim, clip: ClipName, at: number): Pose {
  const [start, count] = anim.clips[clip];
  const f = Math.max(0, Math.min(count - 1, at));
  const low = Math.floor(f);
  return { clip, a: start + low, b: start + Math.min(count - 1, low + 1), mix: f - low };
}

function loop(anim: WightAnim, clip: ClipName, turns: number): Pose {
  const [start, count] = anim.clips[clip];
  const f = (turns - Math.floor(turns)) * count;
  const low = Math.floor(f) % count;
  return { clip, a: start + low, b: start + ((low + 1) % count), mix: f - Math.floor(f) };
}

// The strike's frame at `ageMs`: drawn out or hurried so the blow lands on
// the sim's beat, then the recovery at the clip's own pace.
export function strikeFrame(anim: WightAnim, ageMs: number, windupMs: number): number {
  const contact = (anim.clips.strike[1] - 1) * STRIKE_CONTACT;
  const windup = Math.max(40, windupMs);
  if (ageMs < windup) return (ageMs / windup) * contact;
  return contact + ((ageMs - windup) / 1000) * anim.fps;
}

export function poseOf(anim: WightAnim, w: WightDoing, now: number): Pose {
  if (w.diedAt !== null) return once(anim, 'crumble', ((now - w.diedAt) / 1000) * anim.fps);
  if (w.roseAt !== null && now - w.roseAt < clipMs(anim, 'climb')) {
    return once(anim, 'climb', ((now - w.roseAt) / 1000) * anim.fps);
  }
  if (w.strikeAt !== null) {
    const f = strikeFrame(anim, now - w.strikeAt, w.windupMs);
    if (f < anim.clips.strike[1] - 1) return once(anim, 'strike', f);
  }
  if (w.moving) return loop(anim, 'walk', w.walked / WALK_CYCLE_M + w.seed);
  const seconds = (anim.clips.idle[1] / anim.fps) * (1 + (w.seed % 0.3));
  return loop(anim, 'idle', now / 1000 / seconds + w.seed);
}

// Whether the last of a crumbled wight has sunk into the ground.
export function gone(anim: WightAnim, diedAt: number, now: number): boolean {
  return now - diedAt >= clipMs(anim, 'crumble');
}

// The light left in a crumbling wight's shard: full while it falls, then it
// goes dark on the ground.
export function shardLight(anim: WightAnim, diedAt: number | null, now: number): number {
  if (diedAt === null) return 1;
  const t = (now - diedAt) / clipMs(anim, 'crumble');
  if (t < 0.3) return 1;
  return Math.max(0, 1 - (t - 0.3) / 0.55);
}

// A wight's own number in [0, 1), from its id.
export function seedOf(id: number): number {
  return (((id * 2654435761) >>> 0) % 1000) / 1000;
}
