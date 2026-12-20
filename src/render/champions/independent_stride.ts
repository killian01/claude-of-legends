import { AnimationClip, AnimationMixer, type Object3D } from 'three';
import { FADE_BASE } from './anim';
import type { ChampionTemplate } from './assets';

// On a rig with legs rooted beside the trunk, moving the belt and
// snapping a shot to release can leave the entire stride undisturbed.
// The two mixers own disjoint tracks, even during a crossfade.
export function independentStride(rig: Object3D, template: ChampionTemplate, prefix: string) {
  const mixer = new AnimationMixer(rig);
  const upper = new Map<string, AnimationClip>();
  const lower = new Map<string, AnimationClip>();
  const { idle, run } = template.def.clips;
  for (const [name, clip] of template.clips) {
    const split = (legs: boolean) =>
      new AnimationClip(
        name,
        clip.duration,
        clip.tracks.filter((t) => t.name.startsWith(prefix) === legs),
      );
    upper.set(name, split(false));
    if (name === idle || name === run) lower.set(name, split(true));
  }
  const stance = mixer.clipAction(lower.get(idle)!).play();
  const stride = mixer.clipAction(lower.get(run)!);
  let current = stance;
  return {
    upper,
    get phase() {
      return stride.time;
    },
    update(dt: number, moving: boolean, pace: number) {
      const next = moving ? stride : stance;
      if (next !== current) {
        current.fadeOut(FADE_BASE);
        next.enabled = true;
        next.setEffectiveWeight(1).fadeIn(FADE_BASE).play();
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
