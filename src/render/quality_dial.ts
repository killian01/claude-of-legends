// The quality ladder (src/game/quality_ladder.ts) at work on a renderer:
// what the context is made with (the lean level, quality_memory.ts), the
// rung each drawn frame asks for applied to the canvas and the scene, what
// the match leaves for the next one kept in the browser's memory, and the
// seat report told how finely the match is drawn
// (src/game/drawn_quality.ts).
//
// A rung changes two things, neither of which relinks a program or stalls
// a frame: the canvas's pixel ratio (the drawing buffer reallocated once,
// the effects' particles rescaled with it so they keep their size on the
// screen), and whether the ground receives the sun's shadows. Three hands
// receiveShadow to its programs as a uniform and skips the shadow map's
// taps when it is false; with no object receiving them the shadow pass
// has nobody to draw for and is stopped too. Leaving the sun's castShadow
// off instead would buy a little more and relink every lit program, a
// second's stall on a weak GPU.
//
// On the planet one rung more stands under the floor: the props drawn only
// near the focus and the small things left out (planet_tiles.ts), a third
// of the planet's triangles in view for a thin band under the horizon. A
// page drawing a few frames a second in software spends them on triangles,
// where its pixels and shadows no longer buy anything.

import type * as THREE from 'three';
import { reportQuality } from '../game/drawn_quality';
import { screenRefresh } from '../game/frame_rate';
import type { LadderPin } from '../game/map_quality';
import { QualityLadder } from '../game/quality_ladder';
import {
  afterMatch,
  type LadderMode,
  LEAN_LEVELS,
  LEANEST,
  type Lean,
  type ModeMemory,
  type QualityMemory,
  readQualityMemory,
  writeQualityMemory,
} from '../game/quality_memory';
import type { GraphicsSetting } from '../game/quality_start';
import type { DrawnQualityWire } from '../net/protocol';

// One rung: the canvas's pixels per CSS pixel, the ground's shadows, and
// on the planet's last rung its far props left out.
export interface Rung {
  ratio: number;
  shadows: boolean;
  near?: true;
}

// The ratios below the device's own, a step at least this much finer than
// the last (1.3 to 1.25 buys nothing), and the floors: a desktop's soft
// but readable, a phone's small screen's 1.
export const RATIO_STEPS: readonly number[] = [2, 1.75, 1.5, 1.25, 1, 0.85, 0.75];
const STEP_MIN = 0.92;
export const DESK_RATIO_FLOOR = 0.75;
export const PHONE_RATIO_FLOOR = 1;

// The rungs from `top` down to `floor`, the floor without shadows, and on
// the planet that floor drawing its props near the focus only.
export function ladderRungs(top: number, floor: number, planet = false): Rung[] {
  const rungs: Rung[] = [{ ratio: top, shadows: true }];
  for (const ratio of RATIO_STEPS) {
    if (ratio < floor) break;
    if (ratio <= rungs[rungs.length - 1]!.ratio * STEP_MIN) rungs.push({ ratio, shadows: true });
  }
  const last = rungs[rungs.length - 1]!.ratio;
  rungs.push({ ratio: last, shadows: false });
  if (planet) rungs.push({ ratio: last, shadows: false, near: true });
  return rungs;
}

// A frame's documented cost on each rung, the top's 1: five sixths of it
// goes as the pixels (a ratio of 1 instead of 1.25 draws in 0.70 of the
// time), and about 0.9 of it is left without the ground's shadows. A step
// is kept on the gain its rungs buy (quality_ladder.ts).
const PIXEL_SHARE = 5 / 6;
const SHADOWLESS_COST = 0.9;
// The planet's far props left out: about 0.85 of the shadowless floor.
export const NEAR_COST = 0.85;
export function rungCosts(rungs: readonly Rung[]): number[] {
  const top = rungs[0]!.ratio;
  return rungs.map(
    (r) =>
      (1 - PIXEL_SHARE + PIXEL_SHARE * (r.ratio / top) ** 2) *
      (r.shadows ? 1 : SHADOWLESS_COST) *
      (r.near ? NEAR_COST : 1),
  );
}

// A match's first seconds are not judged: the terrain uploads, programs
// link, the camera settles.
export const SETTLE_MS = 10_000;
// After a hidden tab comes back, or the planet's drop ends.
export const RESUME_SETTLE_MS = 4000;
// While the shadows are off, objects added since are swept this often.
const SWEEP_FRAMES = 60;
// The memory is written this often and when the match ends, so a closed
// tab loses little of what its match learned.
const SAVE_EVERY_MS = 30_000;

// The objects that stopped receiving shadows, to give them back.
const RECEIVED = 'qualityReceived';

