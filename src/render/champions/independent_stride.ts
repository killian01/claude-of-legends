import {
  type AnimationAction,
  AnimationClip,
  AnimationMixer,
  LoopOnce,
  type Object3D,
} from 'three';
import { FADE_BASE } from './anim';
import type { ChampionTemplate } from './assets';

// On a rig with legs rooted beside the trunk, moving the belt and
// snapping a shot to release can leave the entire stride undisturbed.
// The two mixers own disjoint tracks, even during a crossfade.
export function independentStride(
  rig: Object3D,
  template: ChampionTemplate,
  prefix: string | readonly string[],
) {
  const prefixes = typeof prefix === 'string' ? [prefix] : prefix;
  const calls = template.def.knockClips;
  const mixer = new AnimationMixer(rig);
  const upper = new Map<string, AnimationClip>();
  const lower = new Map<string, AnimationClip>();
  const flight = template.def.flight;
  const leap = flight && template.def.spellClips?.[flight.key];
  const { idle, run } = template.def.clips;
  for (const [name, clip] of template.clips) {
    const split = (legs: boolean) =>
      new AnimationClip(
        name,
        clip.duration,
        clip.tracks.filter((t) => prefixes.some((p) => t.name.startsWith(p)) === legs),
      );
    upper.set(name, split(false));
    if (leap || (calls && !calls.includes(name)) || name === idle || name === run)
      lower.set(name, split(true));
  }
  const stance = mixer.clipAction(lower.get(idle)!).play();
  const stride = mixer.clipAction(lower.get(run)!);
  let current = stance;
  return {
    upper,
    get phase() {
      return stride.time;
    },
    update(dt: number, moving: boolean, pace: number, shot?: AnimationAction | null) {
      // A runner keeps the phase of the feet through a strike. A vault
      // or a fall needs its own legs even under a continuing move order.
      const name = shot?.getClip().name;
      const jump = name === leap && !!leap;
      const authored = name && (calls || (leap && (!moving || jump))) ? lower.get(name) : undefined;
      const next = authored ? mixer.clipAction(authored) : moving ? stride : stance;
      if (authored && shot) {
        next.setLoop(LoopOnce, 1);
        next.clampWhenFinished = true;
        next.paused = true;
        next.time = shot.time;
      }
      if (next !== current) {
        if (jump || (calls && authored)) mixer.stopAllAction();
        else current.fadeOut(FADE_BASE);
        next.enabled = true;
        next.setEffectiveWeight(1).play();
        if (!jump && !(calls && authored)) next.fadeIn(FADE_BASE);
        current = next;
      }
      stride.setEffectiveTimeScale(pace);
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
    },
  };
}
