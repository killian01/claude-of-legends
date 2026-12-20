// Emberfall and a rifle shot can start in a stride. Blend a copy of the stride below
// the waist with the cast above it. The original full action owns the clock
// and takes both legs back for the crouch just before the impact.
import * as THREE from 'three';
import { FADE_BASE, FADE_SHOT } from './anim';

const leg = (track: THREE.KeyframeTrack) =>
  /^(Hips?\.|[LR]_(Thigh|Calf|Foot|ToeBase)|(?:Left|Right)(?:UpLeg|Leg|Foot|ToeBase)\.)/.test(
    track.name,
  );

export class MovingShot {
  private readonly lift: THREE.AnimationAction;
  private readonly legs: THREE.AnimationAction;
  private weight = 0;

  constructor(
    mixer: THREE.AnimationMixer,
    readonly cast: THREE.AnimationAction,
    private readonly run: THREE.AnimationAction,
    private readonly landing?: readonly [number, number],
  ) {
    const split = (action: THREE.AnimationAction, lower: boolean) => {
      const clip = action.getClip();
      const tracks = clip.tracks.filter((track) => leg(track) === lower);
      return mixer.clipAction(new THREE.AnimationClip(clip.name, clip.duration, tracks));
    };
    this.lift = split(cast, false);
    this.legs = split(run, true);
  }

  start(phase?: number) {
    this.weight = phase === undefined ? 0 : 1;
    for (const action of [this.lift, this.legs]) {
      action.reset().setEffectiveWeight(0).fadeIn(FADE_SHOT).play();
    }
    this.legs.time = phase ?? this.run.time;
  }

  update(moving: boolean, dt: number) {
    if (!this.legs.isScheduled()) return;
    const plant = this.landing
      ? THREE.MathUtils.smoothstep(this.cast.time + dt, ...this.landing)
      : 0;
    this.weight = THREE.MathUtils.clamp(this.weight + (moving ? dt : -dt) / FADE_BASE, 0, 1);
    const mix = this.weight * (1 - plant);
    this.lift.setEffectiveTimeScale(this.cast.timeScale);
    this.legs.setEffectiveTimeScale(this.run.timeScale);
    this.legs.weight = this.lift.weight = mix;
    this.cast.weight = 1 - mix;
    if (mix > 0) this.run.time = this.legs.time;
    if (plant === 1) {
      this.lift.stop();
      this.legs.stop();
    }
  }

  interrupt(fade = FADE_SHOT) {
    this.lift.fadeOut(fade);
    this.legs.fadeOut(fade);
  }
}