// The scene's receivers stop (false) or start again (true) receiving the
// sun's shadows; answers how many changed.
export function receiveShadows(scene: THREE.Object3D, on: boolean): number {
  let changed = 0;
  scene.traverse((o) => {
    if (on) {
      if (o.userData[RECEIVED] !== true) return;
      delete o.userData[RECEIVED];
      o.receiveShadow = true;
      changed++;
    } else if (o.receiveShadow) {
      o.receiveShadow = false;
      o.userData[RECEIVED] = true;
      changed++;
    }
  });
  return changed;
}

export interface DialSetup {
  mode: LadderMode;
  // The device's own ratio (map_quality.ts renderQualityFor).
  top: number;
  phone: boolean;
  // The rung held from the first frame (game/quality_start.ts): the
  // address's ?quality= or the player's setting; null for the ladder.
  pin: LadderPin | null;
  // What the seat report hears beside the rung: whether the browser says
  // it draws in software, and the player's setting.
  told?: { soft: boolean; set: GraphicsSetting };
  now: number;
}

// What the dial changes on the renderer, handed over once the scene is
// built.
export interface DialHost {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  // The canvas's ratio changed: the particles follow.
  onRatio(ratio: number): void;
  // The planet's props drawn near the focus only (true), or all in view.
  onNear?(near: boolean): void;
  // The shadowless rungs reached (true) or left: the made bodies drawn on
  // their light geometry (champions/body_rung.ts), or their full one, and
  // the Star Orchard's ironwork and trees with them (orchard/light_rung.ts).
  onShadowless?(off: boolean): void;
  // The top rung left (false) or come back to: what the page lays over
  // the whole picture at the screen's own size, whatever the canvas's
  // ratio, goes with the first step down.
  onTop?(top: boolean): void;
}

export class QualityDial {
  readonly rungs: readonly Rung[];
  readonly top: number;
  readonly leanLevel: number;
  private readonly start: ModeMemory;
  // Read by the tests that play matches through the dial.
  readonly ladder: QualityLadder;
  // The rung the match is held on; null when the ladder steps it.
  private pinned: number | null;
  // The context was made for a match held low, with no shadow map: one
  // cannot be given it later without relinking every lit program.
  private readonly bornLow: boolean;
  // Held at some point: what the ladder judged is not a whole match's,
  // and nothing of it is remembered.
  private held: boolean;
  private told: { soft: boolean; set: GraphicsSetting };
  private readonly mode: LadderMode;
  private readonly atStart: QualityMemory;
  private host: DialHost | null = null;
  private applied = -1;
  // The ladder stepped: applied before the next picture (settle).
  private due = false;
  private shadowsOff = false;
  private nearOnly = false;
  private atTop = true;
  private sinceSweep = 0;
  private savedAt = Number.NEGATIVE_INFINITY;
  private savedHeld = false;
  private readonly source = (): DrawnQualityWire => this.wire();

  constructor(setup: DialSetup) {
    this.mode = setup.mode;
    this.top = setup.top;
    this.rungs = ladderRungs(
      setup.top,
      setup.phone ? PHONE_RATIO_FLOOR : DESK_RATIO_FLOOR,
      setup.mode === 'royale',
    );
    this.pinned = setup.pin === null ? null : setup.pin === 'low' ? this.rungs.length - 1 : 0;
    this.bornLow = setup.pin === 'low';
    this.held = setup.pin !== null;
    this.told = setup.told ?? { soft: false, set: 'auto' };
    this.atStart = readQualityMemory();
    this.start =
      setup.pin === null
        ? (this.atStart.modes[this.mode] ?? { lean: 0, played: 0, slow: 0 })
        : { lean: setup.pin === 'low' ? LEANEST : 0, played: 0, slow: 0 };
    this.leanLevel = this.start.lean;
    // This page's own frames tell this screen best: a browser that holds
    // every page at 30 (a battery saver) shows it there.
    this.ladder = new QualityLadder(
      rungCosts(this.rungs),
      screenRefresh() ?? this.atStart.hz,
      setup.now + SETTLE_MS,
    );
  }

  // What the context is made with.
  get lean(): Lean {
    return LEAN_LEVELS[this.leanLevel]!;
  }

  // The rung drawn on.
  get index(): number {
    return this.pinned ?? this.ladder.index;
  }

  get rung(): Rung {
    return this.rungs[this.index]!;
  }

  // The scene is built: the starting rung applied to it, and the seat
  // report pointed here.
  attach(host: DialHost): void {
    this.host = host;
    // Pinned low never renders a shadow pass. Compile without its sampler
    // or WebGL rejects lit draws for lack of a depth texture. Adaptive
    // matches start with shadows and keep that texture across rung changes.
    host.gl.shadowMap.enabled = this.rung.shadows;
    this.apply();
    reportQuality(this.source);
  }

