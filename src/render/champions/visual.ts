// The runtime half of a rigged champion: an AnimationMixer over the cloned
// rig plus a small state machine. The renderer feeds it a ChampionAnimInput
// every frame and fires the one-shot triggers off combat notes; everything
// clip-related stays in here. The zero-weight trap from world-of-claudecraft
// applies: a skinned rig whose scheduled actions sum to nothing renders its
// bind pose, so every transition fades something in as it fades the rest out.

import * as THREE from 'three';
import {
  type ChampionAnimInput,
  type ChampionBaseState,
  DEFAULT_RUN_SPEED,
  desiredBaseState,
  FADE_BASE,
  FADE_SHOT,
  ONESHOT_SECONDS,
  runTimeScale,
  WEAPON_STOW_DELAY_MS,
} from './anim';
import {
  type ChampionTemplate,
  captureRestPose,
  type PropAnchor,
  setPropsArmed,
  syncPropAnchors,
} from './assets';
import { MovingShot } from './emberfall';
import { hornStride } from './heavy_melee';
import { independentStride } from './independent_stride';
import type { ChampionVisualDef } from './manifest';
import { Sling } from './sling';

type ShotKey = 'attack' | 'cast' | 'hit' | 'death';

export class ChampionVisual {
  readonly root: THREE.Group;
  private readonly sling?: Sling;
  private readonly anchors: readonly PropAnchor[];
  private readonly runSpeed: number;
  private readonly timing?: ChampionTemplate['def']['authoredTiming'];
  private release?: number;
  private resumeStride?: number;
  private readonly pursuit?: THREE.AnimationAction;
  private readonly travel?: ChampionVisualDef['flight'];
  private readonly charge?: ReturnType<typeof hornStride>;
  private sawTravel = false;
  private flight?: THREE.AnimationAction;
  private readonly movingShot?: MovingShot;
  private readonly gait?: ReturnType<typeof independentStride>;
  private readonly otherHand?: { tag: string; node: THREE.Object3D; position: THREE.Vector3 };
  private readonly embeddedMuzzle?: { node: THREE.Object3D; position: THREE.Vector3 };
  private readonly mixer: THREE.AnimationMixer;
  private readonly baseActions: Partial<Record<ChampionBaseState, THREE.AnimationAction>> = {};
  private readonly shotActions: Partial<Record<ShotKey, THREE.AnimationAction>> = {};
  // Per-ability cast overrides (forged creators pick one per spell); an
  // ability without its own falls back to the shared cast action.
  private readonly spellActions: Partial<Record<'Q' | 'W' | 'E' | 'R', THREE.AnimationAction>> = {};
  private readonly knocks: THREE.AnimationAction[] = [];
  private nextKnock = 0;
  private base: ChampionBaseState = 'idle';
  private current: THREE.AnimationAction | null = null;
  private shot: THREE.AnimationAction | null = null;
  // True while the playing one-shot is an attack or cast: the weapon must
  // be in hand, not stowed on the back.
  private combatShot = false;
  // The weapon stays in hand until this age after the last combat action,
  // so it never flickers to the back between two chained autos.
  private armedUntilMs = 0;
  // Champions with a stowable weapon hold the aim loop (windup) instead of
  // the breathing idle while the armed window runs: a marksman between two
  // autos keeps the rifle shouldered.
  private readonly combatIdles: boolean;
  private readonly armedRun?: THREE.AnimationAction;
  private carrying = false;
  // Time lived, to arm the prop rest-pose capture after the idle fade-in.
  private ageMs = 0;

