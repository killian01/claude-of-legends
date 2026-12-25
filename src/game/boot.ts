// Shared presentation boot for both hosts of the one sim: the offline Sim
// and the online ClientWorld. Builds the renderer, HUD, minimap, and input
// against IWorld only, and interpolates rendering between world ticks
// whatever drives them (a local accumulator offline, snapshot arrivals
// online). Also the home of client-side action feedback: deny sounds and
// toasts fire here from mirrored state, before (or instead of) the
// authoritative answer.

import type { CombatNote, HitNote } from '../net/combat_notes';
import type { FrayResult, FrayStart } from '../net/fray_wire';
import type { PointsReason, ResumedPoints } from '../net/protocol';
import type { RoyaleNote } from '../net/royale_client';
import type { RoyaleResult } from '../net/royale_wire';
import type { SoloCrestAward } from '../net/solo_crests';
import { schoolColorOf } from '../render/ability_vfx';
import { aspectColor } from '../render/aspect_colors';
import { plateHalfWidth } from '../render/champion_plate';
import { paintOf } from '../render/dye';
import { Renderer } from '../render/renderer';
import type { RenderTerrain } from '../render/terrain';
import { specForRank } from '../sim/combat/casting';
import { draughtSlot } from '../sim/content/items';
import { SIGILS } from '../sim/content/sigils';
import { copy, dirTo, dist, onSphere } from '../sim/geo';
import type { RoyaleVariant } from '../sim/royale/types';
import { effectiveRank } from '../sim/stats';
import type { AbilityKey, TeamId, Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import { AFK_KEPT_LINE, afkTitle, afkWarnLine } from '../ui/afk_warn';
import { blockedAimCheck } from '../ui/aim_blocked';
import { aimFocus } from '../ui/aim_focus';
import { seatShops } from '../ui/coach_bar';
import { attackCursor, defaultCursor } from '../ui/cursors';
import { DuelFeedback } from '../ui/duel_feedback';
import { Hud, type NetHooks } from '../ui/hud';
import { LaneArrow, laneArrowHalf } from '../ui/lane_arrow';
import {
  ARROW_HEAD_M,
  arrowPlace,
  arrowWanted,
  clearOfCard,
  type GuideMode,
  leadToward,
  onScreen,
} from '../ui/lane_guide';
import { Minimap } from '../ui/minimap';
import { ATTACK_REACH, availableFoe, openingTap } from '../ui/opening_duel';
import type { SeatLine } from '../ui/seat_lines';
import { slotTap } from '../ui/slot_tap';
import { buildThumbStickView } from '../ui/thumb_stick_view';
import { buildTouchBar, drinkButton } from '../ui/touch_bar';
import { blockedFlightLine, learnedLine, unlearnedLine } from '../ui/unlearned_line';
import { WALK_HINT_HOLD_MS, WalkHint, walkHintLine } from '../ui/walk_hint';
import type { IWorld } from '../world_api';
import type { AimNote, AttackNote, CrescentShot } from './attack_notes';
import { haltGoal, walkGoal } from './cache_pick';
import {
  bufferCast,
  bufferedStep,
  canFollow,
  castWait,
  missingAlly,
  type PendingCast,
} from './cast_window';
import { castSoundOf } from './champion_sounds';
import { CrewCamera } from './crew_watch';
import { installCursorLock } from './cursor_lock';
import { BeatCamera } from './death_beat';
import { pageYield } from './draw_yield';
import type { PostMatchAction } from './flow';
import { pauseOnFullscreenExit, requestGameFullscreen, watchFullscreen } from './fullscreen';
import { type InputHandlers, setupInput } from './input';
import { KeyWalk, keyWalkAim } from './key_walk';
import { buildMatchStage, stageSizeOf } from './match_stage';
import { moveRingWanted } from './move_ring';
import { startMusic, stopMusic } from './music';
import { OncePerFrame } from './once_per_frame';
import { lockLandscape, unlockOrientation } from './orientation';
import {
  nearestEnemy,
  pickEnemyAt,
  pickEnemyOnScreen,
  pickUnitOnScreen,
  targetable,
  thumbAbilityTarget,
} from './picking';
import type { MatchCover } from './practice_clock';
import { activeRecast } from './recast';
import { seatCasts, withoutCasts } from './seat_casts';
import { getSettings, updateSettings } from './settings';
import { playCastSfx, playSfx, preloadSfx } from './sfx';
import type { SwapNote } from './swap_notes';
import { aimedPoint, quickPoint } from './thumb_cast';
import {
  type AttackHold,
  leadPoint,
  STICK_LEAD_M,
  type StickOrder,
  shouldResend,
  stickYields,
} from './thumb_stick';
import { TickEase } from './tick_ease';
import { setupTouchControls } from './touch';
import type { VoidmaulSlamNote } from './voidmaul_slam_notes';

export interface KillNote {
  unitId: number;
  killerId: number;
  // A battle royale's death carries the names and bot marks of both sides
  // (ui/royale_hud.ts RoyaleKill); absent in a 5v5.
  n?: string;
  kn?: string;
  vb?: boolean;
  kb?: boolean;
}

// A visible cast: the key is present for abilities (per-spell visuals) and
// absent for sigil casts.
export interface CastNote {
  recast?: true;
  unitId: number;
  key?: AbilityKey;
}

// One-shot combat notes accompanying a world tick.
export interface WorldNotes {
  combat?: readonly CombatNote[];
  kills: readonly KillNote[];
  golds: readonly number[];
  casts: readonly CastNote[];
  // Damage the player dealt this tick, for personal combat numbers.
  hits: readonly HitNote[];
  // Auto-attacks fired by visible units, for swing animations.
  attacks: readonly AttackNote[];
  // Towers taking aim, for their gather and their reach on the ground.
  aims?: readonly AimNote[];
  crescentShots?: readonly CrescentShot[];
  voidmaulSlams?: readonly VoidmaulSlamNote[];
  // Trades of places (CONTEXT.md: Trade places), for the thread of light.
  swaps?: readonly SwapNote[];
  // Strikes that landed nothing (the fumble), for the "Miss" over the
  // target; absent where the host tells none.
  misses?: readonly { unitId: number; targetId: number }[];
  // The battle royale's events (net/royale_client.ts), for the HUD's
  // notices and its first steps; absent in a 5v5.
  royale?: readonly RoyaleNote[];
}

export interface Presentation {
  // Call once after every world tick (sim tick offline, snapshot online).
  onWorldTick(notes?: WorldNotes): void;
  pushChat(from: string, team: TeamId, text: string): void;
  // A seat changing hands while the match plays (ui/seat_lines.ts): a line
  // of the kill feed.
  pushSeatLine(line: SeatLine): void;
  showPing(x: number, z: number, from: string, team: TeamId): void;
  // The server is about to hand this silent seat to a bot (ui/afk_warn.ts):
  // any order within seconds keeps it.
  warnIdle(seconds: number): void;
  // The first order after that warning: the seat is kept, said so.
  keepIdleSeat(): void;
  setNetHooks(hooks: NetHooks): void;
  // The server's rating verdict for this player, shown on the end screen;
  // queue 'forge' labels the number as the Forge queue's own ladder.
  setMatchResult(rated: boolean, delta: number, rating: number, queue?: 'forge', way?: 'bot'): void;
  // Points this player's seat banked on the ladder (ADR 0027): the total
  // beside the K/D/A and a pop with the reason.
  showPoints(delta: number, total: number, reason: PointsReason, soloCrest?: SoloCrestAward): void;
  restorePoints(points: ResumedPoints): void;
  // The battle royale's end screen (ui/royale_hud.ts), from the result the
  // server sends this person; nothing in a 5v5.
  showRoyaleResult(result: RoyaleResult, together?: HTMLButtonElement): void;
  // A round of a Thornfray's game (docs/design/thornfray.md), from its
  // match_start: the next one, or the same one again after a lost
  // connection. The match stays on screen.
  setFray(start: FrayStart): void;
  // A Thornfray's end screen (ui/fray_end_view.ts).
  showFrayResult(result: FrayResult): void;
  // The pause menu, where Leave match lives: what the browser's Back does
  // mid-match instead of leaving (src/game/nav.ts). Back again resumes.
  toggleEscapeMenu(): void;
  // What stands over the match right now (the turn wall, the pause menu,
  // the opening shop), for the practice clock (game/practice_clock.ts). A
  // match against the server never asks.
  covers(): MatchCover;
  // The box the match is built in (game/match_stage.ts), turned with it on
  // a phone held upright: a host's own bar over the match (the replay's,
  // the coach's) goes in here so it turns too.
  readonly stage: HTMLElement;
  // The match's first frame on the canvas (Renderer.drawn): a card in front
  // of the match waits for it (game/first_frame.ts).
  readonly drawn: Promise<void>;
  // Same-page teardown: render loop, input, HUD, minimap, GL, music. The
  // menu returns on the same document; nothing may keep running behind it.
  dispose(): void;
}

const HOVER_CHECK_MS = 40;

export function startPresentation(
  container: HTMLElement,
  world: IWorld,
  selfId: number,
  startTeam: TeamId,
  onExit: (action: PostMatchAction) => void,
  options: {
    terrain: RenderTerrain;
    onRenderer?: (renderer: Renderer) => void;
    fullscreen?: boolean;
    // No account behind this match: a Guest's (ADR 0024) or a visitor's
    // practice.
    guest?: boolean;
    // Which mode this match runs in, for the feedback box's context
    // (ui/feedback_box.ts). Practice unless the host says otherwise.
    mode?: 'practice' | 'online';
    // Who is in front of the screen, for the lane guidance (ui/lane_guide.ts;
    // ADR 0026): a person on the seat (the card, the minimap's lane, the
    // arrow), a coach whose bot plays it (the card and the lane, no walk,
    // no arrow), or a replay viewer (none of it).
    guide?: GuideMode;
    // A battle royale on the Wanderseed (ADR 0031), on this rule set: the
    // HUD draws the mode's layer and leaves out the shop, the gold, the
    // recall and the lanes.
    royale?: RoyaleVariant;
    // A Thornfray's game on it: the round the match opens on.
    fray?: FrayStart;
    previousScore?: number | null;
    // The Range (CONTEXT.md): the HUD calls no wave, lane or creature.
    range?: boolean;
    // The end screen's first button: Play again, or Back to the lobby when
    // the match's private lobby lives on (match_start.lobby, ADR 0036).
    again?: 'play' | 'lobby';
    // The match banks points on the ladder (match_start.scores, ADR 0027):
    // the end screen and the pause menu show where the player stands.
    scores?: boolean;
  },
): Presentation {
  // The viewer's side: it changes with their champion's in The Hunt
  // (onWorldTick), so whatever asks later asks this.
  let selfTeam = startTeam;
  const guide = options.guide ?? 'play';
  // Set by dispose(): an answer from the browser that comes after it is
  // for a match that is gone.
  let disposed = false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  // The match's stage (game/match_stage.ts): everything below is built in
  // it rather than in the page, so a phone held upright that the browser
  // will not turn gets all of it turned a quarter (game/rotated_view.ts).
  const stage = buildMatchStage(container, { coarsePointer });
  const renderer = new Renderer(stage.el, world, options.terrain);
  options.onRenderer?.(renderer);
  // The recorded bank decodes while the match loads, so the first swing
  // plays a recording rather than the synthesis.
  preloadSfx();
  renderer.followUnit(selfId);
  renderer.setViewerTeam(selfTeam);
  if (options.fray) renderer.setFrayGame(options.fray.g);
  renderer.domElement.style.cursor = defaultCursor();
  const hud = new Hud(
    stage.el,
    world,
    selfId,
    selfTeam,
    onExit,
    options.guest === true,
    options.mode ?? 'practice',
    guide,
    options.royale ?? null,
    options.range === true,
    options.again ?? 'play',
    options.scores === true,
    options.previousScore ?? null,
    options.fray ?? null,
  );
  // The thumb controls (CONTEXT.md: Thumb stick): a touchscreen playing
  // by the stick, which moves the minimap and the touch bar out of the
  // thumbs' way and hands the HUD's slots to the cast touch.
  const thumbControls = coarsePointer && getSettings().touchScheme === 'thumbs';
  // On the planet the minimap is a window of the renderer's chart around
  // the champion, heading up (render/planet_minimap.ts): its points go
  // back to the sphere before they become orders.
  const planetMap = renderer.planetMinimap();
  const fromMap = (p: Vec2): Vec2 => (planetMap ? planetMap.toSphere(p.x, p.z) : p);
  // The attack the player gave last (the attack button, a click or a tap on
  // an enemy), which the left thumb's stick keeps while it points that way
  // (thumb_stick.ts stickYields); every walk order lets it go.
  let attackHold: (AttackHold & { at: number }) | null = null;
  const minimap = new Minimap(
    stage.el,
    planetMap?.world ?? world,
    selfTeam,
    selfId,
    (m) => {
      const p = fromMap(m);
      pendingCast = null;
      attackHold = null;
      world.orderMove(selfId, p.x, p.z, p.y);
      renderer.flashMarker(p.x, p.z, undefined, p.y);
    },
    (m) => {
      const p = fromMap(m);
      renderer.lookAtPoint(p.x, p.z, p.y);
    },
    planetMap?.background ?? options.terrain.minimap,
    { corner: thumbControls ? 'top-right' : 'bottom-right' },
  );
  if (planetMap && options.fray) minimap.setOverlay(planetMap.overlay);
  // No edge panning while a modal is up or the cursor sits on the minimap
  // (its corner position would otherwise drag the camera while clicking it).
  renderer.setEdgePanGate(() => !hud.blocksCamera() && !minimap.hovered);

  // The phone turns itself for the match (game/orientation.ts): the lock
  // is granted to a fullscreen document, so it is asked for right after
  // the screen is taken, and again on the backstop below. A browser that
  // refuses (iOS has no lock) gets the stage turned inside the page
  // instead, or the HUD's line asking for a turn when the player chose it.
  const askLandscape = (): void => {
    void lockLandscape().then((locked) => {
      if (disposed) return;
      stage.setLandscapeLocked(locked);
      hud.setLandscapeLocked(locked);
    });
  };
  askLandscape();

  // Fullscreen backstop: the entry clicks (lock-in, start buttons) usually
  // took the screen already, but a match reached without one (auto-lock,
  // rejoin) grabs it on the first click inside, the earliest gesture a
  // browser accepts a fullscreen request from.
  const onFirstPointerDown = (): void => {
    if (options.fullscreen !== false) void requestGameFullscreen().then(askLandscape);
  };
  container.addEventListener('pointerdown', onFirstPointerDown, { once: true });
  // Fullscreen coming and going mid-match (game/fullscreen.ts). Taken: the
  // phone is asked to turn again, the lock being a fullscreen document's.
  // Left (the browser's Esc, a phone's Back, the menu's button): the
  // browser gave the turn back with it, so the stage and the wall answer
  // for the phone again; the first click no longer takes the screen back,
  // the window being the player's choice; and the pause menu the Esc was
  // pressed for opens.
  const stopFullscreenWatch = watchFullscreen((fullscreen) => {
    if (fullscreen) {
      askLandscape();
      return;
    }
    container.removeEventListener('pointerdown', onFirstPointerDown);
    stage.setLandscapeLocked(false);
    hud.setLandscapeLocked(false);
    const cover = { pauseMenu: hud.covers().pauseMenu, ended: hud.endScreenUp() };
    if (pauseOnFullscreenExit({ ...cover, typing: hud.isChatOpen() })) inputHandlers.onToggleMenu();
  });

  let hooks: NetHooks = {};
  const showPing = (x: number, z: number, from: string, team: TeamId): void => {
    playSfx('ping');
    renderer.flashMarker(x, z, 0xffd94a);
    minimap.addPing(x, z);
    hud.pushChat(from, team, 'pinged the map');
  };

  const project = (x: number, y: number, z: number, groundY?: number) =>
    renderer.projectToScreen(x, y, z, groundY);
  // Ground distance, for the client's own gates: the plane's as it was,
  // the sphere's through geo.ts (ADR 0029).
  const groundDist = (a: Vec2, b: Vec2): number =>
    onSphere(a) && onSphere(b) ? dist(a, b) : Math.hypot(a.x - b.x, a.z - b.z);
  // A dev probe like the replay viewer's (src/main.ts __replay): the
  // browser e2e scripts read the champion's position off it, and whether
  // the stage is turned.
  const handle = { world, selfId, renderer, stage };
  const probe = window as unknown as { __match?: typeof handle };
  probe.__match = handle;

  // A ground-placed cast aimed beyond range walks into range first, then
  // fires at the EXACT aimed point, like the genre without quickcast. Any
  // other order cancels it. Client-side only: the sim contract (and the
  // bots) keep the instant clamped cast.
  let pendingCast: PendingCast | null = null;
  // The ability key currently held for aiming (range preview visible).
  let aimingKey: AbilityKey | null = null;
  // The target marker must let a spell through while aiming from any
  // input device. A two-step sigil can also own the armed slot.
  let armedTap: AbilityKey | 'D' | 'F' | null = null;
  const setAim = (key: AbilityKey | null): void => {
    aimingKey = key;
    hud.setArmedSlot(key ?? armedTap);
  };
  // A held key can outlast an entire pause. Disarm it and any queued
  // release immediately, even when practice won't tick until resume.
  const cancelCast = (): void => {
    pendingCast = null;
    touch.cancelCasts();
    if (aimingKey === null) return;
    setAim(null);
    renderer.hideAimPreview();
  };
  window.addEventListener('blur', cancelCast);
  const inputCovered = (): boolean =>
    hud.isChatOpen() || hud.covers().pauseMenu || hud.endScreenUp();

  // Why a spell with no rank did nothing: the deny sound and the line
  // (ui/unlearned_line.ts), in the words of the hands on the screen.
  const sayUnlearned = (u: Readonly<Unit>, key: AbilityKey, name: string): void => {
    playSfx('deny');
    hud.toast(unlearnedLine(name, key, u.level, coarsePointer, u.skillPoints));
  };
  // The level-up command, whoever asks for it (Alt+key, a tap on a spell
  // not learned yet): the one the slot's + sends, recorded and replayed
  // like any command, with a sound that says whether it took.
  const learnAbility = (key: AbilityKey): boolean => {
    const took = world.levelAbility(selfId, key);
    playSfx(took ? 'buy' : 'deny');
    return took;
  };
  // A spell not learned yet, pressed on its slot (a finger in either touch
  // scheme, or a click): learned while a skill point waits for it, refused
  // with the line otherwise (ui/slot_tap.ts). True when the press went to
  // the spell's rank, so it arms and casts nothing.
  const pressUnlearned = (key: AbilityKey): boolean => {
    const u = world.units.get(selfId);
    const def = u?.championId ? world.championDef(u.championId) : null;
    const ab = def?.abilities[key];
    if (!u || !ab) return false;
    const tap = slotTap(u, key);
    if (tap === 'cast') return false;
    if (tap === 'learn') learnAbility(key);
    else sayUnlearned(u, key, ab.name);
    return true;
  };

  // Where the own champion is drawn: ahead of its snapshots online, by the
  // orders on their way (src/net/self_predict.ts), else where the world has
  // it. An order built around the champion starts from there, so it lands
  // around the champion the player sees.
  const selfAt = (u: { pos: Vec2 }): Vec2 => renderer.selfDrawnAt() ?? u.pos;

  // Client-side cast gate: the sim (or server) still decides, but the player
  // hears and reads WHY nothing happened instead of pressing a dead key.
  const tryCast = (key: AbilityKey, aim: Vec2, buffered = false): void => {
    pendingCast = null;
    const u = world.units.get(selfId);
    const def = u?.championId ? world.championDef(u.championId) : null;
    const ab = def?.abilities[key];
    const recast = u && activeRecast(u, key, world.time);
    if (!u || u.dead || !ab || world.winner !== null || inputCovered()) return;
    const wait = castWait(u, ab, key, world.time, !!recast, world.selfDashEnd);
    if (wait.ready > world.time) {
      if (!buffered && !recast && effectiveRank(u, key) > 0) {
        pendingCast = bufferCast(key, aim, world.time, wait.ready, performance.now());
        if (pendingCast) {
          hud.castPulse(key, 'queued');
          return;
        }
      }
      hud.castPulse(key, 'denied');
      if (wait.reason !== 'Cooldown') hud.toast(wait.reason, 750);
      playSfx('deny');
      return;
    }
    if (!recast) {
      if (effectiveRank(u, key) <= 0) {
        sayUnlearned(u, key, ab.name);
        return;
      }
      if (missingAlly(world, u, ab, aim)) {
        hud.castPulse(key, 'denied');
        hud.toast(`${ab.name} needs a nearby ally. Aim at a teammate.`, 1400);
        playSfx('deny');
        return;
      }
      if (u.mana < ab.manaCost) {
        hud.castPulse(key, 'denied');
        playSfx('deny');
        hud.toast(`Not enough mana: ${ab.name} costs ${ab.manaCost}.`);
        hud.flashMana();
        return;
      }
      // A flight across a ledge or a wall is refused by the sim before
      // anything is paid: say so rather than send a press that goes nowhere.
      if (world.flightRefused?.(selfId, key, aim)) {
        hud.castPulse(key, 'denied');
        playSfx('deny');
        hud.toast(blockedFlightLine(ab.name));
        return;
      }
      if (ab.spec.kind === 'zone' || ab.spec.kind === 'wall') {
        const at = selfAt(u);
        const d = groundDist(at, aim);
        if (d > ab.castRange) {
          pendingCast = { kind: 'walk', key, aim: copy(aim) };
          attackHold = null;
          world.orderMove(selfId, aim.x, aim.z, aim.y);
          renderer.flashMarker(aim.x, aim.z, 0x6ac9e8, aim.y);
          return;
        }
      }
    }
    const ok = world.castAbility(selfId, key, aim);
    hud.castPulse(key, ok ? 'sent' : 'denied');
    // The sim can still refuse (decision budget, stun): that denial must be
    // audible, never a silently dead key.
    if (!ok) playSfx('deny');
    // Your own casts sound like THEIR school (or the creator's pick), not
    // the shared whoosh.
    if (ok)
      playCastSfx(
        recast && ab.recast && 'returnBlink' in ab.recast
          ? u.championId === 'fenn'
            ? 'shroud'
            : 'blink'
          : castSoundOf(ab, `${u.championId}_${key}`),
      );
    // Instant abilities spawn no projectile or zone: flash their shape in
    // the ability's school color so the cast visibly happened.
    if (
      ok &&
      !recast &&
      u.championId !== 'fenn' &&
      u.championId !== 'ashvyn' &&
      ['cone', 'burst', 'dash', 'enemy_target', 'self_or_ally'].includes(ab.spec.kind)
    ) {
      const spec = ab.spec as { radius?: number; range?: number; halfAngle?: number };
      renderer.spawnCastFx(
        {
          castRange: ab.castRange,
          kind: ab.spec.kind,
          radius: spec.radius,
          range: spec.range,
          halfAngle: spec.halfAngle,
        },
        paintOf(u.championId, u.skin)?.hex(schoolColorOf(ab.spec).main) ??
          schoolColorOf(ab.spec).main,
        { ...selfAt(u) },
        aim,
      );
    }
  };

  // Release a short buffered tap or a ground cast that just entered range.
  const stepPendingCast = (): void => {
    if (!pendingCast) return;
    const u = world.units.get(selfId);
    const def = u?.championId ? world.championDef(u.championId) : null;
    const ab = def?.abilities[pendingCast.key];
    if (!u || u.dead || !ab || world.winner !== null || inputCovered()) {
      pendingCast = null;
      return;
    }
    if (pendingCast.kind === 'buffer') {
      const { ready } = castWait(u, ab, pendingCast.key, world.time, false, world.selfDashEnd);
      const step = bufferedStep(pendingCast, world.time, performance.now(), ready);
      if (step === 'cancel') pendingCast = null;
      else if (step === 'fire') tryCast(pendingCast.key, pendingCast.aim, true);
      return;
    }
    const at = selfAt(u);
    const d = groundDist(at, pendingCast.aim);
    if (d <= ab.castRange * 0.98) {
      const queued = pendingCast;
      pendingCast = null;
      tryCast(queued.key, queued.aim);
      // Stop like the genre does: the walk was for the cast, not a move.
      world.orderMove(selfId, at.x, at.z, at.y);
    }
  };

  let lastHoverAt = 0;
  // One handlers object for every input source: mouse and keyboard
  // (setupInput), fingers (setupTouchControls), and the touch bar.
  // The last order the left thumb's stick gave (thumb_stick.ts), for the
  // resend rule; null while the thumb rests.
  let stickOrder: StickOrder | null = null;
  // Where the stick points, for a quick cast with no target in range.
  const stickFacing = (): Vec2 | null =>
    stickOrder ? copy({ x: stickOrder.x, z: stickOrder.z, y: stickOrder.y }) : null;
  // The way to the held attack's target from the champion, while the
  // target is there to attack: alive, in sight and targetable (an
  // untargetable target ends the attack in the sim).
  const toHeldTarget = (from: Vec2): Vec2 | null => {
    if (attackHold === null) return null;
    const target = world.units.get(attackHold.targetId);
    if (!target || target.dead || !world.isVisible(selfTeam, target.id)) return null;
    if (!targetable(target, world.time)) return null;
    return dirTo(from, target.pos);
  };
  // How far a sigil reaches (Riftstep's dash).
  const SIGIL_REACH = 5.5;
  // The click that orders: an attack on the enemy under the cursor, else a
  // walk to the ground point. The right click's, and the left click's too
  // unless the player turned that off (onLeftClick below).
  // How to walk, for a player pressing W A S D who never clicked to.
  const walkHint = new WalkHint();
  // The arrow keys' walk (key_walk.ts), stepped every frame.
  const keyWalk = new KeyWalk();
  const stepKeyWalk = (nowS: number): void => {
    if (inputCovered()) {
      keyWalk.releaseAll();
      cancelCast();
    }
    const step = keyWalk.step(nowS);
    if (!step) return;
    const me = world.units.get(selfId);
    if (!me || me.dead) return;
    if (pendingCast?.kind === 'walk') pendingCast = null;
    attackHold = null;
    if (step.kind === 'stop') {
      // Let go beside a cache, the walk ends in its reach (cache_pick.ts).
      const to = haltGoal(me.pos, world.royaleView?.()?.caches);
      if (to) world.orderMove(selfId, to.x, to.z, to.y);
      else world.orderStop(selfId);
      return;
    }
    walkHint.clickOrdered();
    hud.movedOnMap();
    const at = selfAt(me);
    const feet = project(at.x, 0, at.z, at.y);
    const aim = feet ? keyWalkAim(feet, step.dir) : null;
    const p = aim ? renderer.groundPointAt(aim.x, aim.y) : null;
    if (p) world.orderMove(selfId, p.x, p.z, p.y);
  };
  const attackUnit = (id: number): void => {
    pendingCast = null;
    world.orderAttack(selfId, id);
    attackHold = { targetId: id, at: world.time };
    renderer.setAttackTarget(id);
    hud.setTarget(id);
  };
  // A fresh press on a HUD destination or opponent replaces the current
  // walk. Releasing the old key or thumb must not stop that order.
  const replaceWalk = (): void => {
    keyWalk.supersede();
    touch.cancelWalk();
    stickOrder = null;
  };
  if (options.royale && guide === 'play')
    hud.setFoeAttack((id) => {
      const u = world.units.get(selfId);
      if (!u || u.dead || inputCovered() || world.winner !== null || !availableFoe(world, u, id))
        return;
      cancelCast();
      replaceWalk();
      walkHint.clickOrdered();
      attackUnit(id);
    });
  const clickOrder = (p: Vec2, sx: number, sy: number): void => {
    // A right-click cancels the aim and still orders a move or attack.
    cancelCast();
    walkHint.clickOrdered();
    // The opening shop steps aside for an order on the map (ui/hud.ts).
    hud.movedOnMap();
    const enemy =
      pickEnemyOnScreen(world, selfTeam, sx, sy, project) ?? pickEnemyAt(world, p, selfTeam);
    if (enemy) {
      attackUnit(enemy.id);
    } else {
      attackHold = null;
      // A move order drops the attack reticle but keeps the SELECTION
      // frame, like the genre; left-click on ground clears that. Touch
      // has no left-click, so there a ground tap clears the frame too,
      // or a tapped target would cover the top of the screen forever.
      // A walk onto or beside a cache ends in its reach (cache_pick.ts).
      const to = walkGoal(p, world.royaleView?.()?.caches);
      world.orderMove(selfId, to.x, to.z, to.y);
      renderer.setAttackTarget(null);
      renderer.flashMarker(to.x, to.z, undefined, to.y);
      if (coarsePointer) hud.setTarget(null);
    }
  };
  // A local Stop, move or switch can precede its authoritative snapshot.
  // Only keep a completed combo's aim while both still hold that foe.
  const thumbMark = (u: Readonly<Unit>, at: Vec2, move: 'q' | 'strike', reach: number) => {
    // Keep an explicitly selected duel opponent even after the opening
    // guide ends. A shared point alone never chooses a target.
    const rival = world.royaleView?.()?.rally;
    if (
      typeof rival === 'object' &&
      rival.until > world.time &&
      rival.rival !== undefined &&
      attackHold?.targetId === rival.rival &&
      !u.dead &&
      availableFoe(world, u, rival.rival)
    ) {
      const target = world.units.get(rival.rival)!;
      if (groundDist(at, target.pos) <= reach) return target;
    }
    const frame = hud.openingFrame;
    if (frame?.follow && attackHold?.targetId !== frame.targetId) return null;
    // Prefer a new manual selection until the next snapshot. An old stick
    // hold must not reclaim a target that went into fog and returned.
    const selected = attackHold?.at === world.time ? attackHold.targetId : undefined;
    return openingTap(world, u, at, frame, move, reach, selected);
  };
  const inputHandlers: InputHandlers = {
    onRightClick: (p: Vec2, sx, sy) => clickOrder(p, sx, sy),
    // The left thumb's stick (thumb_stick.ts): a direction while it
    // steers, null when it rests or lifts. A direction becomes a move
    // order a few meters ahead, resent as the thumb turns and on a
    // keep-alive, so the champion never arrives and stops between two. A
    // rest orders a move to where the champion stands, which halts it
    // without a stop order's hold, so idle defense keeps answering. The
    // stick drops the attack reticle, like a walk order does, and brings
    // the camera back onto the champion after a look at the minimap. An
    // attack given meanwhile is kept while the thumb points toward or
    // sideways of its target: nothing is sent, and a lifted thumb halts
    // nothing. Pointed away, the attack is let go and the walk goes at once.
    onThumbMove: (dir) => {
      const self = world.units.get(selfId);
      if (!self) return;
      // From where the champion is drawn, so the thumb's stop is where
      // the player sees it and its lead is ahead of it.
      const at = selfAt(self);
      const toTarget = toHeldTarget(at);
      if (dir === null) {
        if (stickOrder === null) return;
        stickOrder = null;
        if (toTarget !== null) return;
        // A rest beside a cache ends in its reach (cache_pick.ts).
        const to = walkGoal(at, world.royaleView?.()?.caches);
        world.orderMove(selfId, to.x, to.z, to.y);
        return;
      }
      if (stickYields(attackHold, dir, toTarget)) return;
      if (attackHold !== null) {
        attackHold = null;
        stickOrder = null;
      }
      const now = performance.now();
      if (!shouldResend(stickOrder, dir, now)) return;
      if (pendingCast?.kind === 'walk') pendingCast = null;
      stickOrder = dir.y === undefined ? { x: dir.x, z: dir.z, at: now } : { ...dir, at: now };
      const p = leadPoint(at, dir, STICK_LEAD_M, world.map.size);
      world.orderMove(selfId, p.x, p.z, p.y);
      renderer.setAttackTarget(null);
      renderer.recenterCamera();
    },
    // The right thumb on a slot (thumb_cast.ts). A slide aims: the preview
    // comes up as for a held key and follows a point along the slide's
    // direction, as far along the range as the slide is long. The press
    // then ends as a quick tap (the nearest enemy in range, else ahead
    // along the stick, else the feet), an aimed cast, or a cancel.
    onThumbAim: (key, dir, k) => {
      const u = world.units.get(selfId);
      const def = u?.championId ? world.championDef(u.championId) : null;
      const ab = def?.abilities[key];
      if (!u || !ab) return;
      // A spell not learned yet has nothing to aim: its press is spent on
      // the rank when it ends (onThumbCast).
      if (slotTap(u, key) !== 'cast') return;
      if (aimingKey !== key) inputHandlers.onCast(key, { x: 0, z: 0 });
      const at = selfAt(u);
      renderer.setAimWorld(dir ? aimedPoint(at, dir, k, ab.castRange) : copy(at));
    },
    onThumbCast: (key, press, slide) => {
      const u = world.units.get(selfId);
      const def = u?.championId ? world.championDef(u.championId) : null;
      const ab = def?.abilities[key];
      if (!u || !ab) return;
      if (press !== 'cancel' && pressUnlearned(key)) return;
      if (press === 'tap') {
        if (aimingKey === key) inputHandlers.onAimEnd(key, null);
        const at = selfAt(u);
        const marked = key === 'Q' ? thumbMark(u, at, 'q', ab.castRange) : null;
        const target = thumbAbilityTarget(world, u, at, key, ab, marked);
        tryCast(key, quickPoint(at, target, stickFacing(), ab.castRange));
        return;
      }
      const aim =
        press === 'aimed' && slide ? aimedPoint(selfAt(u), slide.dir, slide.k, ab.castRange) : null;
      if (aimingKey === key) inputHandlers.onAimEnd(key, aim);
      else if (aim) tryCast(key, aim);
    },
    onThumbSigil: (slot, press, dir, k) => {
      const u = world.units.get(selfId);
      if (!u || press === 'cancel') return;
      const at = selfAt(u);
      const target = press === 'tap' ? nearestEnemy(world, selfTeam, at, SIGIL_REACH) : null;
      const aim =
        press === 'aimed' && dir
          ? aimedPoint(at, dir, k, SIGIL_REACH)
          : quickPoint(at, target?.pos ?? null, stickFacing(), SIGIL_REACH);
      inputHandlers.onCastSigil(slot, aim);
    },
    // The attack button: the nearest enemy in reach, champions first, or
    // an attack-move a step ahead when nobody is.
    onThumbAttack: () => {
      const u = world.units.get(selfId);
      if (!u) return;
      const at = selfAt(u);
      const target =
        thumbMark(u, at, 'strike', ATTACK_REACH) ?? nearestEnemy(world, selfTeam, at, ATTACK_REACH);
      if (target) {
        attackUnit(target.id);
        return;
      }
      const f = stickFacing();
      inputHandlers.onAttackMove(f ? aimedPoint(at, f, 1, 3) : copy(at));
    },
    onLeftClick: (sx, sy) => {
      // MOBA-style selection: any visible unit shows its frame with exact
      // health; clicking empty ground clears it (an attack order still
      // repopulates it).
      const unit = pickUnitOnScreen(world, selfTeam, sx, sy, project);
      hud.setTarget(unit?.id ?? null);
      // And, unless the player turned it off, the right click's order too
      // (settings.ts leftClickMoves): a trackpad clicks left. Never while a
      // cast is being aimed, whose release is what casts it.
      if (aimingKey !== null || !getSettings().leftClickMoves) return;
      const p = renderer.groundPointAt(sx, sy);
      if (p) clickOrder(p, sx, sy);
    },
    onHover: (sx, sy) => {
      const now = performance.now();
      if (now - lastHoverAt < HOVER_CHECK_MS) return;
      lastHoverAt = now;
      const enemy = pickEnemyOnScreen(world, selfTeam, sx, sy, project);
      renderer.setHoverTarget(enemy?.id ?? null);
      // A drawn sword over anything attackable, the painted dart otherwise
      // (playtest round 2: the browser crosshair read as a debug build).
      renderer.domElement.style.cursor = enemy ? attackCursor() : defaultCursor();
    },
    onCast: (key, _aim) => {
      pendingCast = null;
      // Aim-then-cast: the press only raises the preview; the cast fires on
      // release, at wherever the cursor stands THEN. A quick tap still
      // casts almost instantly; right-click cancels the aim.
      const u = world.units.get(selfId);
      const def = u?.championId ? world.championDef(u.championId) : null;
      const ab = def?.abilities[key];
      // A spell not learned yet, its key pressed while a skill point waits
      // for it: the press learns it, as a tap on its slot does
      // (ui/slot_tap.ts), and the next press casts. It used to raise an aim
      // for a cast the sim refuses.
      if (u && ab && slotTap(u, key) === 'learn') {
        if (learnAbility(key)) hud.toast(learnedLine(ab.name, key));
        return;
      }
      if (u && !u.dead && ab) {
        setAim(key);
        // A recast returns to a fixed point or the sworn target. Keep the
        // normal release/cancel input without showing the first cast's aim.
        if (activeRecast(u, key, world.time)) {
          renderer.hideAimPreview();
          return;
        }
        const live = specForRank(ab, effectiveRank(u, key));
        const spec = live as {
          radius?: number;
          range?: number;
          halfAngle?: number;
          length?: number;
        };
        renderer.showAimPreview({
          castRange: ab.castRange,
          kind: live.kind,
          focus: aimFocus(live),
          // A champion-targeted cast reaches whoever stands nearest the aim
          // within its search radius: that circle rides the cursor.
          radius: live.kind === 'champion_target' ? live.searchRadius : spec.radius,
          range: spec.range,
          halfAngle: spec.halfAngle,
          length: spec.length,
          // Red while a flight's line is blocked where it is aimed.
          refused:
            live.kind === 'dash' && live.toAlly
              ? (aim) => missingAlly(world, u, ab, aim)
              : blockedAimCheck(world, selfId, key, live.kind),
        });
      }
    },
    onAimEnd: (key, aim) => {
      if (aimingKey !== key) return;
      setAim(null);
      renderer.hideAimPreview();
      if (aim) tryCast(key, aim);
    },
    onLevelAbility: (key) => learnAbility(key),
    onCastSigil: (slot, aim) => {
      pendingCast = null;
      const u = world.units.get(selfId);
      if (u && (u.sigilCooldowns[slot] ?? 0) > world.time) {
        playSfx('deny');
        return;
      }
      world.castSigil(selfId, slot, aim);
    },
    onAttackMove: (p) => {
      pendingCast = null;
      attackHold = null;
      // An attack-move beside a cache ends in its reach, as a walk does.
      const aim = walkGoal(p, world.royaleView?.()?.caches);
      world.orderAttackMove(selfId, aim.x, aim.z, aim.y);
      renderer.flashMarker(aim.x, aim.z, 0xffa53e, aim.y);
    },
    onRecall: () => {
      // No recall in a battle royale (ADR 0031): B is no key there.
      if (options.royale) return;
      pendingCast = null;
      world.startRecall(selfId);
    },
    onStop: () => {
      cancelCast();
      attackHold = null;
      renderer.setAttackTarget(null);
      // A halt beside a cache ends in its reach, where standing opens it.
      const me = world.units.get(selfId);
      const to = me && !me.dead ? haltGoal(me.pos, world.royaleView?.()?.caches) : null;
      if (to) world.orderMove(selfId, to.x, to.z, to.y);
      else world.orderStop(selfId);
    },
    onWalkKey: (key, down) => {
      if (key === null) keyWalk.releaseAll();
      else if (down) keyWalk.press(key);
      else keyWalk.release(key);
      stepKeyWalk(performance.now() / 1000);
    },
    onKey: (lower) => {
      if (walkHint.key(lower, performance.now() / 1000)) {
        hud.toast(walkHintLine(getSettings().leftClickMoves), WALK_HINT_HOLD_MS);
      }
    },
    onRecenterCamera: () => renderer.recenterCamera(),
    onToggleShop: () => hud.toggleShop(),
    onToggleScoreboard: () => hud.toggleScoreboard(),
    onToggleMenu: () => {
      cancelCast();
      hud.toggleEscapeMenu();
    },
    onOpenChat: () => {
      cancelCast();
      hud.openChat();
    },
    onPing: (aim) => {
      if (hooks.sendPing) hooks.sendPing(aim.x, aim.z);
      else showPing(aim.x, aim.z, 'You', selfTeam);
    },
    // A battle royale's Graft card, by its key (1, 2, 3).
    onPickCard: (card) => hud.pickGraft(card),
    onDrinkSlot: (slot) => hud.drinkSlot(slot),
    isTyping: () => hud.isChatOpen(),
    // The pause menu's keyboard, and an end screen's (game/menu_keys.ts).
    isMenuOpen: () => hud.covers().pauseMenu || hud.endScreenUp(),
  };
  // A coach seat casts nothing (game/seat_casts.ts): its keys and the
  // thumbs' slots raise no aim and sound no denial.
  const seatHandlers = seatCasts(guide) ? inputHandlers : withoutCasts(inputHandlers);
  const teardownInput = setupInput(renderer, seatHandlers);
  // In fullscreen the mouse stays on the game (cursor_lock.ts): a second
  // monitor beside it must not take a click mid-fight. It is let go while
  // the pause menu or the end screen stands (their sliders and lists want
  // the browser's own pointer), read every frame below; a replay has no
  // fight, and its scrub slider and draggable bar want that pointer too.
  const cursorLock = coarsePointer || guide === 'watch' ? null : installCursorLock(container);

  // Touch: the same handlers behind finger gestures (tap to move or attack,
  // two-step casts armed by tapping HUD slots). The gesture listeners are
  // inert without a touchscreen; the button bar for key-only orders builds
  // on coarse-pointer devices only.
  // A phone's stick is drawn only where there is a thumb to hold it, on
  // the match's stage (turned for an upright iPhone, match_stage.ts). A
  // newcomer's first matches with it show the Move ring too, counted on
  // this device (game/move_ring.ts).
  const shownIn = getSettings().moveRingMatches;
  const moveRing = moveRingWanted(thumbControls, guide === 'play', shownIn);
  if (moveRing) updateSettings({ moveRingMatches: shownIn + 1 });
  const stickView = coarsePointer ? buildThumbStickView(stage.el, { moveRing }) : null;
  const touch = setupTouchControls(renderer, seatHandlers, {
    onArmedChange: (label) => {
      armedTap = label;
      hud.setArmedSlot(aimingKey ?? label);
    },
    scheme: () => getSettings().touchScheme,
    ...(stickView ? { stick: stickView } : {}),
  });
  hud.setCastTaps({
    // A spell not learned yet is learned (or refused) by its tap rather
    // than armed for a cast the sim would refuse.
    ability: (key) => {
      if (!pressUnlearned(key)) touch.armAbility(key);
    },
    // A sigil with nothing to aim answers its tap at once.
    sigil: (slot) => {
      const u = world.units.get(selfId);
      if (u && SIGILS[u.sigils[slot] ?? '']?.castRange === 0) {
        touch.castSigil(slot, selfAt(u));
      } else touch.armSigil(slot);
    },
  });
  // A mouse casts by the keys; its click on a slot answers only for a
  // spell not learned yet, the way a finger's tap does.
  hud.setSlotClick((key) => {
    pressUnlearned(key);
  });
  // Lane and meeting buttons give one ordinary move order.
  hud.setLaneWalk((p) => {
    if (inputCovered() || world.winner !== null || world.units.get(selfId)?.dead) return;
    cancelCast();
    if (options.royale) replaceWalk();
    attackHold = null;
    world.orderMove(selfId, p.x, p.z, p.y);
    renderer.setAttackTarget(null);
    renderer.flashMarker(p.x, p.z, undefined, p.y);
  });
  // The recall key on the bar: the recall B gives.
  hud.setUnitEye((id) => {
    const at = world.units.get(id)?.pos;
    if (!at) return null;
    const feet = project(at.x, 0, at.z, at.y);
    const head = project(at.x, renderer.overheadTop(id) ?? ARROW_HEAD_M, at.z, at.y);
    return feet && head ? { feet, head } : null;
  });
  hud.setRecall(() => inputHandlers.onRecall());
  // The arrow toward the lane, for a person on the seat only; a battle
  // royale has no lanes.
  const laneArrow = guide === 'play' && !options.royale ? new LaneArrow(stage.el) : null;
  const arrowHalf = laneArrowHalf();
  if (thumbControls) hud.setCastTouch(touch.castTouch);
  const touchBar = coarsePointer
    ? buildTouchBar(
        stage.el,
        {
          // No shop and no recall in a battle royale (ADR 0031). A coach
          // seat keeps Recall (its bot's Back order) and leaves the shop
          // and the drink to the bot (ui/coach_bar.ts seatShops).
          ...(options.royale ? {} : { onRecall: () => inputHandlers.onRecall() }),
          ...(options.royale || !seatShops(guide)
            ? {}
            : {
                onToggleShop: () => inputHandlers.onToggleShop(),
                onDrink: () => {
                  const me = world.units.get(selfId);
                  if (me) hud.drinkSlot(draughtSlot(me.items));
                },
              }),
          onToggleMenu: () => inputHandlers.onToggleMenu(),
          onRecenterCamera: () => inputHandlers.onRecenterCamera(),
        },
        { side: thumbControls ? 'left' : 'right' },
      )
    : null;

  startMusic();

  // The Death beat in Respawn (game/death_beat.ts): while the champion
  // waits to come back, the camera is on whoever took it down when the
  // mirror knows where they stand, and back on the champion at the return.
  // One life in Crews (game/crew_watch.ts): a champion out for good
  // watches a crewmate standing; in Solo there is none and it never moves.
  // Out for a Thornfray's round, it watches the champion the server names,
  // with that one's sight.
  const beat = options.royale === 'respawn' ? new BeatCamera(world, renderer, selfId) : null;
  const crewCam =
    options.royale === 'one_life'
      ? new CrewCamera(world, renderer, selfId, selfTeam, (id) => {
          renderer.setSightOf(id);
          minimap.setSightOf(id);
        })
      : null;

  // The world's last two states are eased between over the match time
  // apart (game/tick_ease.ts): one tick, or more on a paced connection.
  const ease = new TickEase();
  const duel = new DuelFeedback();
  let wardenWasUp = false;
  const ringWasUp = new Map<string, boolean>();
  // The champion's last two positions, for the arrow to ride between ticks
  // as the renderer's model does.
  let selfPrev: Vec2 | null = null;
  let selfCurr: Vec2 | null = null;
  // The HUD and the minimap repaint from the world as it stands: once a
  // tick, or once a picture on a page that draws slower than the world
  // ticks (game/once_per_frame.ts).
  const repaint = new OncePerFrame(() => {
    hud.update();
    minimap.setLaneGuide(hud.laneGuide());
    minimap.update(renderer.minimapView(selfId));
  });
  const onWorldTick = (notes?: WorldNotes): void => {
    ease.tick(world.time, performance.now());
    const me = world.units.get(selfId);
    // The Hunt changes sides as the giant falls: the colors, what a click or
    // a thumb means and what the bars say follow at once, and an attack on
    // someone who is now a friend is let go.
    if (options.fray && me && me.team !== selfTeam) {
      selfTeam = me.team;
      renderer.setViewerTeam(selfTeam);
      minimap.setViewerTeam(selfTeam);
      hud.setViewerTeam(selfTeam);
      attackHold = null;
      renderer.setAttackTarget(null);
      renderer.setHoverTarget(null);
    }
    // A death ends the attack in the sim: the stick keeps nothing after it.
    if (!me || me.dead || world.winner !== null) {
      attackHold = null;
      cancelCast();
    }
    selfPrev = selfCurr;
    selfCurr = me ? copy(me.pos) : null;
    touchBar?.setDrink(drinkButton(me, world.time));
    touchBar?.setShopCall(hud.shopCalling());
    stepPendingCast();
    // Warden spawn: ping its pit on the minimap and flash the ground so
    // nobody misses it (the HUD adds the announcement and the voice).
    const wardenUp = world.objectiveSpawnAt() === null;
    if (wardenUp && !wardenWasUp) {
      const warden = [...world.units.values()].find((u) => u.kind === 'warden');
      if (warden) {
        minimap.addPing(warden.pos.x, warden.pos.z);
        renderer.flashMarker(warden.pos.x, warden.pos.z, 0xb06ae8);
      }
    }
    wardenWasUp = wardenUp;
    // A ring creature rises: the same ping and flash, in its aspect's color.
    for (const clock of world.ringClocks()) {
      const up = clock.unitId !== null;
      if (up && ringWasUp.get(clock.ring) === false) {
        minimap.addPing(clock.x, clock.z);
        renderer.flashMarker(clock.x, clock.z, aspectColor(clock.aspect, clock.ascendant).hex);
      }
      ringWasUp.set(clock.ring, up);
    }
    renderer.onSimTick(ease.gapS);
    const opening =
      options.royale === 'respawn' && !options.fray && guide === 'play'
        ? hud.stepOpening(notes?.hits ?? [], notes?.kills ?? [])
        : null;
    repaint.tick();
    if (notes) {
      if (guide === 'play' && me) {
        const kill = notes.kills.find(
          (k) =>
            k.killerId === selfId &&
            k.unitId !== selfId &&
            (k.n !== undefined ||
              world.units.get(k.unitId)?.kind === 'champion' ||
              world.scoreboard().some((row) => row.unitId === k.unitId)),
        );
        const call = duel.step(
          world.time,
          me.dead,
          notes.combat ?? [],
          kill?.unitId ?? null,
          opening,
        );
        if (call?.follow && canFollow(me, call.follow, world.time)) {
          hud.castPulse(call.follow, 'ready');
          call.text = call.follow === 'W' ? 'Pinned · W primes Twinshot' : 'Wall stun · Q to Slam';
        }
        if (notes.combat?.some((n) => n.e === 'contact' && n.cue === 'reset'))
          hud.castPulse('Q', 'ready');
        if (call) renderer.confirmContact(call.style, call.targetId, me.championId);
        if (!options.fray) hud.combatFeedback(call, duel.recap);
      }
      if (notes.kills.length > 0) hud.pushKills(notes.kills);
      if (notes.royale) hud.onRoyaleNotes(notes.royale);
      if (
        notes.golds.length > 0 ||
        notes.casts.length > 0 ||
        notes.hits.length > 0 ||
        notes.attacks.length > 0 ||
        (notes.aims?.length ?? 0) > 0 ||
        (notes.crescentShots?.length ?? 0) > 0 ||
        (notes.voidmaulSlams?.length ?? 0) > 0 ||
        (notes.swaps?.length ?? 0) > 0 ||
        (notes.misses?.length ?? 0) > 0
      )
        renderer.onCombatNotes(notes);
    }
    beat?.tick(notes?.kills ?? []);
    crewCam?.tick();
    if (world.winner !== null) stopMusic();
  };

  // The arrow each frame: from the champion (between its last two ticks)
  // toward the lane's target, hidden once the player is there, while the
  // target stands in view close by, and under a modal.
  const ARROW_LIFT = 0.3;
  const placeArrow = (alpha: number): void => {
    if (!laneArrow) return;
    const lane = hud.laneGuide();
    const me = world.units.get(selfId);
    const from = selfPrev ?? selfCurr;
    // Where the champion is drawn: ahead of its snapshots online
    // (src/net/self_predict.ts), between its last two otherwise.
    const drawn = renderer.selfDrawnAt();
    const self =
      me && !me.dead && from && selfCurr
        ? (drawn ?? {
            x: from.x + (selfCurr.x - from.x) * alpha,
            z: from.z + (selfCurr.z - from.z) * alpha,
          })
        : null;
    const target = lane?.target ?? null;
    // Nothing projected once it has nothing to show (the common case).
    if (
      !self ||
      !target ||
      world.winner !== null ||
      hud.blocksCamera() ||
      !arrowWanted(guide, lane, self, false)
    ) {
      laneArrow.place(null);
      return;
    }
    const shown = renderer.projectToScreen(target.x, ARROW_LIFT, target.z);
    const view = stageSizeOf(stage.el);
    const lead = arrowWanted(guide, lane, self, onScreen(shown, view))
      ? leadToward(self, target)
      : null;
    const feet = lead ? renderer.projectToScreen(self.x, ARROW_LIFT, self.z) : null;
    const top = renderer.overheadTop(selfId) ?? ARROW_HEAD_M;
    const head = feet ? renderer.projectToScreen(self.x, top, self.z) : null;
    const ahead = lead && head ? renderer.projectToScreen(lead.x, ARROW_LIFT, lead.z) : null;
    const edge = head
      ? renderer.projectToScreen(self.x + plateHalfWidth(view.height), top, self.z)
      : null;
    const at =
      feet && head && ahead && edge ? arrowPlace(feet, head, ahead, edge.x - head.x) : null;
    laneArrow.place(at ? clearOfCard(at, hud.laneCardRect(), arrowHalf) : null);
  };

  let rafId = 0;
  function frame(now: number): void {
    if (disposed) return;
    const alpha = ease.alpha(now);
    repaint.frame();
    renderer.render(alpha, now, pageYield.draws(now));
    placeArrow(alpha);
    if (options.fray) hud.drawn();
    stepKeyWalk(now / 1000);
    cursorLock?.setFree(hud.covers().pauseMenu || hud.endScreenUp());
    rafId = requestAnimationFrame(frame);
  }
  rafId = requestAnimationFrame(frame);
  let afkTitleTimer = 0;

  return {
    onWorldTick,
    pushChat: (from, team, text) => hud.pushChat(from, team, text),
    pushSeatLine: (line) => hud.pushSeatLine(line),
    showPing,
    warnIdle: (seconds) => {
      hud.toast(afkWarnLine(seconds), seconds * 1000, true);
      document.title = afkTitle(document.title, true);
      window.clearTimeout(afkTitleTimer);
      afkTitleTimer = window.setTimeout(() => {
        document.title = afkTitle(document.title, false);
      }, seconds * 1000);
    },
    keepIdleSeat: () => {
      hud.toast(AFK_KEPT_LINE, undefined, true);
      window.clearTimeout(afkTitleTimer);
      document.title = afkTitle(document.title, false);
    },
    setNetHooks: (h) => {
      hooks = h;
      hud.setNetHooks(h);
    },
    setMatchResult: (rated, delta, rating, queue, way) =>
      hud.setMatchResult(rated, delta, rating, queue, way),
    showPoints: (delta, total, reason, soloCrest) =>
      hud.showPoints(delta, total, reason, soloCrest),
    restorePoints: (points) => hud.restorePoints(points),
    showRoyaleResult: (result, together) => hud.showRoyaleResult(result, together),
    setFray: (start) => {
      cancelCast();
      duel.reset();
      hud.clearCombat();
      hud.setFray(start);
      renderer.setFrayGame(start.g);
      // The last round's camera lets go: the new one starts on the champion.
      renderer.watchUnit(null);
      crewCam?.reset();
      renderer.recenterCamera();
      startMusic();
    },
    showFrayResult: (result) => hud.showFrayResult(result),
    toggleEscapeMenu: () => inputHandlers.onToggleMenu(),
    covers: () => hud.covers(),
    stage: stage.el,
    drawn: renderer.drawn,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(afkTitleTimer);
      document.title = afkTitle(document.title, false);
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointerdown', onFirstPointerDown);
      stopFullscreenWatch();
      window.removeEventListener('blur', cancelCast);
      teardownInput();
      cursorLock?.dispose();
      touch.dispose();
      stickView?.dispose();
      touchBar?.dispose();
      hud.dispose();
      laneArrow?.dispose();
      minimap.dispose();
      renderer.dispose();
      stage.dispose();
      // The handle would keep the whole match just left in memory.
      if (probe.__match === handle) probe.__match = undefined;
      stopMusic();
      // The screen turns with the phone again once the match is over.
      unlockOrientation();
    },
  };
}