  // A frame drawn at `at` (requestAnimationFrame's time), its script
  // having taken `scriptMs`.
  frame(at: number, scriptMs: number): void {
    if (!this.host) return;
    if (this.pinned === null) {
      if (this.ladder.frame(at, scriptMs) !== this.applied) this.due = true;
      // Saved at once when the first seconds tell a page far too slow, or
      // stop telling it: a match that ends soon after still tells the next.
      const slow = this.ladder.glanceHeld;
      if (!this.held && (at - this.savedAt >= SAVE_EVERY_MS || slow !== this.savedHeld)) {
        this.save(at);
      }
    }
    if (this.shadowsOff && ++this.sinceSweep >= SWEEP_FRAMES) {
      this.sinceSweep = 0;
      receiveShadows(this.host.scene, false);
    }
  }

  // A frame drawn in a view of its own (the planet's globe): glanced at for
  // a page far too slow from its first frames, never counted.
  aside(at: number, scriptMs: number): void {
    if (!this.host || this.pinned !== null) return;
    if (this.ladder.frame(at, scriptMs, true) !== this.applied) this.due = true;
  }

  // Right before a picture is drawn: the step the last ones called for. A
  // canvas sized again is emptied, so a step taken right after a draw left
  // the page showing nothing until the next one, long on a slow machine.
  settle(): void {
    if (!this.due) return;
    this.due = false;
    this.apply();
  }

  // A frame not drawn (a hold, a lost picture).
  gap(): void {
    this.ladder.gap();
  }

  // The view changed under the ladder: nothing judged for a few seconds.
  pause(now: number): void {
    this.ladder.pause(now + RESUME_SETTLE_MS);
  }

  // The player's choice changed mid-match (the settings in the pause
  // menu). Low holds the floor at once, its fewer pixels and no shadows;
  // what only a new context changes (quality_memory.ts) waits for the
  // next match. Away from Low, a match whose context was made low keeps
  // its floor until the next one; any other goes back to the ladder, or
  // to its top held.
  repin(pin: LadderPin | null, now: number, set: GraphicsSetting): void {
    this.told = { ...this.told, set };
    const next = pin === null ? null : pin === 'low' ? this.rungs.length - 1 : 0;
    if (next === this.pinned) return;
    if (pin !== 'low' && this.bornLow) return;
    if (pin !== null) this.held = true;
    this.pinned = next;
    if (next === null) this.ladder.pause(now + RESUME_SETTLE_MS);
    this.apply();
  }

  dispose(): void {
    if (!this.held && this.host) this.save(this.savedAt);
    reportQuality(null, this.source);
    this.host = null;
  }

  private apply(): void {
    const host = this.host;
    if (!host) return;
    const index = this.index;
    if (index === this.applied) return;
    this.applied = index;
    const rung = this.rungs[index]!;
    if (host.gl.getPixelRatio() !== rung.ratio) {
      host.gl.setPixelRatio(rung.ratio);
      host.onRatio(rung.ratio);
    }
    const off = !rung.shadows;
    if (off !== this.shadowsOff) {
      this.shadowsOff = off;
      this.sinceSweep = 0;
      receiveShadows(host.scene, !off);
      host.gl.shadowMap.autoUpdate = !off;
      host.gl.shadowMap.needsUpdate = !off;
      host.onShadowless?.(off);
    }
    const top = index === 0;
    if (top !== this.atTop) {
      this.atTop = top;
      host.onTop?.(top);
    }
    const near = rung.near === true;
    if (near !== this.nearOnly) {
      this.nearOnly = near;
      host.onNear?.(near);
    }
  }

  private save(at: number): void {
    this.savedAt = at;
    this.savedHeld = this.ladder.glanceHeld;
    // The screen's refresh as the page's frames have read it, the menus'
    // light ones among them, or as the match's mixed ones did; never the
    // match's cadence alone, which a slower screen would show as well.
    const seen = Math.max(screenRefresh() ?? 0, this.ladder.refreshRead ?? 0);
    const memory: QualityMemory = {
      hz: seen > 0 ? seen : this.atStart.hz,
      modes: {
        ...this.atStart.modes,
        [this.mode]: afterMatch({
          start: this.start,
          judgedMs: this.ladder.judgedMs,
          topMs: this.ladder.topMs,
          topShare: this.ladder.topShare,
          quickTop: this.ladder.quickTop,
          glanceHeld: this.ladder.glanceHeld,
        }),
      },
    };
    writeQualityMemory(memory);
  }

  private wire(): DrawnQualityWire {
    const canvas = this.host?.gl.domElement;
    return {
      step: this.index,
      lean: this.leanLevel,
      ratio: this.rung.ratio,
      w: canvas?.width ?? 0,
      h: canvas?.height ?? 0,
      shadows: this.rung.shadows,
      ...(this.told.soft ? { soft: true as const } : {}),
      ...(this.told.set !== 'auto' ? { set: this.told.set } : {}),
    };
  }
}