  constructor(
    template: ChampionTemplate,
    root: THREE.Group,
    rig: THREE.Object3D,
    anchors: readonly PropAnchor[] = [],
  ) {
    this.root = root;
    this.anchors = anchors;
    const sling = anchors.find((a) => a.stowed && a.fixedPose);
    const arc = sling?.stowed?.arc;
    if (sling && arc) this.sling = new Sling(sling, arc);
    this.combatIdles = template.def.props?.some((p) => p.stowed !== undefined) ?? false;
    this.runSpeed = template.def.runSpeed ?? DEFAULT_RUN_SPEED;
    this.timing = template.def.authoredTiming;
    const muzzle = template.def.embeddedMuzzle;
    const muzzleNode = muzzle ? rig.getObjectByName(muzzle.node) : undefined;
    if (muzzle && muzzleNode) {
      this.embeddedMuzzle = { node: muzzleNode, position: new THREE.Vector3(...muzzle.position) };
    }
    const hand = template.def.otherHand;
    const node = hand && rig.getObjectByName(hand.node);
    if (hand && node)
      this.otherHand = { tag: hand.tag, node, position: new THREE.Vector3(...hand.position) };
    this.mixer = new THREE.AnimationMixer(rig);
    const clips = template.def.clips;
    if (template.def.stridePrefix)
      this.gait = independentStride(rig, template, template.def.stridePrefix);
    const tracks = this.gait?.upper ?? template.clips;
    const action = (name: string | undefined): THREE.AnimationAction | undefined => {
      const clip = name ? tracks.get(name) : undefined;
      return clip ? this.mixer.clipAction(clip) : undefined;
    };
    for (const name of template.def.knockClips ?? []) {
      const knock = action(name);
      if (knock) this.knocks.push(knock);
    }
    this.baseActions.idle = action(clips.idle);
    this.baseActions.run = action(clips.run);
    this.baseActions.windup = action(clips.windup);
    this.shotActions.attack = action(clips.attack);
    this.armedRun = action(template.def.armedRun);
    this.travel = template.def.flight;
    this.pursuit = action(this.travel?.recast?.clip);
    this.shotActions.cast = action(clips.cast);
    this.shotActions.hit = action(clips.hit);
    this.shotActions.death = action(clips.death);
    for (const key of ['Q', 'W', 'E', 'R'] as const) {
      const own = action(template.def.spellClips?.[key]);
      if (own) this.spellActions[key] = own;
    }
    const flight = this.travel;
    if (flight?.steps && this.spellActions[flight.key]) {
      this.charge = hornStride(this.spellActions[flight.key]!.getClip());
      this.spellActions[flight.key] = this.mixer.clipAction(this.charge.clip);
    }
    const moving = template.def.movingShot;
    const shot = moving?.key === 'A' ? this.shotActions.attack : this.spellActions.R;
    const stride = this.armedRun ?? this.baseActions.run;
    if (moving && shot && stride)
      this.movingShot = new MovingShot(this.mixer, shot, stride, moving.plant);
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.shot) return;
      if (this.movingShot?.cast === e.action) this.movingShot.interrupt(FADE_BASE);
      this.shot = null;
      this.combatShot = false;
      // Death clamps on its last frame; everything else hands the rig back.
      // The finished action must fade out too: clamped at full weight it
      // would blend its final pose into every later base and warp the gait.
      if (this.base !== 'dead') {
        e.action.fadeOut(FADE_BASE);
        this.beginBase(this.base, true);
      }
    });
    this.beginBase('idle', false);
  }

  private startAction(a: THREE.AnimationAction, fade: number): void {
    a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
  }

  private beginBase(state: ChampionBaseState, force: boolean): void {
    const next =
      state === 'run' && this.carrying && this.armedRun
        ? this.armedRun
        : (this.baseActions[state === 'dead' ? 'idle' : state] ?? this.baseActions.idle);
    this.base = state;
    if (!next || (next === this.current && !force)) return;
    const prev = this.current;
    this.current = next;
    // While a one-shot holds the rig, only record the desired base; the
    // finished handler resumes it so the weights never fight.
    if (this.shot) return;
    // A one-shot fades the gait out mid-step. Keep that foot forward
    // when it returns, including between consecutive short move orders.
    const phase = state === 'run' ? (this.gait?.phase ?? next.time) : 0;
    this.startAction(next, FADE_BASE);
    next.time = phase;
    if (prev && prev !== next) prev.fadeOut(FADE_BASE);
  }

  // While the weapon travels to the shoulder, start the blend from
  // the matching armed pose, keeping the planted foot in the same phase.
  private shoulder() {
    if (!this.armedRun || this.carrying || !this.current) return;
    const ready = this.base === 'run' ? this.armedRun : this.baseActions.windup;
    if (!ready || ready === this.current) return;
    const phase = this.base === 'run' ? this.current.time : 0;
    this.current.stop();
    this.current = ready.reset().setEffectiveWeight(1).play();
    ready.time = phase;
  }

  private playShot(
    key: ShotKey,
    seconds: number,
    override?: THREE.AnimationAction,
    release = this.timing?.attackRelease,
    castFade?: number,
  ): void {
    if (this.base === 'dead' && key !== 'death') return;
    const a = override ?? this.shotActions[key];
    if (!a) return;
    const prevShot = this.shot;
    if (!prevShot) this.shoulder();
    if (this.movingShot) {
      if (a === this.movingShot.cast)
        this.movingShot.start(
          this.armedRun && this.base === 'run' ? this.current?.time : undefined,
        );
      else if (prevShot === this.movingShot.cast) this.movingShot.interrupt();
    }
    this.flight = undefined;
    this.shot = a;
    this.release = release;
    this.resumeStride = release;
    this.combatShot = key === 'attack' || key === 'cast';
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    // Give a two-frame knock its full lift before the impact frame.
    const fade =
      castFade ?? (this.knocks.length && release ? Math.min(FADE_SHOT, release / 2) : FADE_SHOT);
    this.startAction(a, fade);
    a.setDuration(seconds);
    if (prevShot && prevShot !== a) prevShot.fadeOut(fade);
    else if (!prevShot) this.current?.fadeOut(fade);
  }

  // Read the same transform that draws the weapon, including a blade's
  // rotation about the wrist. Sampling must never move or rearm a prop.
  muzzleWorld(out: THREE.Vector3, tag?: string): boolean {
    const exit =
      this.otherHand && this.otherHand.tag === tag ? this.otherHand : this.embeddedMuzzle;
    if (exit) {
      exit.node.localToWorld(out.copy(exit.position));
      return true;
    }
    for (const a of this.anchors) {
      if (!a.tip) continue;
      a.prop.localToWorld(out.copy(a.tip));
      return true;
    }
    return false;
  }

  playAttack(windupSeconds?: number): void {
    const clip = this.shotActions.attack?.getClip();
    const seconds =
      this.timing && clip
        ? clip.duration * ((windupSeconds ?? this.timing.attackRelease) / this.timing.attackRelease)
        : ONESHOT_SECONDS.attack;
    this.playShot('attack', seconds);
  }

  // With an ability key, that spell's own picked clip plays when the
  // creator gave it one; the shared cast otherwise.
  playCast(key?: 'Q' | 'W' | 'E' | 'R', travelSeconds?: number, recast = false): void {
    const follow = key === this.travel?.key && recast && this.travel?.recast;
    if (key && key === this.travel?.key) this.charge?.fit(1);
    const action = follow
      ? this.pursuit
      : ((key ? this.spellActions[key] : undefined) ?? this.shotActions.cast);
    this.playShot(
      'cast',
      this.timing && action ? action.getClip().duration : ONESHOT_SECONDS.cast,
      action,
      follow ? follow.landing : key ? this.timing?.spellRelease?.[key] : undefined,
      key && !follow ? this.timing?.castFade?.[key] : undefined,
    );
    if (key && action === this.shot)
      this.resumeStride = this.timing?.resumeStride?.[key] ?? this.release;
    if (
      this.travel?.instant &&
      (!this.pursuit || follow) &&
      key === this.travel.key &&
      this.release
    )
      this.fitFlight(key, 0, travelSeconds ?? this.release);
  }

  // An instant projectile is already in flight. Show the keyed release
  // on its first draw, even during the fade from a different shot or gait.
  releasePose(key: 'A' | 'Q' | 'W' | 'E' | 'R'): void {
    const action = key === 'A' ? this.shotActions.attack : this.spellActions[key];
    const beat = this.release;
    if (!action || action !== this.shot || !beat) return;
    // The string still carries a full arrow at the draw key. Hand the
    // shaft to the effect on the first sample with an empty string.
    const nock = action.getClip().tracks.find((track) => track.name === 'Eclipse.scale');
    const loose = nock?.times.find((t) => t > beat + 0.0001) ?? beat;
    this.sling?.seat();
    if (action.time >= loose) return;
    const speed = action.timeScale;
    this.mixer.stopAllAction();
    action.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1).play();
    action.time = loose;
    this.mixer.update(0);
    // Sabran plants the pelvis with the upper release. Waiting one draw
    // would leave the legs in anticipation under a level rod.
    if (this.knocks.length) this.gait?.update(0, false, 1, action);
    syncPropAnchors(this.root, this.anchors);
  }

  // At takeoff the clamped aim is known. Compress only the airborne
  // interval. The mixer resumes normal speed on the landing key.
  fitFlight(key: 'Q' | 'E' | 'R', takeoff: number, seconds: number): void {
    const action = this.pursuit ?? this.spellActions[key];
    if (!action || action !== this.shot || !this.release || this.travel?.key !== key) return;
    this.charge?.fit(seconds / (this.release - takeoff));
    if (!takeoff) {
      // Instant vaults can finish inside the usual crossfade.
      this.mixer.stopAllAction();
      action.reset().setEffectiveWeight(1).play();
    }
    action.time = takeoff;
    this.flight = action;
    this.sawTravel = false;
    if (seconds <= 0) this.landCast(key);
    else action.setEffectiveTimeScale((this.release - action.time) / seconds);
    if (!takeoff) this.mixer.update(0);
  }

  // A short or blocked flight can land before the clip's full-range beat.
  landCast(key: 'Q' | 'W' | 'E' | 'R'): void {
    if (
      this.shot &&
      (this.shot === this.spellActions[key] ||
        (this.travel?.key === key && this.shot === this.pursuit)) &&
      this.release
    ) {
      this.shot.time = Math.max(this.shot.time, this.release);
    }
  }

  playKnock(): void {
    if (this.base === 'dead') return;
    if (this.shot && (!this.resumeStride || this.shot.time < this.resumeStride)) return;
    const knock = this.knocks[this.nextKnock];
    if (!knock) return;
    this.nextKnock = (this.nextKnock + 1) % this.knocks.length;
    // The leg mixer keeps its clock. A move order cannot cut the return.
    this.playShot('cast', knock.getClip().duration, knock, this.timing?.knockRelease);
    this.resumeStride = undefined;
  }

  playHit(): void {
    // A hit react must never eat an attack or cast mid-swing.
    if (this.shot) return;
    this.playShot('hit', ONESHOT_SECONDS.hit);
  }

  update(dtMs: number, input: ChampionAnimInput): void {
    // The armed window: real combat signals (a charging cast, an attack or
    // cast one-shot) extend it; inside it the weapon stays in hand, and a
    // standing champion with a stowable weapon holds the aim loop instead
    // of the breathing idle.
    this.ageMs += dtMs;
    const fighting = input.windingUp || this.combatShot;
    if (fighting) this.armedUntilMs = this.ageMs + WEAPON_STOW_DELAY_MS;
    const combatReady = !input.stowAfterShot && this.ageMs < this.armedUntilMs;
    const armed =
      fighting ||
      combatReady ||
      (!!this.armedRun && (input.dead || this.shot === this.shotActions.hit));
    let desired = desiredBaseState(input);
    if (desired === 'idle' && combatReady && this.combatIdles) desired = 'windup';
    const switchRun = desired === 'run' && this.armedRun && this.carrying !== armed;
    if (armed && !this.shot) this.shoulder();
    this.carrying = armed;
    if (desired !== this.base || switchRun) {
      if (desired === 'dead') {
        // Death edge: override any one-shot with the fall, then clamp.
        this.base = 'dead';
        this.playShot('death', ONESHOT_SECONDS.death);
      } else if (this.base === 'dead') {
        // Revive edge. The death one-shot has usually already finished and
        // cleared this.shot, so release the clamped corpse pose explicitly.
        this.shot?.fadeOut(FADE_BASE);
        this.shotActions.death?.fadeOut(FADE_BASE);
        this.shot = null;
        this.combatShot = false;
        this.beginBase(desired, true);
      } else {
        this.beginBase(desired, false);
      }
    }
    // Authored recovery can last over a second. A movement order blends
    // back to the gait instead of sliding a stationary casting pose.
    if (
      this.resumeStride &&
      input.moving &&
      this.combatShot &&
      this.shot &&
      this.shot.time >= this.resumeStride
    ) {
      if (this.shot === this.movingShot?.cast) this.movingShot.interrupt(FADE_BASE);
      this.shot.fadeOut(FADE_BASE);
      this.shot = null;
      this.combatShot = false;
      this.beginBase(desired, true);
    }
    // Feet stay planted: the run clip's time scale tracks the champion's
    // actual ground speed (slows, Zephyr) against the def's reference.
    if (input.speed !== undefined) {
      const pace = runTimeScale(input.speed, this.runSpeed);
      this.baseActions.run?.setEffectiveTimeScale(pace);
      this.armedRun?.setEffectiveTimeScale(pace);
    }
    if (this.movingShot && this.shot === this.movingShot.cast) {
      this.movingShot.update(input.moving, dtMs / 1000);
    }
    const flight = this.flight;
    if (flight && this.shot === flight && this.release) {
      const remaining = Math.max(0, this.release - flight.time);
      const dt = dtMs / 1000;
      // A single slow frame can straddle the landing on a short charge.
      if (dt > 0 && remaining <= flight.timeScale * dt) {
        flight.time += remaining - remaining / flight.timeScale;
        flight.setEffectiveTimeScale(1);
        this.flight = undefined;
      }
    }
    // Only interrupt a vault on an observed landing edge. A vault
    // inside one snapshot already has the measured clock for that step.
    if (this.flight && !input.travelEnded) this.sawTravel = true;
    if (
      this.flight &&
      this.sawTravel &&
      input.travelEnded &&
      this.travel?.instant &&
      this.release
    ) {
      this.landCast(this.travel.key);
      this.flight.setEffectiveTimeScale(1);
      this.flight = undefined;
    }
    this.mixer.update(dtMs / 1000);
    this.gait?.update(
      dtMs / 1000,
      input.moving && !input.dead,
      runTimeScale(input.speed ?? this.runSpeed, this.runSpeed),
      input.dead ? this.shotActions.death : this.shot,
    );
    // Sync prop anchors to their bones in root space at unit scale, so
    // props keep their authored size no matter what scale the bone chain
    // carries. The rest the authored grip is relative to is ONE named
    // frame, the idle at time zero, read once by posing the rig there and
    // putting it back. It used to be sampled off a wall clock, which could
    // not land on the same frame twice: a weapon fitted in the workshop
    // was then read against a different rest in match, and again against
    // another one the next time the workshop opened. The old worry that a
    // swing could be captured as "rest" goes with it, since the frame is
    // named rather than caught in passing.
    if (this.anchors.length > 0 && this.anchors[0]?.restInv === null) this.captureRest();
    setPropsArmed(this.anchors, armed);
    syncPropAnchors(this.root, this.anchors, false);
    if (this.sling) {
      const wind =
        this.combatShot && this.shot && this.release ? this.release / this.shot.timeScale : 1;
      this.sling.update(dtMs, 1000 * wind);
    }
  }

  // Poses the rig on the reference frame, reads the rest orientation
  // there, and restores playback. Never visible: the mixer is stepped by
  // zero on either side.
  private captureRest(): void {
    const idle = this.baseActions.idle;
    if (!idle) return;
    const wasTime = idle.time;
    const wasWeight = idle.getEffectiveWeight();
    const wasEnabled = idle.enabled;
    idle.enabled = true;
    idle.time = 0;
    idle.setEffectiveWeight(1);
    this.mixer.update(0);
    captureRestPose(this.root, this.anchors);
    idle.time = wasTime;
    idle.setEffectiveWeight(wasWeight);
    idle.enabled = wasEnabled;
    this.mixer.update(0);
  }

  // Releases the mixer bindings and the per-clone skeletons. Geometry is the
  // template's (userData.sharedGeo) and materials are per-instance; the
  // caller's disposeDeep handles both after the death fade.
  dispose(): void {
    this.gait?.dispose();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot() as THREE.Object3D);
  }
}
