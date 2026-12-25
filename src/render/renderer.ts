// Three.js top-down renderer. Reads the world through IWorld only and never
// mutates it. Static map geometry is built once; units, projectiles, and
// zones are synced each sim tick, and moving things are interpolated between
// ticks for smooth motion.

import * as THREE from 'three';
import type { AimNote, CrescentShot } from '../game/attack_notes';
import {
  attackSoundOf,
  castSoundOf,
  contactSoundOf,
  receivedDamageSound,
  windupSoundOf,
} from '../game/champion_sounds';
import { type RenderQuality, readDeviceHints, renderQualityFor } from '../game/map_quality';
import { pointOnStage, rectOnStage, stageSizeOf } from '../game/match_stage';
import { pageStart } from '../game/page_start';
import { startPin } from '../game/quality_start';
import { getSettings } from '../game/settings';
import { playCastSfx, playSfx } from '../game/sfx';
import { trailEnd } from '../game/spell_audio';
import type { SwapNote } from '../game/swap_notes';
import { SETTINGS_EVENT } from '../game/ui_scale';
import type { VoidmaulSlamNote } from '../game/voidmaul_slam_notes';
import { wheelPixels } from '../game/wheel_step';
import type { CombatNote, HitNote } from '../net/combat_notes';
import {
  attackWindupSeconds,
  RANGED_THRESHOLD,
  strikeWindupSeconds,
} from '../sim/combat/auto_attack';
import type { CastSpec } from '../sim/combat/casting';
import { isFumbled, isRooted, isStealthed, isStunned, isSworn } from '../sim/combat/status';
import { stoneArena, voidmaulStones } from '../sim/combat/voidmaul_stones';
import type { FrayGameId } from '../sim/content/bouts/games';
import { heartwoodOf } from '../sim/content/grafts';
import { creatureOfRing, WRATH_EXECUTE_FRAC } from '../sim/content/rings';
import type { VoidmaulAttackKind } from '../sim/content/voidmaul_slam';
import { onFountain } from '../sim/fountain';
import { copy, type Vec3 } from '../sim/geo';
import type { Projectile } from '../sim/projectiles';
import { snowballOf } from '../sim/snowfall';
import { hasStillward } from '../sim/stillward';
import { otherTeam } from '../sim/teams';
import { AIM_S } from '../sim/tower_aim';
import { type AbilityKey, DT, type TeamId, type Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import { aimColor, aimGuideOpacity } from '../ui/aim_blocked';
import { type AimFocus, FOCUS_COLOR } from '../ui/aim_focus';
import { buildPictureNotice } from '../ui/picture_notice';
import { MARK_COLORS, markAuras } from '../ui/royale_hunted';
import { duskDepth, duskTickOnly, frostLevel } from '../ui/royale_moments';
import { TEAM_TINT, teamLook } from '../ui/team_look';
import type { IWorld } from '../world_api';
import {
  buildProjectileMesh,
  buildZoneMesh,
  endsInBlast,
  resolveSpec,
  schoolColorOf,
  spellColorsOf,
} from './ability_vfx';
import { aspectColor, WRATH_COLOR } from './aspect_colors';
import { bodyDress, dressBody, warmUnit } from './body_dress';
import { BodySize } from './body_size';
import { buildCampMesh } from './camp_shapes';
import { castPaint, paintEffects, unitPaint } from './caster_paint';
import { ChampionPlate, type PlateBox, plateScale, separatePlates } from './champion_plate';
import { buildChampionMesh } from './champion_shapes';
import {
  type ChampionVisual,
  championVisualDef,
  createChampionVisual,
  createChampionVisualNow,
  forgedBarY,
  preloadChampionAssets,
} from './champions';
import { onBodyRung, releaseLightBodies, setLightBodies } from './champions/body_rung';
import {
  fitCharge,
  heavyCastYaw,
  stompPoint,
  strikePoint,
  traveling,
  vaultDuration,
} from './champions/heavy_melee';
import {
  type LaunchOffset,
  launch,
  MUZZLE_BLEND_MS,
  pendingLaunch,
  releaseEffect,
  weaponPoint,
} from './champions/launch';
import { bodyEffectScale, CHAMPION_VISUALS } from './champions/manifest';
import { blendMotion, RECOVERY_MS, strideStep, swingPose } from './combat_motion';
import { ContactShadows, footprint, SUN_OFFSET } from './contact_shadows';
import { creatureRest, HOME_RADIUS, REST_AFTER_SWING_MS } from './creature_facing';
import { buildCreatureMesh } from './creature_shapes';
import {
  createPyrefangVisual,
  type PyrefangVisual,
  preloadPyrefang,
} from './creatures/pyrefang_visual';
import {
  createVoidmaulVisual,
  preloadVoidmaul,
  VOIDMAUL_SCALE,
  VoidmaulVisual,
} from './creatures/voidmaul_visual';
import { disposeDeep } from './dispose';
import { type Paint, paintOf } from './dye';
import { dyeEffect } from './dye_object';
import { blessing } from './figures/spellwork';
import { FloatingText, makeTextSprite } from './floating_text';
import { type FogDimUniforms, fogDimBody, fogDimTree, fogDimUniforms } from './fog_dim';
import {
  type FogSheetUniforms,
  fogResolution,
  fogSheetGeometry,
  fogSheetMaterial,
} from './fog_sheet';
import { tintFoliage } from './foliage';
import { courtFocus, FollowCamera } from './follow_camera';
import { FrameMemo } from './frame_memo';
import { showFrameMeter } from './frame_meter';
import {
  applyHitFlash,
  collectFlashMats,
  type FlashMat,
  HIT_FLASH_MS,
  restoreHitFlash,
} from './hit_flash';
import { LOW_HEALTH_STYLE, lowHealthOpacity } from './low_health';
import { buildMinionMesh } from './minion_shapes';
import { facingRingGeometry, moveMarkerGeometry } from './move_marker';
import { PROJECTILE_Y } from './muzzle_spawn';
import { orchardSky } from './orchard_sky';
import { type PictureWatch, watchPicture } from './picture_watch';
import { attachGhosts, ghostColor, ghostMaterial } from './planet_ghost';
import { heartwoodIcon } from './planet_graft_aura';
import type { PlanetMinimap } from './planet_minimap';
import { PlanetStage } from './planet_stage';
import { CROWN_GOLD } from './planet_stature';
import { buildPostMesh } from './post_shapes';
import { closeRenderer, ProgramKeeper } from './program_keeper';
import { ProgramWarmup, whenLinked } from './program_warmup';
import { QualityDial } from './quality_dial';
import { buildRampart } from './rampart';
import { watchRenderer } from './renderer_hold';
import { RING_FOG_EDGE, ringFogOpening } from './ring_fog';
import {
  type CueProjection,
  clearRoyaleProjector,
  onRoyaleCue,
  type RoyaleCue,
  type RoyaleProjector,
  setRoyaleProjector,
} from './royale_cues';
import { ShaderHold } from './shader_hold';
import { pickShieldHolder, type ShieldCandidate } from './shield_holder';
import { SnowCover } from './snow_cover';
import { Snowfall, type SnowHolder } from './snowfall';
import { fumbleSwirl, StealthVeils } from './status_veils';
import { type DomeHolder, StillwardDomes, stillwardWarmArt } from './stillward_dome';
import { crownHeight, crownLift, flightProgress, isStill } from './structure_fire';
import { buildSwornPennant, flutterPennant } from './sworn_pennant';
import { retintTeam } from './team_tint';
import type { RenderTerrain } from './terrain';
import { AIM_TICKS_S } from './tower_reach';
import { CHARGE_S, nextChargeDelayS } from './tower_shot';
import { buildUnitBar, type UnitBar, waveColor } from './unit_bar';
import {
  genericDetonate,
  genericImpact,
  genericWindupTick,
  type SchoolColors,
  SPELL_VFX,
  type SpellVisual,
  spellVisualOf,
} from './vfx/catalog';
import { buildChargeGuide } from './vfx/charge_guide';
import type { ChartRemap } from './vfx/chart_shift';
import { crescentVolley } from './vfx/crescent_strike';
import { preloadDainEffects } from './vfx/dain_fx';
import { DuelMotion, meleeCut } from './vfx/duel';
import { preloadElowenEffects } from './vfx/elowen_fx';
import { Embers } from './vfx/embers';
import { arrowFlight } from './vfx/nightbow';
import { PinChains } from './vfx/pinning_arrow';
import { projectileTrail } from './vfx/projectile_trail';
import { buildMark, markStruck, preloadSabranEffects, tickMark } from './vfx/sabran_fx';
import { SPRITE } from './vfx/sprites';
import { preloadSylraEffects } from './vfx/sylra_fx';
import { VfxSystem } from './vfx/system';
import { disposeEffect } from './vfx/timed';
import { TowerReachFx } from './vfx/tower_reach_fx';
import { TowerShotFx } from './vfx/tower_shot_fx';
import { VOIDMAUL_HOLE_ORDER } from './vfx/voidmaul_rift_fx';
import { preloadYsmerEffects, tradeThread } from './vfx/ysmer_fx';
import { steadFoe, steadHolds, steadTrade } from './vfx/ysmer_stead';
import { voidmaulArenaForImpact } from './voidmaul_arena';
import { voidmaulAttackFeedback } from './voidmaul_attack_feedback';
import { VoidmaulImpacts } from './voidmaul_impacts';
import { VoidmaulRifts } from './voidmaul_rifts';
import type { VoidmaulSpawnBeat } from './voidmaul_spawn';
import { VOIDMAUL_WARM_ART } from './voidmaul_warm';
import { buildWardenMesh } from './warden_shape';
import {
  sliced,
  spellsOf,
  texturesOf,
  WARM_BODIES,
  WARM_MINIONS,
  type WarmBody,
  warmFights,
} from './warm_samples';
import { WightLayer, wightWarmArt } from './wight_layer';

// How much of a frame the fights' warm-up may take before it waits for
// the next, milliseconds: light samples share a frame, a heavy one waits.
const WARM_SLICE_MS = 4;
// How often the warm-up looks again while every sample left waits for a
// file.
const WARM_IDLE_MS = 100;
// How often the scoreboard is looked for before the ten champions are known.
const WARM_ROSTER_MS = 500;
const WARM_BOLT = { vfx: null, radius: 0.3 };
const TEAM_LIGHT: readonly number[] = [0x9dbcf5, 0xf5a3a3];
// A plate moves up the screen, a height up from the ground: the play camera
// looks down on it.
const LIFT_TILT = 1.3;

// Background and fog share the forest-skirt tone so the world edge melts
// into haze instead of ending on a void.
// The void beyond the terrain's edge, and the fog it fades into.
const COLOR_BACKGROUND = 0x102034;

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) child.castShadow = true;
  });
}

// Structure crystals tagged userData.spin turn slowly in the render loop.
function collectSpinners(holder: THREE.Object3D): void {
  const spinners: THREE.Object3D[] = [];
  holder.traverse((c) => {
    if (c.userData.spin) spinners.push(c);
  });
  if (spinners.length > 0) holder.userData.spinners = spinners;
}

interface UnitFigure {
  holder: THREE.Group;
  barY: number;
  pose?: ReturnType<typeof buildWardenMesh>['pose'];
  post?: ReturnType<typeof buildPostMesh>['post'];
}

interface TrackedUnit {
  mesh: THREE.Object3D;
  pose: UnitFigure['pose'];
  post?: UnitFigure['post'];
  embers?: Embers;
  duel?: DuelMotion;
  riseStart?: number;
  // Overhead UI (bars, labels, marks) in a group turned back against the
  // body's yaw every frame: the bar sprites anchor at their left edge, and
  // inside the yawing holder that edge swung around the unit as it turned,
  // sliding the bar sideways and up into the nameplate.
  overhead: THREE.Group;
  kind: string;
  footprint: number;
  bar: UnitBar | null;
  plate: ChampionPlate | null;
  // An authored shield body riding the unit (the catalog's shield hooks),
  // attached when its cast lands and ended when the status leaves.
  shieldFx: {
    holder: THREE.Object3D;
    vis: SpellVisual;
    bornAt: number;
    paint: Paint | null;
  } | null;
  barY: number;
  // The side's color the body wears, and how big it is drawn (body_size.ts:
  // 1 for everyone but the hunter of The Hunt).
  tint: number;
  size: BodySize;
  lastHp: number;
  stunMark: THREE.Sprite | null;
  // A fumbling champion's "?" (CONTEXT.md: Fumble), where a stun's "!" sits.
  fumbleMark: THREE.Sprite | null;
  // Ostrand's Sworn: a red pennant over the hunted head (sworn_pennant.ts).
  swornMark: THREE.Group | null;
  // Sabran's Marked for Earth on its victim (vfx/sabran_fx.ts), created the
  // first time it is hunted.
  huntedMark: THREE.Group | null;
  rootMark: THREE.Mesh | null;
  pinChains?: PinChains;
  // The battle royale's hunted (ui/royale_hunted.ts markAuras): a ring at
  // the feet in the color of the mark the champion carries (the Wrath, the
  // Lodestar, an Ablaze run), created lazily the first time it carries one.
  markAura: THREE.Mesh | null;
  // The Wrath's mark (CONTEXT.md): a champion under the execute line while
  // the enemy holds the Wrath, created lazily the first time it is doomed.
  wrathMark: THREE.Sprite | null;
  // Mark pips (Sylra thorns, Elowen mist): rebuilt when the count changes.
  markPips: THREE.Group | null;
  markKey: number;
  // The battle royale's Heartwood mark over the plate (CONTEXT.md: Graft),
  // rebuilt when the Graft changes.
  graftIcon: THREE.Sprite | null;
  graftKey: string;
  prev: Vec2;
  curr: Vec2;
  // Presentation-only animation state: smoothed facing, walk-cycle blend,
  // and the end time of the cast pulse.
  yaw: number;
  walkAmp: number;
  stride: number;
  pulseUntil: number;
  // Hit flash (hit_flash.ts): a brief blink when the unit takes damage.
  flashUntil: number;
  flashMats: FlashMat[] | null;
  // Auto-attack swing: lunge direction and end time.
  swingUntil: number;
  swingWindup: number;
  swingReach: number;
  swingDir: Vec2;
  // Spell cast pose: both arms raise while this runs.
  castUntil: number;
  // Hold a directed bow shot on its target until the string releases.
  bowAimUntil?: number;
  // Recall channel effect, created on first use and toggled by the status.
  recallFx: THREE.Group | null;
  // Death presentation: champions fall for a beat instead of popping out.
  wasDead: boolean;
  deadUntil: number;
  // Level edge detection, for the world-space level-up burst; and the
  // stature's (planet_stature.ts), for its own.
  lastLevel: number;
  lastStature: number;
}

// The limb pivots a champion mesh publishes for the walk cycle.
interface AnimParts {
  legs: THREE.Group[];
  arms: THREE.Group[];
  torso: THREE.Mesh;
  head: THREE.Mesh;
}

export interface CombatNotes {
  // Only a playing seat gets its own confirmed hits. A replay or a
  // spectator still follows the attack animation for contact timing.
  combat?: readonly CombatNote[];
  golds: readonly number[];
  // The key is present for ability casts and absent for sigils.
  casts: readonly { unitId: number; key?: AbilityKey; recast?: true }[];
  // Damage the viewer dealt to others; the only cross-unit numbers shown.
  hits: readonly HitNote[];
  // Auto-attacks fired by visible units, for swing animations.
  attacks: readonly { unitId: number; targetId: number; voidmaulAttack?: VoidmaulAttackKind }[];
  // Towers taking aim (CONTEXT.md: Tower aim), at whomever.
  aims?: readonly AimNote[];
  crescentShots?: readonly CrescentShot[];
  voidmaulSlams?: readonly VoidmaulSlamNote[];
  // Trades of places (CONTEXT.md: Trade places): a thread of lamplight
  // between the two spots and a flash at each.
  swaps?: readonly SwapNote[];
  // Strikes that landed nothing, their striker fumbling (CONTEXT.md:
  // Fumble): a "Miss" rises over the target.
  misses?: readonly { unitId: number; targetId: number }[];
}

// What the aim preview needs to draw a cast's range and shape.
export interface AimPreview {
  castRange: number;
  kind: string;
  focus?: AimFocus;
  radius?: number;
  range?: number;
  halfAngle?: number;
  // Wall casts: the rampart's length, previewed as a bar perpendicular to
  // the cast direction at the cursor.
  length?: number;
  // Asked each frame with the aim in the world's space: true while a cast
  // let go there would be refused for its line (ui/aim_blocked.ts), and
  // the preview turns red.
  refused?: (aim: Vec2) => boolean;
}

interface TrackedMobile {
  // Its caster's paint (an earned skin), null for none.
  paint: Paint | null;
  // Null while the target of a double shot is out of sight.
  twinTarget?: number | null;
  mesh: THREE.Object3D;
  trailDistance: number;
  color: number;
  prev: Vec2;
  curr: Vec2;
  // Per-spell presentation: the vfx tag, its palette, and its catalog entry.
  // Whose shot it is, for the domes that stop it (stillward_dome.ts).
  team: TeamId;
  tag: string | null;
  colors: SchoolColors;
  vis: SpellVisual | null;
  // Muzzle spawn offset, decaying over the first instants of flight so a
  // rifle bolt visibly leaves the barrel tip while the sim path stays the
  // truth for every hit test. Null once converged (or never authored).
  spawnOfs: LaunchOffset | null;
  bornAt: number;
  // A bolt born at a structure's crown: it comes down onto the flight
  // line by distance flown, from the structure to the edge of its victim
  // (src/render/structure_fire.ts). Null for every other bolt.
  crown: { from: Vec2; targetId: number; reach: number; topY: number } | null;
}

// How long a rigged creature's fall plays before its body fades.
const CREATURE_FALL_MS = 3200;

// Zoom bounds shared by the mouse wheel and the touch pinch.
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 1.45;

interface TrackedZone {
  paint: Paint | null;
  started?: number;
  mesh: THREE.Object3D;
  tag: string | null;
  colors: SchoolColors;
  vis: SpellVisual | null;
  radius: number;
  x: number;
  z: number;
  bornAt: number;
  // Drawn as an enemy's.
  hostile: boolean;
  // A delayed zone's despawn IS its detonation (endsInBlast).
  hasDetonate: boolean;
  // Catalog-built meshes animate themselves. Only generic fills pulse.
  custom: boolean;
}

// A live windup telegraph: the shape of what is coming, a progress fill,
// and the charge effect at the caster.
interface WindupFx {
  guide?: ReturnType<typeof buildChargeGuide>;
  key: AbilityKey;
  group: THREE.Group;
  fill: THREE.Mesh | null;
  fillMode: 'length' | 'radial' | null;
  aim: Vec2;
  len: number;
  width: number;
  startMs: number;
  durMs: number;
  colors: SchoolColors;
  vis: SpellVisual | null;
  specKind: CastSpec['kind'];
  // Line shapes re-aim from the caster's live position each frame.
  followCaster: boolean;
}

export class Renderer {
  private readonly world: IWorld;
  private waitingForWarden = false;
  private readonly boons = new Map<number, number>();
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private viewHeight: number;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // Drawn after the ground and the Voidmaul's rift (its opening is a hole
  // through the ground, voidmaul_rift_fx.ts), so a body climbing out shows.
  private readonly unitLayer = Object.assign(new THREE.Group(), {
    renderOrder: VOIDMAUL_HOLE_ORDER + 1,
  });
  private readonly tracked = new Map<number, TrackedUnit>();
  private readonly contacts = new ContactShadows();
  // Rigged GLB visuals for champions whose asset has arrived; champions
  // absent here still animate through the procedural AnimParts path.
  private readonly championVisuals = new Map<number, ChampionVisual>();
  // Ring creatures with an authored quadruped rig, by unit id.
  private readonly creatureVisuals = new Map<number, PyrefangVisual | VoidmaulVisual>();
  // Where each ring creature stands and looks while at rest: at its lane
  // (creature_facing.ts), by unit id.
  private readonly creatureRests = new Map<number, { home: Vec2; yaw: number }>();
  private readonly trackedProjectiles = new Map<number, TrackedMobile>();
  private readonly trackedZones = new Map<number, TrackedZone>();
  // Ability walls (kits-v2): one jagged stone rampart per wall id, risen
  // from the ground on spawn and crumbled on expiry.
  private readonly trackedWalls = new Map<number, { holder: THREE.Object3D; bornMs: number }>();
  // The pooled spell VFX engine and the live windup telegraphs.
  private readonly vfx: VfxSystem;
  // The Siltwights, drawn together (wight_layer.ts).
  private readonly wights: WightLayer;
  // A phone: the dead are drawn light on it whatever its rung.
  private smallScreen = false;
  // The towers' shots: the gather, the departure, the missile and the
  // impact of the authored animation (src/render/tower_shot.ts).
  private readonly towerShots: TowerShotFx;
  // An enemy tower's reach around the viewer's own champion when it comes
  // near (src/render/tower_reach.ts), flashing on each shot at it.
  private readonly towerReach: TowerReachFx;
  private readonly voidmaulRifts: VoidmaulRifts;
  private readonly voidmaulImpacts: VoidmaulImpacts;
  private readonly windups = new Map<number, WindupFx>();
  private readonly camDir = new THREE.Vector3(0, -1, 0);
  // The camera direction inside the scene, whose z axis is mirrored (see
  // the constructor): what billboards and ribbons must face.
  private readonly camDirScene = new THREE.Vector3(0, -1, 0);
  private readonly cameraOffset = new THREE.Vector3(0, 40, 24);
  // Scene z of a sim z: the map is authored with +z up the screen (team 0
  // bottom-left, the top lane along the left and the top), while a camera
  // looking down at a right-handed world with +x right can only show +z
  // running down. So the scene mirrors z about the map's middle and
  // everything in sim coordinates lives inside it untouched; only the camera,
  // the ray casts, and the screen projection cross the mirror, through these,
  // plus the one world-space query made of a rig (the muzzle tip, brought
  // back over in muzzle_spawn.ts).
  private sceneZ(z: number): number {
    return this.world.map.size - z;
  }
  private toScene(p: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(p.x, p.y, this.sceneZ(p.z));
  }
  private readonly moveGeometry = moveMarkerGeometry();
  private readonly markerGeometry = new THREE.RingGeometry(0.5, 0.8, 24);
  private readonly rootGeometry = new THREE.RingGeometry(0.7, 0.95, 18);
  private readonly auraGeometry = new THREE.RingGeometry(1.0, 1.4, 36);
  private readonly markers: {
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    bornAt: number;
    // Cast effects EXPAND as they fade (an impact); order rings shrink.
    grow?: boolean;
  }[] = [];
  // Shared diamond texture for mark pips; built once, never disposed with
  // any single unit (sprites carry userData.sharedMap).
  private markTexture: THREE.Texture | null = null;
  private readonly fct: FloatingText;
  // Hidden champions the viewer still sees, half see-through, and the
  // fumble's swirl clocks (status_veils.ts).
  private readonly veils = new StealthVeils();
  private readonly swirls = new Map<number, { lastAt: number }>();
  private readonly selfRing: THREE.Mesh;
  private readonly fogCanvas = document.createElement('canvas');
  private readonly fogTexture: THREE.CanvasTexture;
  private readonly fogMesh: THREE.Mesh;
  private readonly fogUniforms: FogSheetUniforms;
  // The map's scenery darkened by the fog where it rises past the sheet
  // (fog_dim.ts); null on the planet, which has no sheet.
  private readonly fogDim: FogDimUniforms | null;
  // The Snowfall's picture, null in a match without it.
  private readonly stillwards = new StillwardDomes((name, x, z) =>
    playSfx(name, 0.7 * this.sfxGain(x, z), { pan: this.sfxPan(x, z) }),
  );
  private snowCover: SnowCover | null = null;
  private snowfall: Snowfall | null = null;
  // Bodies fading out after their removal. A rigged creature first plays
  // its fall for holdMs, its mixer stepped by `step`, then fades.
  private readonly dying: {
    mesh: THREE.Object3D;
    start: number;
    holdMs?: number;
    step?: (dtMs: number) => void;
    fall?: (now: number) => void;
    // Takes a pooled champion figure off the body before it is released.
    release?: () => void;
  }[] = [];
  private readonly targetReticle: THREE.Group;
  private readonly targetSpinner: THREE.Mesh;
  private readonly hoverRing: THREE.Mesh;
  // Slightly zoomed in by default: characters read far better up close.
  private zoom = 0.85;
  private followId: number | null = null;
  // The unit the camera looks at in the followed one's stead (the Death
  // beat, game/death_beat.ts), while the world draws it; null for none.
  // Nothing else moves to it: the followed champion stays the viewer's.
  private watchId: number | null = null;
  private sightId: number | null = null;
  // The followed champion as this frame draws it when the world draws it
  // ahead of its newest state (IWorld predictedPos: online, the own
  // champion walking the orders on their way); null draws it between its
  // last two snapshots like everything else.
  private selfDrawn: { x: number; z: number; heading: Vec2 | null } | null = null;
  private viewerTeam = 0;
  private attackTargetId: number | null = null;
  private hoverTargetId: number | null = null;
  private lastFrameAt = performance.now();
  // The match time between the world's last two states, s (onSimTick).
  private tickGapS = DT;
  // Free camera: null follows the player; edge pan or a minimap look sets
  // it, Space clears it back to following.
  private freeCam: THREE.Vector3 | null = null;
  private pointerX = -1;
  private pointerY = -1;
  // A thumb aims in world space (game/touch.ts): while set, the aim
  // preview follows this point instead of the pointer.
  private aimWorld: Vec2 | null = null;
  // The same aim in the world's space (a sphere point on the planet), as
  // a preview's refusal check reads it.
  private aimWorldRaw: Vec2 | null = null;
  // Whether the preview is drawn red, so its materials change only when
  // the answer does.
  private aimBlocked = false;
  private edgePanGate: () => boolean = () => true;
  // Camera trauma: squared on apply so small hits barely register and big
  // impacts kick; decays every frame, capped so fights cannot stack it.
  private shakeAmp = 0;
  // The display-grade vignette div, and the low-hp warning's red frame over
  // it in its stead (low_health.ts), painted once, its opacity pulsing.
  private readonly vignette: HTMLDivElement;
  // The display grade is on the picture.
  private graded = false;
  // The fog's picture is older than the world (onSimTick): painted for
  // the next frame drawn, once, however many ticks came before it.
  private fogStale = false;
  private readonly lowHpFrame: HTMLDivElement;
  private lowHpActive = false;
  // The battle royale's frost at the screen's edge while the followed
  // champion stands in the Dusk (the loud moments), beside the low-health
  // frame, and the level it shows.
  private readonly frost: HTMLDivElement;
  private frostShown = 0;
  // A takedown's punch: the camera leans in for a moment (performance.now()).
  private punchAt = Number.NEGATIVE_INFINITY;
  // The active cast preview (held ability key) and its throwaway meshes.
  private aimPreview: AimPreview | null = null;
  private aimMeshes: THREE.Mesh[] = [];
  private aimGuide: THREE.Mesh | null = null;
  private aimSpot: THREE.Mesh | null = null;
  private aimFocus: THREE.Mesh | null = null;
  // Where the camera looks this frame, for distance-attenuated combat audio.
  private camFocus: Vec2 = { x: 0, z: 0 };
  private readonly lens = new FollowCamera();
  // Damage numbers for units the viewer did NOT hit are deferred one frame:
  // onSimTick only sees hp deltas, and combat notes (which claim the
  // viewer's own hits) arrive right after it, so flushing on the next
  // render keeps a victim from printing the same damage twice.
  private pendingDamage: { unitId: number; amount: number }[] = [];
  private readonly selfHitTargets = new Set<number>();
  // Window-level listeners registered by the constructor, detached by
  // dispose(): matches end on the same page now, without a reload sweep.
  private readonly cleanups: (() => void)[] = [];
  // How finely this device draws: a phone's canvas and shadow map are
  // capped (src/game/map_quality.ts).
  private readonly quality: RenderQuality;
  // How finely this match draws, stepped by its frame rate
  // (quality_dial.ts): the canvas's ratio and the ground's shadows, with
  // the context's antialiasing and the effects' lights chosen at its start.
  private readonly dial: QualityDial;
  private readonly frameMeter?: ReturnType<typeof showFrameMeter>;
  // Whether the last frame was the planet's drop or dive, which the dial
  // does not judge.
  private viewingDrop = false;
  // The WebGL context's comings and goings (picture_watch.ts): nothing is
  // drawn while it is gone, or back with the terrain still being redrawn.
  private readonly picture: PictureWatch;
  // The planet mode (planet_stage.ts): set when the terrain is the
  // Wanderseed. The renderer then draws the world through the stage's flat
  // chart (this.world is the chart's view of the real one, `base`), and
  // every point it hands out or takes in through its public methods is a
  // point of the sphere.
  private readonly planet: PlanetStage | null;
  private readonly terrain: RenderTerrain;
  // The key light, which the planet's drop view swings with its camera.
  private sun: THREE.DirectionalLight | null = null;
  // Champion figures kept for a champion coming back into sight, by
  // champion, skin and tint (planet mode: fifty champions slip in and out
  // of sight all match, and a fresh clone each time hitches).
  private readonly visualPool = new Map<string, ChampionVisual[]>();
  // Every shader program linked here kept until the renderer goes
  // (program_keeper.ts): an effect cast again finds its program instead of
  // linking it anew mid-fight.
  private readonly programs = new ProgramKeeper();
  // The hand-written shaders' stand-ins (shader_hold.ts): the Voidmaul's
  // slam and rift build theirs for each strike, and would link them anew.
  private readonly shaderHold = new ShaderHold();
  private readonly holdScene = new THREE.Scene();
  // The planet's programs linking before its first frame
  // (program_warmup.ts).
  private readonly warmup: ProgramWarmup | null = null;
  private disposed = false;
  // The first frame on the canvas: what a card in front of the match waits
  // for (game/first_frame.ts), since a canvas never drawn on is black and
  // the planet holds its first frame while its programs link. Settles on
  // dispose too, so nothing waits on a renderer gone.
  private markDrawn: (() => void) | null = null;
  readonly drawn = new Promise<void>((done) => {
    this.markDrawn = done;
  });
  // Where the canvas stands, read once a frame (frame_memo.ts).
  private readonly canvasAt = new FrameMemo(() =>
    rectOnStage(this.gl.domElement, this.gl.domElement.getBoundingClientRect()),
  );

  constructor(container: HTMLElement, world: IWorld, terrain: RenderTerrain) {
    this.terrain = terrain;
    this.world = world;
    this.planet = null;
    const hints = readDeviceHints(window);
    this.quality = renderQualityFor(hints, window.devicePixelRatio, terrain.highDetail === true);
    // What the match starts on: the address over the player's setting
    // (game/quality_start.ts); what the browser says of how it draws is
    // told beside it.
    const start = pageStart();
    this.dial = new QualityDial({
      mode: terrain.planet ? 'royale' : 'classic',
      top: this.quality.pixelRatio,
      phone: hints.coarsePointer,
      pin: startPin(start),
      told: { soft: start.software, set: start.setting },
      now: performance.now(),
    });
    const applyGraphics = () => {
      const setting = getSettings().graphics;
      this.dial.repin(startPin({ ...start, setting }), performance.now(), setting);
    };
    window.addEventListener(SETTINGS_EVENT, applyGraphics);
    this.cleanups.push(() => window.removeEventListener(SETTINGS_EVENT, applyGraphics));
    this.gl = watchRenderer(new THREE.WebGLRenderer({ antialias: this.dial.lean.antialias }));
    // A build asks the driver nothing about a program it has linked: each
    // answer (the link's status, its log, the shaders' logs) is waited
    // for, on the first frame that program draws in.
    this.gl.debug.checkShaderErrors = import.meta.env.DEV;
    this.gl.setPixelRatio(this.dial.rung.ratio);
    this.viewHeight = container.clientHeight;
    this.gl.setSize(container.clientWidth, this.viewHeight);
    // Plain PCF, not PCFSoft: it is the kernel that honors shadow.radius.
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    // Champion GLBs start loading immediately; views upgrade from the
    // procedural figures as each asset lands.
    preloadChampionAssets(this.gl);
    void preloadPyrefang();
    void preloadVoidmaul();
    this.gl.toneMappingExposure = 1.18;
    container.appendChild(this.gl.domElement);
    if (new URLSearchParams(window.location.search).get('fps') === '1') {
      this.frameMeter = showFrameMeter(container);
      this.cleanups.push(this.frameMeter.dispose);
    }
    this.scene.background = new THREE.Color(COLOR_BACKGROUND);
    this.scene.fog = new THREE.Fog(COLOR_BACKGROUND, 120, 300);
    this.scene.add(this.unitLayer, this.contacts.mesh);

    // A display grade: slight saturation and contrast on the canvas plus a
    // vignette overlay. The HUD lives outside this container. Both are
    // laid over the whole picture at the screen's own size each frame,
    // which a lower canvas ratio does not make cheaper: they stay with
    // the top rung of a page made at its best (quality_dial.ts onTop).
    this.gradePicture(this.dial.index === 0);
    if (!container.style.position) container.style.position = 'relative';
    this.vignette = document.createElement('div');
    this.vignette.style.cssText =
      'position:absolute;inset:0;pointer-events:none;' +
      'background:radial-gradient(ellipse at center, transparent 55%, rgba(8,12,5,0.3) 100%);';
    this.vignette.style.display = this.graded ? '' : 'none';
    container.appendChild(this.vignette);
    this.lowHpFrame = document.createElement('div');
    this.lowHpFrame.style.cssText = LOW_HEALTH_STYLE;
    container.appendChild(this.lowHpFrame);
    this.frost = document.createElement('div');
    this.frost.style.cssText =
      'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity 0.35s;' +
      'background:radial-gradient(ellipse at center, transparent 50%, rgba(150,200,255,0.18) 72%, ' +
      'rgba(214,236,255,0.62) 100%);box-shadow:inset 0 0 60px rgba(200,230,255,0.55);';
    container.appendChild(this.frost);

    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 500);
    if (terrain.planet) {
      const planet = new PlanetStage(
        world,
        terrain.planet,
        this.gl.domElement,
        () => this.canvasRect(),
        this.camera,
        (x, y) => pointOnStage(this.gl.domElement, x, y),
      );
      this.planet = planet;
      planet.drawnAt = (id) => {
        const t = this.tracked.get(id);
        return t ? { x: t.mesh.position.x, z: t.mesh.position.z } : null;
      };
      this.world = planet.world;
      this.terrain = {
        ...terrain,
        root: planet.root,
        heightAt: (x, z) => planet.heightAt(x, z),
        structure: () => null,
      };
      this.scene.background = new THREE.Color(0x0b1c34);
      this.scene.fog = new THREE.Fog(0x0b1a33, 150, 330);
    }
    // The z mirror (see sceneZ). Three flips face winding under a negative
    // scale and sprites stay upright, so nothing inside the scene notices.
    this.scene.scale.z = -1;
    this.scene.position.z = this.world.map.size;

    this.vfx = new VfxSystem(
      this.scene,
      this.terrain.heightAt,
      this.dial.lean.effectLights ? undefined : 0,
    );
    this.wights = new WightLayer(this.scene, this.vfx);
    this.smallScreen = hints.coarsePointer;
    const applyEffects = () => {
      const { reducedEffects } = getSettings();
      this.vfx.setReducedEffects(reducedEffects);
      if (reducedEffects) {
        this.shakeAmp = 0;
        this.punchAt = -Infinity;
      }
    };
    applyEffects();
    window.addEventListener(SETTINGS_EVENT, applyEffects);
    this.cleanups.push(() => window.removeEventListener(SETTINGS_EVENT, applyEffects));
    this.towerShots = new TowerShotFx(this.scene, this.terrain.heightAt);
    this.towerReach = new TowerReachFx(this.scene, this.terrain.heightAt);
    if (this.planet) {
      const planet = this.planet;
      this.vfx.chartCarry = (epoch) => planet.carryFrom(epoch);
    }
    this.voidmaulRifts = new VoidmaulRifts(
      this.scene,
      (beat, at) => this.voidmaulSpawnBeat(beat, at),
      (root) => this.holdShaders(root),
    );
    this.voidmaulImpacts = new VoidmaulImpacts(
      this.scene,
      this.terrain.heightAt,
      (at) => {
        this.vfx.onSound('voidmaul_slam', at.x, at.z);
        voidmaulAttackFeedback(at, {
          vfx: this.vfx,
          camera: this.camera,
          planet: this.planet ?? undefined,
          toScene: (point) => this.toScene(point),
          gain: (x, z) => this.sfxGain(x, z),
          shake: (strength) => this.addShake(strength),
        });
      },
      (root) => this.holdShaders(root),
    );
    this.vfx.onShake = (k) => this.addShake(k);
    // A spell's hit sits with the casts (0.7), above a remote body hit.
    this.vfx.onSound = (name, x, z) =>
      playSfx(name, 0.8 * this.sfxGain(x, z), { pan: this.sfxPan(x, z) });
    if (this.planet) {
      const projector = this.royaleProjector(this.planet);
      setRoyaleProjector(projector);
      this.cleanups.push(() => clearRoyaleProjector(projector));
      this.cleanups.push(onRoyaleCue((cue) => this.onRoyaleCue(cue)));
    }
    // The particles' size is in the canvas's pixels: kept as it looks at
    // the device's own ratio whatever rung the dial stands on.
    const fitParticles = (): void =>
      this.vfx.particles.setViewport(
        Math.max(1, container.clientHeight),
        (this.camera.fov * Math.PI) / 180,
        this.gl.getPixelRatio() / this.dial.top,
      );
    fitParticles();

    const onResize = (): void => {
      this.canvasAt.forget();
      this.viewHeight = container.clientHeight;
      this.gl.setSize(container.clientWidth, this.viewHeight);
      for (const t of this.tracked.values()) {
        t.plate?.resize(this.viewHeight);
        t.bar?.resize?.(this.viewHeight);
      }
      this.camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      this.camera.updateProjectionMatrix();
      fitParticles();
    };
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));
    // A hidden tab draws nothing; back in front, its first seconds are
    // not judged.
    const onVisibility = (): void => {
      this.frameMeter?.reset();
      if (!document.hidden) this.dial.pause(performance.now());
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
    this.cleanups.push(() => this.dial.dispose());
    this.scene.add(this.stillwards.group);
    this.cleanups.push(() => this.stillwards.dispose());

    // Mouse-wheel zoom within sane bounds, a notch the same step on every
    // browser (game/wheel_step.ts: Firefox counts it in lines).
    this.gl.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const px = wheelPixels(e, stageSizeOf(this.gl.domElement).height);
        this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom + px * 0.0008));
      },
      { passive: false },
    );

    // Track the pointer for edge panning; on the window so the edges of the
    // screen still register even over HUD elements. Leaving the window must
    // KEEP panning (the mouse is past the edge, the strongest pan intent),
    // so the exit position is recorded instead of cleared. Touch pointers
    // are skipped: a tap near a screen edge would otherwise leave the
    // camera drifting forever (touch camera control is drag panning,
    // game/touch.ts). Every screen point here is in the pixels of the
    // match's stage (game/match_stage.ts), the page's own unless the stage
    // is turned for a phone held upright.
    const onPointerMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') return;
      const p = pointOnStage(this.gl.domElement, e.clientX, e.clientY);
      this.pointerX = p.x;
      this.pointerY = p.y;
    };
    window.addEventListener('pointermove', onPointerMove);
    this.cleanups.push(() => window.removeEventListener('pointermove', onPointerMove));
    // On a multi-monitor setup a fast exit can report a last position well
    // inside the window; snap it to the closest edge so panning continues
    // in the direction the cursor left.
    const onMouseOut = (e: MouseEvent): void => {
      if (e.relatedTarget !== null) return;
      const { width: w, height: h } = stageSizeOf(this.gl.domElement);
      const at = pointOnStage(this.gl.domElement, e.clientX, e.clientY);
      const dists = [at.x, w - at.x, at.y, h - at.y];
      const closest = dists.indexOf(Math.min(...dists));
      this.pointerX = at.x;
      this.pointerY = at.y;
      if (closest === 0) this.pointerX = 0;
      else if (closest === 1) this.pointerX = w;
      else if (closest === 2) this.pointerY = 0;
      else this.pointerY = h;
    };
    window.addEventListener('mouseout', onMouseOut);
    this.cleanups.push(() => window.removeEventListener('mouseout', onMouseOut));
    // Alt-tabbing away must not leave the camera drifting forever.
    const onWindowBlur = (): void => {
      this.pointerX = -1;
      this.pointerY = -1;
    };
    window.addEventListener('blur', onWindowBlur);
    this.cleanups.push(() => window.removeEventListener('blur', onWindowBlur));

    // Fog-of-war ground overlay: dark where the viewer's team has no sight,
    // a sheet draped over the terrain (fog_sheet.ts) so a ring's disc and
    // its creature sit under it like the ground does.
    const pixels = this.planet ? 128 : fogResolution(this.world.map.size).pixels;
    this.fogCanvas.width = pixels;
    this.fogCanvas.height = pixels;
    this.fogTexture = new THREE.CanvasTexture(this.fogCanvas);
    // Read larger than it is painted, always: no smaller copies to make
    // at each upload.
    this.fogTexture.generateMipmaps = false;
    this.fogTexture.minFilter = THREE.LinearFilter;
    // It reads the canvas where the camera's ray through it meets the
    // ground (fog_sheet.ts groundBehind), so a clear circle lands on the
    // ground its unit sees, not a few meters up the screen. Scene haze
    // never lightens it: the material takes no scene fog.
    const fogMaterial = fogSheetMaterial(this.fogTexture, this.world.map.size);
    this.fogMesh = new THREE.Mesh(
      fogSheetGeometry(this.world.map.size, this.terrain.heightAt),
      fogMaterial,
    );
    this.fogUniforms = fogMaterial.uniforms;
    // On the planet the ground darkens by the fog canvas itself
    // (planet_dusk.ts): no sheet over it.
    if (!this.planet) this.scene.add(this.fogMesh);
    // And what rises past the sheet (a crown, a tower, a spike) takes the
    // fog in its own material (fog_dim.ts), instead of standing lit in it.
    this.fogDim = this.planet
      ? null
      : fogDimUniforms(this.fogTexture, this.world.map.size, this.terrain.heightAt);

    this.fct = new FloatingText(this.scene, this.terrain.heightAt, hints.coarsePointer);
    const orchard = !this.planet && world.map.fountains.some((f) => f.crescent);
    this.selfRing = new THREE.Mesh(
      orchard ? facingRingGeometry() : new THREE.RingGeometry(0.85, 1.05, 28),
      new THREE.MeshBasicMaterial({
        color: orchard ? 0xffffff : 0x86e06d,
        vertexColors: orchard,
        transparent: true,
        opacity: orchard ? 0.92 : 0.8,
      }),
    );
    this.selfRing.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
    this.selfRing.position.y = 0.07;
    this.selfRing.visible = false;
    this.scene.add(this.selfRing);

    // Attack-target reticle: a red ring plus a slowly spinning diamond frame
    // that sits under whatever the player last ordered an attack on.
    this.targetReticle = new THREE.Group();
    const reticleRing = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.14, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff5040,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    this.targetSpinner = new THREE.Mesh(
      new THREE.RingGeometry(1.3, 1.44, 4),
      new THREE.MeshBasicMaterial({
        color: 0xff5040,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    this.targetReticle.add(reticleRing, this.targetSpinner);
    this.targetReticle.rotation.x = -Math.PI / 2;
    this.targetReticle.position.y = 0.12;
    this.targetReticle.visible = false;
    this.scene.add(this.targetReticle);

    // Hover ring: a faint white ring under the enemy currently under the
    // cursor, so you know a right-click will attack it.
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 1.09, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.position.y = 0.1;
    this.hoverRing.visible = false;
    this.scene.add(this.hoverRing);

    this.buildLights();
    this.buildMap();
    tintFoliage(this.terrain.root);
    // Every terrain picture goes up to the GPU now, before the first frame
    // (the loading card is still what the screen shows), rather than as
    // the camera first meets it on the walk to lane, and its decoded copy
    // is closed behind it: the GPU holds its own (terrain_images.ts).
    const upload = (texture: THREE.Texture): void => this.gl.initTexture(texture);
    this.terrain.releaseImages?.(upload);
    // A lost context turns the canvas black: say so over it, and draw
    // again once the context is back and the terrain's pictures with it.
    const notice = buildPictureNotice(container);
    this.picture = watchPicture(this.gl.domElement, {
      restore: async () => {
        // Three built its caches anew: the stand-ins hold nothing in them.
        this.shaderHold.forget();
        await this.terrain.restoreImages?.();
        this.terrain.releaseImages?.(upload);
      },
      show: (n) => notice.show(n),
      now: () => performance.now(),
      later: (run, ms) => {
        const id = window.setTimeout(run, ms);
        return () => window.clearTimeout(id);
      },
    });
    this.cleanups.push(() => {
      this.picture.dispose();
      notice.dispose();
    });
    this.dial.attach({
      gl: this.gl,
      scene: this.scene,
      onRatio: fitParticles,
      onNear: (near) => this.planet?.culler.setNearOnly(near),
      onShadowless: (off) => {
        setLightBodies(off, this.scene);
        this.terrain.setLight?.(off);
      },
      onTop: (top) => {
        this.gradePicture(top);
        this.vignette.style.display = this.graded ? '' : 'none';
      },
    });
    this.cleanups.push(releaseLightBodies);
    this.onSimTick();
    // First sync has no history: snap prev onto curr so nothing lerps from 0,0.
    for (const t of this.tracked.values()) t.prev = { ...t.curr };
    this.warmup = new ProgramWarmup((until) => {
      // Bent first: the bend keys a material's program apart.
      this.planet?.bendScene(this.scene);
      // The whole map at once, what the camera has not met yet included:
      // a walk to lane then links nothing on its way.
      this.gl.compile(this.scene, this.camera);
      const linking = [...(this.gl.info.programs ?? [])];
      this.programs.keep(linking);
      // The wait ends with the hold, or with the renderer: the first
      // frame links whatever is left.
      const linked = whenLinked(
        linking,
        () => this.gl.info.programs ?? [],
        (ms) => new Promise((done) => window.setTimeout(done, ms)),
        () => this.disposed || performance.now() >= until,
      );
      // Then the fights' art, a piece a frame, while the match plays.
      void linked.then(() => this.warmFights());
      return linked;
    }, performance.now());
  }

  // Every spell's art, every Rising and every champion built off screen
  // and compiled against the match's scene (warm_samples.ts), so the
  // first of each in a fight finds its programs linked. On the planet
  // anybody may land; the Star Orchard's ten are known, and only they and
  // their spells are built.
  private warmFights(): void {
    const { planet } = this;
    const all = Object.keys(CHAMPION_VISUALS);
    const playing = new Set(this.world.scoreboard().map((row) => row.championId));
    // Online the scoreboard can come after the first snapshots.
    if (!planet && playing.size === 0) {
      if (!this.disposed) window.setTimeout(() => this.warmFights(), WARM_ROSTER_MS);
      return;
    }
    const championIds = planet ? all : all.filter((id) => playing.has(id));
    void warmFights({
      compile: (scene) => {
        planet?.bendScene(scene);
        this.gl.compile(scene, this.camera, this.scene);
        this.programs.keep(this.gl.info.programs ?? []);
        for (const texture of texturesOf(scene)) this.gl.initTexture(texture);
      },
      // Built and dressed the way a live one is (buildBody, body_dress.ts),
      // so the programs match.
      body: (body: WarmBody) => {
        const { holder } = this.buildBody(warmUnit(body as Partial<Unit>));
        // The rigged models too, which a live one swaps in.
        if (body.creatureId === 'pyrefang') {
          const visual = createPyrefangVisual(null, holder.scale.x);
          if (visual) holder.add(visual.root);
        } else if (body.creatureId === 'voidmaul') {
          const visual = createVoidmaulVisual(null, holder.scale.x);
          if (visual) holder.add(visual.root);
        }
        return holder;
      },
      champion: (id) => {
        const u = warmUnit({ kind: 'champion', championId: id, skin: 0 });
        const { holder } = this.buildBody(u);
        return {
          root: holder,
          dispose: () => {
            this.championVisuals.get(u.id)?.dispose();
            this.championVisuals.delete(u.id);
          },
        };
      },
      championIds,
      bodies: planet ? WARM_BODIES : [...WARM_BODIES, ...WARM_MINIONS],
      // The Voidmaul's slam, crush and rift (voidmaul_warm.ts), and the
      // plain bolt of whoever has no art of its own.
      art: {
        ...VOIDMAUL_WARM_ART,
        ...(championIds.includes('sabran') ? { sabran_wights: wightWarmArt } : {}),
        stillward: stillwardWarmArt,
        bolt: () => ({
          root: buildProjectileMesh(WARM_BOLT, this.world, 0xffffff),
          age: () => undefined,
          dispose: () => undefined,
        }),
      },
      catalog: planet ? SPELL_VFX : spellsOf(SPELL_VFX, all, championIds),
      // Stand-ins taken before the compile bends the sample, compiled with
      // it, kept after it is released (shader_hold.ts).
      hold: (root) => this.shaderHold.take(root),
      makeFx: (scene) => new VfxSystem(scene, this.terrain.heightAt),
      // Only the samples drawn from a file wait for it (warm_samples.ts
      // filesFor): the Pyrefang's and the Voidmaul's bodies, Sylra's and
      // Elowen's spells.
      files: {
        pyrefang: preloadPyrefang,
        voidmaul: preloadVoidmaul,
        effects: {
          sylra: preloadSylraEffects,
          elowen: preloadElowenEffects,
          dain: preloadDainEffects,
          sabran: preloadSabranEffects,
          ysmer: preloadYsmerEffects,
        },
      },
      next: sliced(
        WARM_SLICE_MS,
        () => performance.now(),
        () => new Promise((done) => requestAnimationFrame(() => done())),
      ),
      // A timer, not a frame: it still fires in a tab put away, so a match
      // that ended meanwhile lets go of the warm-up.
      idle: () => new Promise((done) => window.setTimeout(done, WARM_IDLE_MS)),
      gone: () => this.disposed,
    }).catch(() => undefined);
  }

  // Holds the hand-written shaders of an effect just built
  // (shader_hold.ts): their stand-ins dressed as the scene is (the
  // planet's bend) and compiled against it now, while the effect stands,
  // so its next strike links none of them.
  private holdShaders(root: THREE.Object3D): void {
    if (this.disposed) return;
    const standIns = this.shaderHold.take(root);
    if (standIns.length === 0) return;
    for (const o of standIns) this.holdScene.add(o);
    this.planet?.bendScene(this.holdScene);
    this.gl.compile(this.holdScene, this.camera, this.scene);
    for (const o of standIns) this.holdScene.remove(o);
  }

  // The planet's minimap window (planet_minimap.ts): its world, its
  // background and the way back to the sphere; null on the plane.
  planetMinimap(): PlanetMinimap | null {
    return this.planet?.minimap ?? null;
  }

  get domElement(): HTMLCanvasElement {
    return this.gl.domElement;
  }

  private groundHeight(worldX: number, worldZ: number): number {
    return this.terrain.heightAt(worldX, worldZ);
  }

  followUnit(id: number): void {
    this.followId = id;
    if (this.planet) this.planet.picker = id;
  }

  // The camera looks at this unit instead of the followed one while the
  // world draws it, the followed one's place otherwise; null ends it. A
  // free camera (a pan, a minimap look) still comes first.
  watchUnit(id: number | null): void {
    this.watchId = id;
  }

  // The champion whose sight this client is sent beside its own team's
  // (game/crew_watch.ts): the fog opens around it too; null for none.
  setSightOf(id: number | null): void {
    this.sightId = id;
  }

  // A Thornfray's game, by id: how what it fights over is drawn.
  setFrayGame(game: FrayGameId | null): void {
    this.planet?.setFrayGame(game);
  }

  // The team whose fog of war this client renders.
  setViewerTeam(team: number): void {
    this.viewerTeam = team;
  }

  // The role taken in front of the viewer (The Hunt): light on the ground
  // and up from it as the body swells.
  private crownGiant(x: number, z: number, color: number): void {
    this.vfx.rings.spawn(x, z, 6, color, 700, { alpha: 0.9, width: 0.16 });
    this.vfx.pillars.spawn(x, z, 1.6, 9, color, 900, 0.55);
    this.vfx.lightPulse(x, z, color, 3, 600);
    this.addShake(0.3 * this.sfxGain(x, z));
  }

  // A champion grew stronger by `steps` in front of the viewer.
  private strengthen(x: number, z: number, steps: number): void {
    const whole = Math.min(1, steps);
    this.vfx.rings.spawn(x, z, 1.8 + 1.4 * whole, CROWN_GOLD, 560, { alpha: 0.85, width: 0.14 });
    this.vfx.sparkBurst(x, 0.5, z, CROWN_GOLD, Math.round(18 * whole), 4, {
      life: 0.7,
      up: 7,
      gravity: 2,
    });
    if (whole < 1) return;
    this.vfx.pillars.spawn(x, z, 1, 6, CROWN_GOLD, 620, 0.45);
    this.vfx.lightPulse(x, z, CROWN_GOLD, 2, 420);
  }

  private look(team: TeamId): 0 | 1 {
    return teamLook(team, this.viewerTeam);
  }

  // The unit the player last ordered an attack on; null clears the reticle.
  setAttackTarget(id: number | null): void {
    this.attackTargetId = id;
  }

  // The enemy currently under the cursor; null clears the hover ring.
  setHoverTarget(id: number | null): void {
    this.hoverTargetId = id;
  }

  // Point the free camera at a world position (minimap look); on the
  // planet a sphere point, its y fourth.
  lookAtPoint(x: number, z: number, y?: number): void {
    if (this.planet && y !== undefined) ({ x, z } = this.planet.toLocal({ x, y, z }));
    const size = this.world.map.size;
    this.freeCam = new THREE.Vector3(
      Math.max(0, Math.min(size, x)),
      0,
      Math.max(0, Math.min(size, z)),
    );
  }

  // Return to following the player (Space).
  recenterCamera(): void {
    this.freeCam = null;
  }

  // Camera pan for touch drags: slides the free camera by a world-space
  // delta, starting from wherever the camera currently looks.
  panBy(dx: number, dz: number): void {
    const size = this.world.map.size;
    if (!this.freeCam) this.freeCam = new THREE.Vector3(this.camFocus.x, 0, this.camFocus.z);
    this.freeCam.x = Math.max(0, Math.min(size, this.freeCam.x + dx));
    this.freeCam.z = Math.max(0, Math.min(size, this.freeCam.z + dz));
  }

  // Camera pan for touch drags by two ground points, the one the finger
  // left and the one it is over: the plane's world delta, or on the
  // planet the delta between the two in the chart.
  panAlong(from: Vec2, to: Vec2): void {
    if (this.planet) {
      const a = this.planet.toLocal(from);
      const b = this.planet.toLocal(to);
      this.panBy(a.x - b.x, a.z - b.z);
      return;
    }
    this.panBy(from.x - to.x, from.z - to.z);
  }

  // Pinch zoom, sharing the wheel's bounds; a factor above 1 (fingers
  // spreading) zooms in.
  scaleZoom(factor: number): void {
    if (!(factor > 0)) return;
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom / factor));
  }

  // Touch has no hover: an armed cast feeds the finger position here, in
  // the stage's pixels, so the aim preview tracks it (the window
  // pointermove tracker skips touch).
  setPointerHint(x: number, y: number): void {
    this.pointerX = x;
    this.pointerY = y;
  }

  setAimWorld(p: Vec2 | null): void {
    this.aimWorldRaw = p ? { ...p } : null;
    if (p && this.planet && p.y !== undefined) p = this.planet.toLocal(p);
    this.aimWorld = p ? { x: p.x, z: p.z } : null;
  }

  // Forget the hint once the cast fires or cancels, or a finger left near a
  // screen edge would edge-pan the camera forever.
  clearPointerHint(): void {
    this.pointerX = -1;
    this.pointerY = -1;
  }

  // Lets the HUD veto edge panning while a modal (the shop) is open.
  setEdgePanGate(gate: () => boolean): void {
    this.edgePanGate = gate;
  }

  // Cast preview while an ability key is held: a range circle around the
  // caster plus the cast's shape (arrow, disc, or wedge) tracking the
  // cursor, all in the genre's targeting blue.
  showAimPreview(p: AimPreview): void {
    this.hideAimPreview();
    this.aimPreview = p;
    this.aimBlocked = false;
    const mat = (opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color: aimColor(false),
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    const add = (mesh: THREE.Mesh): THREE.Mesh => {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.12;
      this.scene.add(mesh);
      this.aimMeshes.push(mesh);
      return mesh;
    };
    if (p.castRange > 0.5)
      add(new THREE.Mesh(new THREE.RingGeometry(p.castRange - 0.12, p.castRange, 48), mat(0.55)));
    if (p.kind === 'skillshot' || p.kind === 'dash' || p.kind === 'crack') {
      const len = p.range ?? p.castRange;
      const width = Math.max(0.5, (p.radius ?? 0.3) * 2);
      const geo = new THREE.PlaneGeometry(width, len, 1, this.lineSegments(len));
      geo.translate(0, len / 2, 0);
      this.aimGuide = add(new THREE.Mesh(geo, mat(aimGuideOpacity(false))));
      if (p.focus?.kind === 'line') {
        const from = p.focus.from;
        const band = new THREE.PlaneGeometry(width, len - from, 1, this.lineSegments(len - from));
        band.translate(0, (len + from) / 2, 0);
        this.aimFocus = add(new THREE.Mesh(band, mat(0.55)));
      }
    } else if (p.kind === 'cone') {
      const half = p.halfAngle ?? Math.PI / 4;
      this.aimGuide = add(
        new THREE.Mesh(
          new THREE.CircleGeometry(p.range ?? p.castRange, 24, Math.PI / 2 - half, half * 2),
          mat(0.22),
        ),
      );
    } else if (p.kind === 'zone') {
      this.aimSpot = add(new THREE.Mesh(new THREE.CircleGeometry(p.radius ?? 1, 32), mat(0.25)));
    } else if (p.kind === 'champion_target') {
      const r = p.radius ?? 1;
      this.aimSpot = add(new THREE.Mesh(new THREE.RingGeometry(r - 0.14, r, 32), mat(0.5)));
    } else if (p.kind === 'wall') {
      // A bar as long as the rampart, riding the cursor, kept perpendicular
      // to the cast direction by updateAimPreview.
      this.aimSpot = add(new THREE.Mesh(new THREE.PlaneGeometry(p.length ?? 4, 0.5), mat(0.3)));
    } else if (p.kind === 'burst') {
      add(new THREE.Mesh(new THREE.CircleGeometry(p.radius ?? 1, 32), mat(0.18)));
    }
    if (p.focus?.kind === 'center') {
      const { inner, outer } = p.focus;
      this.aimSpot ??= add(new THREE.Mesh(new THREE.CircleGeometry(outer, 32), mat(0.2)));
      this.aimFocus = add(
        new THREE.Mesh(new THREE.RingGeometry(Math.max(0, inner - 0.13), inner, 40), mat(0.92)),
      );
    }
    if (this.aimFocus)
      (this.aimFocus.material as THREE.MeshBasicMaterial).color.setHex(FOCUS_COLOR);
  }

  // One-shot cast flash for INSTANT abilities (cone, burst, dash, targeted):
  // they spawn no projectile and no zone, so without this they read as
  // nothing happening. The shape mirrors the aim preview, in the ability's
  // school color, and fades through the shared markers list.
  spawnCastFx(p: AimPreview, color: number, from: Vec2, aim: Vec2): void {
    if (this.planet) {
      if (from.y !== undefined) from = this.planet.toLocal(from);
      if (aim.y !== undefined) aim = this.planet.toLocal(aim);
    }
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    let mesh: THREE.Mesh;
    const dx = aim.x - from.x;
    const dz = aim.z - from.z;
    if (p.kind === 'cone') {
      const half = p.halfAngle ?? Math.PI / 4;
      const geo = new THREE.CircleGeometry(
        p.range ?? p.castRange,
        20,
        Math.PI / 2 - half,
        half * 2,
      );
      mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(dx, dz) + Math.PI;
      mesh.position.set(from.x, 0.14, from.z);
    } else if (p.kind === 'burst') {
      mesh = new THREE.Mesh(new THREE.CircleGeometry(p.radius ?? 1.5, 28), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(from.x, 0.14, from.z);
    } else if (p.kind === 'dash') {
      const len = Math.min(p.range ?? p.castRange, Math.hypot(dx, dz) || 1);
      const geo = new THREE.PlaneGeometry(0.7, len, 1, this.lineSegments(len));
      geo.translate(0, len / 2, 0);
      mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(dx, dz) + Math.PI;
      mesh.position.set(from.x, 0.14, from.z);
    } else {
      // enemy_target / self_or_ally: a bright ring where the cast resolved.
      mesh = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.1, 24), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(aim.x, 0.14, aim.z);
    }
    this.scene.add(mesh);
    mesh.position.y += this.groundHeight(mesh.position.x, mesh.position.z);
    this.markers.push({ mesh, material: mat, bornAt: performance.now(), grow: true });
    // Dashes leave a short trail of fading glow dots along the path.
    if (p.kind === 'dash') {
      const len = Math.min(p.range ?? p.castRange, Math.hypot(dx, dz) || 1);
      const d = Math.hypot(dx, dz) || 1;
      for (let i = 1; i <= 3; i++) {
        const k = (len * i) / 4;
        const dotMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.35, 12), dotMat);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(from.x + (dx / d) * k, 0.13, from.z + (dz / d) * k);
        dot.position.y += this.groundHeight(dot.position.x, dot.position.z);
        this.scene.add(dot);
        this.markers.push({ mesh: dot, material: dotMat, bornAt: performance.now(), grow: true });
      }
    }
  }

  // How many cuts a flat strip `len` long gets along its length: one on
  // the plane, a cut every meter and a half on the planet, whose vertex
  // bend can only curve a strip where it has vertices.
  private lineSegments(len: number): number {
    return this.planet ? Math.max(1, Math.min(96, Math.ceil(len / 1.5))) : 1;
  }

  // A soft-edged diamond for mark pips; built once.
  private diamondTexture(): THREE.Texture {
    if (this.markTexture) return this.markTexture;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const g = canvas.getContext('2d');
    if (g) {
      g.shadowColor = 'rgba(255,255,255,0.9)';
      g.shadowBlur = 4;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(16, 3);
      g.lineTo(29, 16);
      g.lineTo(16, 29);
      g.lineTo(3, 16);
      g.closePath();
      g.fill();
    }
    this.markTexture = new THREE.CanvasTexture(canvas);
    return this.markTexture;
  }

  hideAimPreview(): void {
    this.aimWorld = null;
    this.aimWorldRaw = null;
    this.aimBlocked = false;
    for (const m of this.aimMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.aimMeshes = [];
    this.aimGuide = null;
    this.aimSpot = null;
    this.aimFocus = null;
    this.aimPreview = null;
  }

  // Follows the caster and the cursor each frame while a preview is up.
  private updateAimPreview(): void {
    if (!this.aimPreview) return;
    const self = this.followId !== null ? this.tracked.get(this.followId) : undefined;
    if (!self) return;
    const sx = self.mesh.position.x;
    const sz = self.mesh.position.z;
    for (const m of this.aimMeshes) {
      if (m === this.aimSpot) continue;
      m.position.x = sx;
      m.position.z = sz;
      m.position.y = this.groundHeight(sx, sz) + 0.12;
    }
    // The aim in the world's space, then in the renderer's own.
    const worldAim =
      this.aimWorldRaw ??
      (this.pointerX >= 0 ? this.groundPointAt(this.pointerX, this.pointerY) : null);
    const cursor =
      this.aimWorld ??
      (worldAim && this.planet && worldAim.y !== undefined
        ? this.planet.toLocal(worldAim)
        : worldAim);
    if (!cursor || !worldAim) return;
    const blocked = this.aimPreview.refused?.(worldAim) ?? false;
    if (blocked !== this.aimBlocked) {
      this.aimBlocked = blocked;
      for (const m of this.aimMeshes) {
        const color = !blocked && m === this.aimFocus ? FOCUS_COLOR : aimColor(blocked);
        (m.material as THREE.MeshBasicMaterial).color.setHex(color);
      }
      // The path itself reads stronger while it is refused.
      if (this.aimGuide) {
        (this.aimGuide.material as THREE.MeshBasicMaterial).opacity = aimGuideOpacity(blocked);
      }
    }
    const dx = cursor.x - sx;
    const dz = cursor.z - sz;
    if (this.aimGuide && Math.hypot(dx, dz) > 0.05) {
      // PlaneGeometry extends +y pre-rotation, which maps to -z flat; flip.
      this.aimGuide.rotation.z = Math.atan2(dx, dz) + Math.PI;
      if (this.aimFocus && !this.aimSpot) this.aimFocus.rotation.z = this.aimGuide.rotation.z;
    }
    if (this.aimSpot) {
      const d = Math.hypot(dx, dz);
      const max = this.aimPreview.castRange;
      const k = d > max && d > 0 ? max / d : 1;
      this.aimSpot.position.set(sx + dx * k, 0.12, sz + dz * k);
      this.aimSpot.position.y += this.groundHeight(
        this.aimSpot.position.x,
        this.aimSpot.position.z,
      );
      if (this.aimFocus) this.aimFocus.position.copy(this.aimSpot.position);
      if (this.aimGuide && this.aimPreview.kind === 'dash') {
        this.aimGuide.scale.y = max > 0 ? Math.min(1, d / max) : 0;
      }
      // The wall bar stays perpendicular to the cast direction, exactly the
      // orientation the sim will give the rampart.
      if (this.aimPreview.kind === 'wall' && d > 0.05) {
        this.aimSpot.rotation.z = Math.atan2(dx, dz) + Math.PI;
      }
    }
  }

  // Edge pan: holding the cursor near a screen edge slides the free camera,
  // MOBA style. Starts from wherever the camera currently looks.
  private updateFreeCam(dtMs: number, followPos: THREE.Vector3 | null): void {
    const EDGE_PX = 28;
    if (this.pointerX < 0 || !this.edgePanGate()) return;
    const rect = this.canvasRect();
    // Clamp instead of rejecting: a pointer past the window edge counts as
    // sitting ON that edge, so panning continues outside the window.
    const x = Math.max(0, Math.min(rect.width, this.pointerX - rect.left));
    const y = Math.max(0, Math.min(rect.height, this.pointerY - rect.top));
    let dx = 0;
    let dz = 0;
    if (x < EDGE_PX) dx -= 1;
    else if (x > rect.width - EDGE_PX) dx += 1;
    // +z runs up the screen (the scene mirror), so the top edge pans to +z.
    if (y < EDGE_PX) dz += 1;
    else if (y > rect.height - EDGE_PX) dz -= 1;
    if (dx === 0 && dz === 0) return;
    if (!this.freeCam) {
      const size = this.world.map.size;
      this.freeCam = this.lens.moving
        ? new THREE.Vector3(this.camFocus.x, 0, this.camFocus.z)
        : (followPos ?? new THREE.Vector3(size / 2, 0, size / 2)).clone();
    }
    const size = this.world.map.size;
    const speed = 0.032 * this.zoom;
    this.freeCam.x = Math.max(0, Math.min(size, this.freeCam.x + dx * speed * dtMs));
    this.freeCam.z = Math.max(0, Math.min(size, this.freeCam.z + dz * speed * dtMs));
  }

  // Where the canvas stands in the stage's pixels (game/match_stage.ts):
  // its client rect on a page standing straight, the stage's whole box on
  // a turned one.
  private canvasRect(): { left: number; top: number; width: number; height: number } {
    return this.canvasAt.get();
  }

  // Projects a world point to screen pixels, the stage's (the page's while
  // it stands straight); null when behind the camera. Used by screen-space
  // picking so clicks land on visible bodies, and to place what is drawn
  // over the canvas.
  // On the planet the ground point is a sphere point: its y comes fourth
  // (`groundY`), and a point behind the planet or past the view's reach
  // projects to nothing.
  projectToScreen(
    x: number,
    y: number,
    z: number,
    groundY?: number,
  ): { x: number; y: number } | null {
    if (this.planet) {
      if (groundY !== undefined) return this.planet.projectSphere({ x, y: groundY, z }, y);
      const w = this.planet.bentWorld(x, y + this.groundHeight(x, z), z);
      if (this.planet.occluded(w)) return null;
      const pv = w.project(this.camera);
      if (pv.z > 1) return null;
      const r = this.canvasRect();
      return { x: r.left + ((pv.x + 1) / 2) * r.width, y: r.top + ((1 - pv.y) / 2) * r.height };
    }
    const v = new THREE.Vector3(x, y + this.groundHeight(x, z), this.sceneZ(z)).project(
      this.camera,
    );
    if (v.z > 1) return null;
    const rect = this.canvasRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  }

  private readonly plateBoxes: PlateBox[] = [];
  private readonly visiblePlates: ChampionPlate[] = [];

  private placePlates(): void {
    this.plateBoxes.length = this.visiblePlates.length = 0;
    for (const [id, t] of this.tracked) {
      if (!t.plate || !t.mesh.visible || !t.overhead.visible) continue;
      const { x, y, z } = t.mesh.position;
      const scale = t.mesh.scale.y;
      const { scale: over, lift } = t.size.over;
      const height = y + (lift + t.barY * over) * scale;
      const point = this.planet
        ? this.planet.bentWorld(x, height, z)
        : new THREE.Vector3(x, height, this.sceneZ(z));
      point.applyMatrix4(this.camera.matrixWorldInverse);
      if (point.z >= -this.camera.near || scale <= 0) continue;
      const marked = id === this.planet?.marked;
      const room = marked ? this.labelRoom() : 0;
      const at = t.plate.project(point, scale * over, id === this.followId, marked, room);
      this.plateBoxes.push(at);
      this.visiblePlates.push(t.plate);
    }
    separatePlates(this.plateBoxes);
    for (const plate of this.visiblePlates) plate.place();
  }

  // The room the hunter's word takes over its plate, in the plates' units
  // (ui/fray_marks.ts draws it, smaller on a phone).
  private labelRoom(): number {
    const px = this.viewHeight < 500 ? 42 : 56;
    return (px * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.viewHeight;
  }

  // Height to clear the name at the play camera angle (lane arrow, ADR 0026).
  // Null for a unit not drawn yet.
  overheadTop(id: number): number | null {
    const t = this.tracked.get(id);
    if (!t) return null;
    // The hunter's plate may stand off another's: its label goes with it.
    const lift = id === this.planet?.marked ? (t.plate?.liftM ?? 0) * LIFT_TILT : 0;
    return t.size.overhead(t.barY + 1.8 * plateScale(this.viewHeight) + lift);
  }

  // Move orders converge on a point. Colored flashes keep the ring.
  // On the planet the point is a sphere point, its y fourth.
  flashMarker(x: number, z: number, color?: number, y?: number): void {
    if (this.planet && y !== undefined) ({ x, z } = this.planet.toLocal({ x, y, z }));
    const move = color === undefined;
    const material = new THREE.MeshBasicMaterial({
      color: color ?? 0xffffff,
      vertexColors: move,
      toneMapped: !move,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(move ? this.moveGeometry : this.markerGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, this.groundHeight(x, z) + 0.15, z);
    this.scene.add(mesh);
    this.markers.push({ mesh, material, bornAt: performance.now() });
  }

  // One-shot combat notes from world events: gold popups over the followed
  // champion, cast flashes on visible casters.
  onCombatNotes(notes: CombatNotes): void {
    const self = this.followId !== null ? this.world.units.get(this.followId) : undefined;
    for (const amount of notes.golds) {
      playSfx('gold');
      if (self) this.fct.spawn(`+${amount}g`, '#ffd94a', self.pos.x, 3.4, self.pos.z, 0.9);
    }
    if (notes.crescentShots?.length) {
      // Sight was checked at firing time. A dead target may already be gone.
      for (const f of this.world.map.fountains) {
        if (!f.crescent) continue;
        const volley = notes.crescentShots.filter((s) => s.team === f.team);
        if (!volley.length) continue;
        crescentVolley(
          this.vfx,
          f.crescent,
          volley,
          notes.crescentShots.length > 5,
          this.viewerTeam,
        );
        let gain = 0;
        for (const shot of volley) gain = Math.max(gain, this.sfxGain(shot.x, shot.z));
        if (gain > 0) playSfx('towershot', gain);
      }
    }
    // A tower takes aim: the gather at its crown fills over the whole aim,
    // and for the champion it aims at, its reach turns red and the ticks count down.
    for (const aim of notes.aims ?? []) {
      const t = this.tracked.get(aim.unitId);
      const topY = t?.mesh.userData.topY;
      if (!t?.mesh.visible || typeof topY !== 'number') continue;
      const now = performance.now();
      const crownY = this.groundHeight(t.curr.x, t.curr.z) + crownHeight(topY);
      this.towerShots.charge(aim.unitId, t.curr.x, crownY, t.curr.z, AIM_S, now);
      if (aim.targetId !== this.followId) continue;
      this.towerReach.noteAim(aim.unitId, crownY, now);
      // Three ticks, each sooner than the last, while it still stands there.
      playSfx('tick');
      AIM_TICKS_S.forEach((s, i) => {
        this.vfx.schedule(s * 1000, () => {
          if (this.towerReach.aiming(aim.unitId)) playSfx('tick', 1, { pitch: 1.2 + 0.2 * i });
        });
      });
    }
    // Auto-attack swings: the attacker snaps to face its target and lunges,
    // so kiting (attack while retreating) visibly lands hits.
    for (const atk of notes.attacks) {
      const t = this.tracked.get(atk.unitId);
      const attacker = this.world.units.get(atk.unitId);
      const target = this.world.units.get(atk.targetId);
      paintEffects(this.vfx, unitPaint(this.world.units, atk.unitId));
      if (!t?.mesh.visible) continue;
      // A wight's blow is its own clip: no lunge, no swing of air, and the
      // sixteen of a pack strike too often for a spark each.
      if (t.kind === 'wight') {
        if (target) t.yaw = Math.atan2(target.pos.x - t.curr.x, target.pos.z - t.curr.z);
        if (attacker) {
          const now = performance.now();
          const windup = attacker.pendingAttack
            ? Math.max(0.01, attacker.pendingAttack.resolveAt - this.world.time)
            : strikeWindupSeconds(attacker, attacker.stats.attackSpeed);
          t.swingUntil = now + windup * 1000 + RECOVERY_MS;
          this.wights.strike(atk.unitId, windup * 1000, now);
        }
        continue;
      }
      t.embers?.swing(() => this.world.units.get(atk.targetId)?.pos ?? null);
      if (isStill(t.kind)) {
        // A building neither turns toward what it shoots nor hops at it
        // (src/render/structure_fire.ts): the cue that it fired is the
        // gather at its crown, where its bolt is born, peaking on the
        // windup's beat. The next gather is started ahead of the next
        // shot so it fills at the authored pace; a tower that stops
        // shooting lets it die down.
        const topY = t.mesh.userData.topY;
        if (typeof topY === 'number' && attacker) {
          const now = performance.now();
          const windupS = attackWindupSeconds(attacker.stats.attackSpeed, false);
          const crownY = this.groundHeight(t.curr.x, t.curr.z) + crownHeight(topY);
          this.towerShots.confirm(atk.unitId, t.curr.x, crownY, t.curr.z, windupS, now);
          const towerId = atk.unitId;
          this.vfx.schedule(nextChargeDelayS(attacker.stats.attackSpeed) * 1000, () => {
            const tt = this.tracked.get(towerId);
            if (!tt?.mesh.visible || !this.world.units.has(towerId)) return;
            this.towerShots.charge(
              towerId,
              tt.curr.x,
              crownY,
              tt.curr.z,
              CHARGE_S,
              performance.now(),
            );
          });
        }
      } else {
        const windup = attacker?.pendingAttack
          ? Math.max(0.01, attacker.pendingAttack.resolveAt - this.world.time)
          : attacker
            ? strikeWindupSeconds(attacker, attacker.stats.attackSpeed)
            : 0.2;
        t.swingWindup = windup * 1000;
        t.bowAimUntil = undefined;
        t.swingUntil = performance.now() + t.swingWindup + RECOVERY_MS;
        // These melee clips transfer weight over planted boots in the clip itself.
        t.swingReach = championVisualDef(attacker?.championId ?? null)?.strike
          ? 0
          : attacker && attacker.stats.attackRange > RANGED_THRESHOLD
            ? 0.08
            : 0.28;
        this.creatureVisuals.get(atk.unitId)?.playAttack(windup, atk.voidmaulAttack);
        this.championVisuals.get(atk.unitId)?.playAttack(windup);
        if (target) {
          const dx = target.pos.x - t.curr.x;
          const dz = target.pos.z - t.curr.z;
          const d = Math.hypot(dx, dz) || 1;
          t.swingDir = { x: dx / d, z: dz / d };
          t.yaw = Math.atan2(dx, dz);
        }
      }
      // Every visible swing is audible; other units fade with distance so
      // a nearby fight has a soundtrack without the whole map whipping air.
      // A champion whose model carries a gun cracks like a rifle, not a
      // whip (a muzzle alone is any projectile's origin, Sylra's staff tip
      // included); a forged champion's creator may have picked its sound.
      const firearm =
        attacker?.kind === 'champion' && championVisualDef(attacker.championId)?.firearm === true;
      const attackerDef =
        attacker?.kind === 'champion' && attacker.championId
          ? this.world.championDef(attacker.championId)
          : null;
      // Buildings have a firing cue. Epic creatures have a warning of their own.
      if (!isStill(t.kind)) {
        const epic = attacker?.kind === 'warden' || attacker?.kind === 'creature';
        const swing = windupSoundOf(attackerDef, firearm);
        // The attack note starts the animation. Fire on its strike frame,
        // even at point-blank range where a tracer may last under one tick.
        if (firearm && swing.name === 'gunshot') {
          const shooter = atk.unitId;
          const release = t.swingUntil;
          this.vfx.schedule(
            t.swingWindup,
            () => {
              const u = this.world.units.get(shooter);
              const current = this.tracked.get(shooter);
              if (
                !u ||
                u.dead ||
                !current?.mesh.visible ||
                current.swingUntil !== release ||
                isStunned(u, this.world.time) ||
                isFumbled(u, this.world.time)
              )
                return;
              const { x, z } = current.curr;
              const own = shooter === this.followId;
              playSfx('gunshot', own ? 1 : 0.59 * this.sfxGain(x, z), {
                pan: own ? 0 : this.sfxPan(x, z),
              });
            },
            true,
          );
        } else
          playSfx(
            attacker?.kind === 'warden'
              ? 'warden_swing'
              : attacker?.creatureId === 'pyrefang'
                ? 'pyrefang_snap'
                : attacker?.creatureId === 'voidmaul'
                  ? 'voidmaul_lift'
                  : swing.name,
            atk.unitId === this.followId
              ? 1
              : (epic ? 0.78 : attacker?.kind === 'champion' ? 0.59 : 0.2) *
                  this.sfxGain(t.curr.x, t.curr.z),
            {
              pan: atk.unitId === this.followId ? 0 : this.sfxPan(t.curr.x, t.curr.z),
              pitch: swing.pitch,
            },
          );
      }
      // Melee autos never reach the projectile-impact path; schedule the
      // contact spark on the sim's own strike beat (the attack windup), so
      // the flash lands exactly when the damage does.
      if (
        attacker &&
        target &&
        attacker.creatureId !== 'voidmaul' &&
        attacker.stats.attackRange <= RANGED_THRESHOLD
      ) {
        if (attacker.kind === 'champion' && attacker.championId && t.mesh.visible) {
          const reach = Math.hypot(target.pos.x - t.curr.x, target.pos.z - t.curr.z);
          meleeCut(this.vfx, t.mesh, attacker.championId, t.swingWindup, reach, () => {
            const actor = this.world.units.get(atk.unitId);
            return !!actor && !actor.dead && !isStunned(actor, this.world.time);
          });
        }
        // Our swing can still be interrupted or dodged. Wait for its
        // actual damage below before showing contact with a champion.
        if (
          notes.combat !== undefined &&
          atk.unitId === this.followId &&
          attacker.kind === 'champion' &&
          (target.kind === 'champion' || target.kind === 'post')
        )
          continue;
        const targetId = atk.targetId;
        const sparkColor =
          attacker.kind === 'warden'
            ? 0xeacaff
            : attacker.kind === 'camp'
              ? 0xeeba77
              : (TEAM_LIGHT[this.look(attacker.team)] ?? 0xffffff);
        this.vfx.schedule(
          t.swingWindup,
          () => {
            const tt = this.tracked.get(targetId);
            if (!tt?.mesh.visible) return;
            const px = tt.mesh.position.x;
            const pz = tt.mesh.position.z;
            const actor = this.tracked.get(atk.unitId);
            const striker = this.world.units.get(atk.unitId);
            if (
              !actor?.mesh.visible ||
              !striker ||
              striker.dead ||
              isStunned(striker, this.world.time)
            )
              return;
            const from = actor.mesh.position;
            if (attacker.kind === 'warden') {
              this.vfx.onSound('jade_step', px, pz);
              this.vfx.sparkBurst(px, 0.59, pz, 0x93f1cf, 7, 3.8, { life: 0.29, size: 0.27 });
              this.vfx.rings.spawn(px, pz, 1.02, 0xc3acff, 250, { width: 0.13, alpha: 0.67 });
            } else if (attacker.creatureId === 'pyrefang') {
              this.vfx.onSound('cinder_land', px, pz);
              this.vfx.rings.spawn(px, pz, 1.12, 0xff963a, 260, { width: 0.13, alpha: 0.68 });
            } else if (attacker.kind === 'camp') {
              this.vfx.onSound('grove_impact', px, pz);
            }
            const strike = strikePoint(
              attacker.championId,
              actor.mesh,
              this.championVisuals.get(attacker.id),
            );
            this.vfx.contact(
              strike?.x ?? px,
              strike?.z ?? pz,
              px - from.x,
              pz - from.z,
              sparkColor,
              attacker.kind === 'champion' ? 1 : 0.7,
              strike ? strike.y - from.y : undefined,
            );
          },
          true,
        );
      }
      // Tower fire is unmistakable: a red flash on the victim and a heavy
      // bolt sound when it is shooting YOU.
      if (attacker?.kind === 'tower' && target) {
        this.flashMarker(target.pos.x, target.pos.z, 0xff5a3a);
        if (atk.targetId === this.followId) {
          playSfx('towershot');
          this.towerReach.noteShot(atk.unitId, performance.now());
        }
      }
    }
    paintEffects(this.vfx, null);
    for (const slam of notes.voidmaulSlams ?? []) {
      const t = this.tracked.get(slam.unitId);
      const point = this.planet ? this.planet.toLocal(slam) : slam;
      // The stones the sim lands (combat/voidmaul_stones.ts), from the same
      // ring and contact, brought into the scene.
      const site = (this.planet?.base.map.rings ?? this.world.map.rings)?.find(
        (r) => creatureOfRing(r.id).id === 'voidmaul',
      );
      const home = site ? { center: copy(site), radius: site.r } : null;
      const stones = voidmaulStones(
        slam,
        slam.radius,
        stoneArena(home, slam, slam.radius),
        slam.paws,
      ).map((s) => ({
        ...s,
        origin: this.planet ? this.planet.toLocal(s.origin) : s.origin,
        target: this.planet ? this.planet.toLocal(s.target) : s.target,
      }));
      this.voidmaulImpacts.start(
        slam,
        this.world.time,
        new THREE.Vector3(point.x, this.groundHeight(point.x, point.z), point.z),
        t?.mesh.visible === true,
        t?.yaw ?? 0,
        voidmaulArenaForImpact(
          this.planet?.base.map.rings ?? this.world.map.rings,
          (x, z) => this.groundHeight(x, z),
          this.planet ? (center) => this.planet!.toLocal(center) : undefined,
        ),
        stones,
      );
    }
    // A trade of places: the thread of lamplight between the two spots.
    // The sim already moved both, so each one's `curr` is the other one's
    // old spot. Online, an end the viewer cannot see is not in the world:
    // the thread runs from the seen one's old spot to where it stands now,
    // the same two spots.
    for (const swap of notes.swaps ?? []) {
      const a = this.tracked.get(swap.unitId);
      const b = this.tracked.get(swap.otherId);
      const seenA = a?.mesh.visible === true;
      const seenB = b?.mesh.visible === true;
      const end = seenA ? a : seenB ? b : undefined;
      if (!end) continue;
      const other = seenA && seenB ? b!.curr : end.prev;
      paintEffects(this.vfx, unitPaint(this.world.units, swap.unitId));
      const source = this.world.units.get(swap.unitId);
      const target = this.world.units.get(swap.otherId);
      const stead =
        source?.championId === 'ysmer' &&
        notes.casts.some((c) => c.unitId === swap.unitId && c.key === 'R');
      // In My Stead takes both of them in a lantern (vfx/ysmer_stead.ts); a
      // foe's stays shut while it is held where the trade left it.
      const [hers, theirs] = seenA ? [end.curr, other] : [other, end.curr];
      const foe = steadFoe(source?.team, target?.team, this.viewerTeam);
      const held = (at: Vec2) => {
        const t = this.tracked.get(swap.otherId);
        const u = this.world.units.get(swap.otherId);
        if (!t || !u || !(t.mesh.visible || u.dead)) return steadHolds(null, at);
        const rooted = isRooted(u, this.world.time);
        return steadHolds({ dead: u.dead, rooted, x: t.curr.x, z: t.curr.z }, at);
      };
      if (!stead || !steadTrade(this.vfx, hers, theirs, foe ? held : undefined)) {
        // Any other trade, or one cast before the lanterns' file is in.
        tradeThread(this.vfx, end.curr.x, end.curr.z, other.x, other.z);
        if (stead && seenA) blessing(this.vfx, a.mesh, 'halo');
        if (stead && seenB && target) blessing(this.vfx, b.mesh, foe ? 'snare' : 'halo');
        // The lanterns sound for themselves.
        playSfx('chime', 0.8 * this.sfxGain(end.curr.x, end.curr.z));
      }
      paintEffects(this.vfx, null);
    }
    // The viewer's own damage dealt: a crack sound plus numbers over the
    // victim, scaled and recolored by how big the hit is.
    let strongest = 0;
    let impactPan = 0;
    for (const hit of notes.hits) {
      if (hit.amount < 1) continue;
      // Claimed: the deferred hp-delta pass must not print this victim's
      // damage a second time this tick.
      this.selfHitTargets.add(hit.targetId);
      const t = this.tracked.get(hit.targetId);
      const victim = this.world.units.get(hit.targetId);
      if (!t || !victim || !t.mesh.visible) continue;
      if (hit.strike && self && self.stats.attackRange <= RANGED_THRESHOLD) {
        const actor = this.tracked.get(self.id);
        if (actor?.mesh.visible) {
          const { x, z } = t.mesh.position;
          const from = actor.mesh.position;
          const color =
            self.championId === 'dain'
              ? 0xffae59
              : self.championId === 'korrath'
                ? 0x9fe5ff
                : (TEAM_LIGHT[this.look(self.team)] ?? 0xffffff);
          const strike = strikePoint(
            self.championId,
            actor.mesh,
            this.championVisuals.get(self.id),
          );
          // The team colour of a plain contact stays the team's.
          paintEffects(
            this.vfx,
            self.championId === 'dain' || self.championId === 'korrath'
              ? unitPaint(this.world.units, self.id)
              : null,
          );
          this.vfx.contact(
            strike?.x ?? x,
            strike?.z ?? z,
            x - from.x,
            z - from.z,
            color,
            1.15,
            strike ? strike.y - from.y : undefined,
          );
          paintEffects(this.vfx, null);
        }
      }
      if (hit.amount > strongest) {
        strongest = hit.amount;
        impactPan = this.sfxPan(victim.pos.x, victim.pos.z);
      }
      const bigness = Math.min(1, hit.amount / Math.max(1, victim.maxHp * 0.15));
      this.fct.spawnDamage(
        `h${hit.targetId}`,
        hit.amount,
        bigness > 0.65 ? '#ffb648' : '#ffe9a8',
        victim.pos.x,
        t.size.overhead(t.barY) + 1.4,
        victim.pos.z,
        0.85 + bigness * 0.6,
      );
    }
    if (strongest > 0) {
      const def = self?.championId ? this.world.championDef(self.championId) : null;
      const weapon = attackSoundOf(def, !!championVisualDef(self?.championId ?? null)?.firearm);
      const weight = Math.min(1, strongest / Math.max(1, self?.stats.ad ?? 80));
      playSfx(contactSoundOf(weapon), 0.85 + 0.15 * weight, {
        pan: impactPan,
        pitch: 1.07 - 0.16 * weight,
      });
    }
    for (const miss of notes.misses ?? []) {
      const t = this.tracked.get(miss.targetId) ?? this.tracked.get(miss.unitId);
      const at = this.world.units.get(miss.targetId) ?? this.world.units.get(miss.unitId);
      if (!t || !at || !t.mesh.visible) continue;
      this.fct.spawn('Miss', '#f2dcae', at.pos.x, t.barY + 1.4, at.pos.z, 0.75);
    }
    for (const cast of notes.casts) {
      const caster = this.world.units.get(cast.unitId);
      if (!caster) continue;
      // Offline guard: never flash a cast the viewer's team cannot see.
      if (!this.world.isVisible(this.viewerTeam, cast.unitId)) continue;
      const t = this.tracked.get(cast.unitId);
      const paint = unitPaint(this.world.units, cast.unitId);
      paintEffects(this.vfx, paint);
      const others = cast.unitId !== this.followId;
      // The local player's own casts already played their school sound in
      // boot; everyone else's fade with distance.
      const gain = others ? 0.7 * this.sfxGain(caster.pos.x, caster.pos.z) : 0;
      let color = caster.team === this.viewerTeam ? 0x9dbcf5 : 0xf5a3a3;
      // With the key on the wire the flash wears the spell's own school
      // color, and the catalog can fire its authored cast effect.
      if (cast.key && caster.championId) {
        const def = this.world.championDef(caster.championId)?.abilities[cast.key];
        if (def) {
          color = schoolColorOf(def.spec, def.look).main;
          if (others)
            playCastSfx(
              castSoundOf(def, `${caster.championId}_${cast.key}`),
              gain,
              this.sfxPan(caster.pos.x, caster.pos.z),
            );
          const vis = spellVisualOf(`${caster.championId}_${cast.key}`, this.world);
          const pursuit =
            cast.recast && def.recast && 'toSworn' in def.recast ? def.recast.toSworn : undefined;
          const instant = !(def.windup && def.windup > 0);
          if (
            t &&
            caster.championId === 'ysmer' &&
            cast.key === 'W' &&
            Math.hypot(t.curr.x - t.prev.x, t.curr.z - t.prev.z) > 0.85
          ) {
            tradeThread(this.vfx, t.prev.x, t.prev.z, t.curr.x, t.curr.z);
          }
          // The first visible dash step gives the punch and guard their
          // facing before the effect samples it, even on a turn from rest.
          if (
            t &&
            (championVisualDef(caster.championId)?.faceStep ||
              championVisualDef(caster.championId)?.flight?.instant) &&
            (def.spec.kind === 'dash' || pursuit)
          ) {
            const dx = t.curr.x - t.prev.x;
            const dz = t.curr.z - t.prev.z;
            if (Math.hypot(dx, dz) > 0.02) t.yaw = Math.atan2(dx, dz);
          }
          if (t && championVisualDef(caster.championId)?.impactAim) {
            t.yaw = heavyCastYaw(this.world, caster, cast.key) ?? t.yaw;
            t.bowAimUntil = performance.now() + 1000 * (def.windup ?? 2 / 24);
          }
          if (vis?.castFx && instant) {
            const yaw = t?.yaw ?? 0;
            // The sim already moved a blink's caster: `prev` is where the
            // viewer last saw them, the cast's true origin.
            vis.castFx(
              this.vfx,
              caster.pos.x,
              caster.pos.z,
              Math.sin(yaw),
              Math.cos(yaw),
              schoolColorOf(def.spec),
              t?.prev.x,
              t?.prev.z,
              t
                ? {
                    holder: t.mesh,
                    muzzle: () => weaponPoint(this.scene, this.championVisuals.get(cast.unitId)),
                    at: () => {
                      const u = this.world.units.get(cast.unitId);
                      return u && !u.dead ? { x: u.pos.x, z: u.pos.z } : null;
                    },
                  }
                : undefined,
            );
          } else if (
            others &&
            instant &&
            ['cone', 'burst', 'dash', 'enemy_target', 'self_or_ally'].includes(def.spec.kind)
          ) {
            // Other champions' instant abilities spawn no projectile and no
            // zone; give them the same shape flash the local player gets,
            // aimed along the caster's facing.
            const yaw = t?.yaw ?? 0;
            const spec = def.spec as { radius?: number; range?: number; halfAngle?: number };
            this.spawnCastFx(
              {
                castRange: def.castRange,
                kind: def.spec.kind,
                radius: spec.radius,
                range: spec.range,
                halfAngle: spec.halfAngle,
              },
              paint?.hex(color) ?? color,
              { x: caster.pos.x, z: caster.pos.z },
              { x: caster.pos.x + Math.sin(yaw), z: caster.pos.z + Math.cos(yaw) },
            );
          }
          // The sim shields the ally nearest the aim point, which sits up
          // to the cast range away, within the search radius of it.
          if (vis?.shield && def.spec.kind === 'self_or_ally') {
            this.attachShieldFx(caster, def.castRange + def.spec.searchRadius, vis);
          }
          if (t) {
            t.castUntil = performance.now() + 420;
            // A gauntlet still in flight can point away from the Sworn.
            if (pursuit) t.bowAimUntil = undefined;
            else this.aimCast(t, caster, cast.key);
          }
          const visual = this.championVisuals.get(cast.unitId);
          const spec = def.spec;
          if (pursuit) visual?.playCast(cast.key, vaultDuration(caster, pursuit.speed, t), true);
          else if (instant && spec.kind === 'dash' && spec.speed) {
            visual?.playCast(cast.key, vaultDuration(caster, spec.speed, t));
            // A short hop can land before any snapshot shows its trail.
            if (!traveling(caster))
              t?.duel?.land(`${caster.championId}_${cast.key}`, this.vfx, caster.pos);
          } else visual?.playCast(cast.key);
        }
      } else if (others) {
        // Sigils and unknown keys: the shared whoosh, attenuated.
        playSfx('cast', gain);
      }
      if (caster.championId !== 'ashvyn' && caster.championId !== 'fenn')
        this.flashMarker(caster.pos.x, caster.pos.z, paint?.hex(color) ?? color);
      // A quick body pulse on the caster sells the cast without a rig.
      if (t && !championVisualDef(caster.championId)?.skipCastPulse)
        t.pulseUntil = performance.now() + 280;
    }
    paintEffects(this.vfx, null);
  }

  // The chains are Ashvyn's, and a root does not say whose on a mirror: the
  // first Ashvyn seen across from the bound one is taken for the archer.
  private paintOfPinner(bound: number): Paint | null {
    for (const u of this.world.units.values()) {
      if (u.championId === 'ashvyn' && u.team !== bound) return paintOf(u.championId, u.skin);
    }
    return null;
  }

  // Unlike autos, cast notes carry no target. Read the visible telegraph
  // or the actual shot, and leave facing alone if the snapshot lacks it.
  private aimCast(t: TrackedUnit, caster: Readonly<Unit>, key: AbilityKey): void {
    const def = championVisualDef(caster.championId);
    if (!def?.castAim) return;
    const source = def.castAim[key];
    const tag = `${caster.championId}_${key}`;
    t.bowAimUntil = undefined;
    let aim: Vec2 | undefined;
    if (source === 'pending') aim = caster.pendingSpell?.aim;
    if (source === 'shot') {
      for (const p of this.world.projectiles.values()) {
        if (p.sourceId === caster.id && p.vfx === tag) aim = p.pos;
      }
    }
    if (source === 'zone') {
      for (const z of this.world.zones.values()) {
        if (
          z.sourceId === caster.id &&
          z.vfx === tag &&
          (!this.world.zoneSeen || this.world.zoneSeen(this.viewerTeam, z))
        )
          aim = z.pos;
      }
    }
    if (!aim) return;
    const dx = aim.x - caster.pos.x;
    const dz = aim.z - caster.pos.z;
    if (Math.hypot(dx, dz) < 0.01) return;
    t.yaw = Math.atan2(dx, dz);
    const release = def.authoredTiming?.spellRelease?.[key] ?? 0;
    t.bowAimUntil = performance.now() + release * 1000;
  }

  // Hangs a catalog shield body on whoever the sim gave the shield to
  // (shield_holder.ts), dropping any earlier one the holder still wore.
  private attachShieldFx(caster: ShieldCandidate, searchRadius: number, vis: SpellVisual): void {
    if (!vis.shield) return;
    const holder = pickShieldHolder(
      caster,
      this.world.units.values() as Iterable<ShieldCandidate>,
      searchRadius,
      this.world.time,
    );
    const t = this.tracked.get(holder.id);
    if (!t) return;
    this.endShieldFx(t, false);
    const body = vis.shield();
    // The shield is its caster's, whoever wears it.
    const paint = unitPaint(this.world.units, caster.id);
    if (paint) dyeEffect(body, paint);
    t.mesh.add(body);
    t.shieldFx = { holder: body, vis, bornAt: performance.now(), paint };
  }

  // Takes a shield body off its unit; with `burst`, the catalog's end
  // effect plays where the unit stands (the shell breaking or expiring).
  private endShieldFx(t: TrackedUnit, burst: boolean): void {
    const fx = t.shieldFx;
    if (!fx) return;
    t.shieldFx = null;
    t.mesh.remove(fx.holder);
    disposeEffect(fx.holder);
    if (!burst) return;
    paintEffects(this.vfx, fx.paint);
    fx.vis.shieldEnd?.(this.vfx, t.mesh.position.x, t.mesh.position.z);
    paintEffects(this.vfx, null);
  }

  // A single, confirmed personal impact on the drawn ground. Use the
  // tracked body even on the planet, whose chart moves with the camera.
  confirmContact(
    style: 'miss' | 'hit' | 'skill' | 'combo' | 'escape' | 'kill',
    targetId: number,
    champion: string | null,
  ): void {
    if (style === 'miss' || style === 'hit') return;
    const dodged = style === 'escape';
    const kill = style === 'kill';
    const id = dodged || kill ? this.followId : targetId;
    const body = id === null ? null : this.tracked.get(id);
    if (!body?.mesh.visible) return;
    const { x, z } = body.curr;
    const accent = kill
      ? 0xffce65
      : dodged
        ? 0x7dffe3
        : champion === 'dain'
          ? 0xff924c
          : champion === 'ashvyn'
            ? 0xc49bff
            : 0x89dcff;
    if (dodged) playSfx('whoosh', 0.4, { pitch: 1.24 });
    if (style === 'combo') playSfx('clash', 0.42, { pitch: 1.12, pan: this.sfxPan(x, z) });
    if (this.vfx.reducedEffects) return;
    this.vfx.rings.spawn(x, z, kill ? 1.65 : 1.18, accent, kill ? 330 : 210, {
      alpha: 0.74,
      width: 0.1,
    });
    if (dodged) return;
    const strong = kill || style === 'combo';
    this.vfx.sparkBurst(x, 0.84, z, accent, strong ? 10 : 5, strong ? 5 : 3.2, {
      life: 0.21,
      size: 0.18,
    });
    if (style === 'combo' || (kill && !this.planet)) this.addShake(0.17);
  }

  // Adds trauma to the camera shake. Applied squared, decayed per frame.
  addShake(strength: number): void {
    if (this.vfx.reducedEffects) return;
    this.shakeAmp = Math.min(1, this.shakeAmp + strength);
  }

  private sfxPan(x: number, z: number): number {
    // The scene mirrors ground Z. Project onto the camera's right axis.
    const m = this.camera.matrixWorld.elements;
    return Math.max(
      -0.76,
      Math.min(0.76, ((x - this.camFocus.x) * m[0] - (z - this.camFocus.z) * m[2]) / 19),
    );
  }

  // Distance attenuation for other units' combat sounds: full volume within
  // earshot of the camera focus, silent past the edge of the view.
  private sfxGain(x: number, z: number): number {
    const d = Math.hypot(x - this.camFocus.x, z - this.camFocus.z);
    return Math.max(0, Math.min(1, 1 - (d - 14) / 28));
  }

  // A ring creature first seen faces its lane; any other unit starts at 0.
  private restYawOf(id: number, u: Unit): number {
    if (u.kind === 'warden') return Math.PI;
    if (u.kind === 'champion' && !this.planet) {
      const { fountains, sanctums } = this.world.map;
      const pad = fountains.find((f) => f.team === u.team);
      if (pad?.crescent && onFountain(pad, u.pos)) {
        const exit = sanctums.find((s) => s.team === u.team);
        if (exit) return Math.atan2(exit.x - u.pos.x, exit.z - u.pos.z);
      }
    }
    if (u.kind !== 'creature' || !u.creatureId) return 0;
    const rest = creatureRest(this.world.map, u.creatureId);
    if (!rest) return 0;
    this.creatureRests.set(id, rest);
    return rest.yaw;
  }

  private voidmaulSpawnBeat(beat: VoidmaulSpawnBeat, at: THREE.Vector3): void {
    const landing = beat === 'landing';
    const stomp = beat === 'stomp';
    this.vfx.lightPulse(
      at.x,
      at.z,
      stomp ? 0xa9c8ff : landing ? 0x709bff : 0x8d78ff,
      stomp ? 11.9 : landing ? 8 : 10.8,
      stomp ? 650 : landing ? 450 : 750,
    );
    // Visibility was checked by the rift clock. Also keep a seen creature
    // outside the current camera from shaking the viewer's screen.
    const projected = this.toScene(at).project(this.camera);
    if (
      Math.abs(projected.x) > 1 ||
      Math.abs(projected.y) > 1 ||
      projected.z < -1 ||
      projected.z > 1
    ) {
      return;
    }
    const near = this.sfxGain(at.x, at.z);
    if (near > 0) this.addShake((stomp ? 0.26 : landing ? 0.1 : 0.18) * near);
  }

  private buildLights(): void {
    // Cool fill lifts the shadowed faces of the trees and champions.
    const sky = new THREE.HemisphereLight(0xbfdeff, 0x80999e, 1.55);
    this.scene.add(sky);
    const sun = new THREE.DirectionalLight(0xffe5bf, 2.65);
    this.sun = sun;
    const half = this.world.map.size / 2;
    // In sim coordinates, inside the mirror: the key sits up-screen and to
    // the right, so shadows fall down and to the left of what casts them.
    sun.target.position.set(half, 0, half);
    sun.position.copy(sun.target.position).add(SUN_OFFSET);
    sun.castShadow = true;
    const shadowSize = this.quality.shadowMapSize;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 30;
    sun.shadow.camera.far = 330;
    const s = 115;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = this.planet ? 2.25 : 1.6;
    if (this.planet) {
      // On the planet the lights stay put over the chart's origin as it
      // moves (the stage never carries them), and the shadows only need
      // to cover the curve the camera sees.
      for (const o of [sky, sun, sun.target]) o.userData.chartFixed = true;
      // The casters near the focus: the camera sees about this far along
      // the curve, and a tighter box keeps the shadow map sharp.
      const near = 45;
      sun.shadow.camera.left = -near;
      sun.shadow.camera.right = near;
      sun.shadow.camera.top = near;
      sun.shadow.camera.bottom = -near;
    }
    this.scene.add(sun, sun.target);
  }

  renderStats(): {
    calls: number;
    triangles: number;
    width: number;
    height: number;
    pixelRatio: number;
  } {
    return {
      calls: this.gl.info.render.calls,
      triangles: this.gl.info.render.triangles,
      width: this.gl.domElement.width,
      height: this.gl.domElement.height,
      pixelRatio: this.gl.getPixelRatio(),
    };
  }

  // The domes that stand this frame (stillward_dome.ts), each over its holder
  // as it is drawn.
  private updateStillwards(now: number): void {
    const holders: DomeHolder[] = [];
    for (const [id, t] of this.tracked) {
      if (t.kind !== 'champion' || !t.mesh.visible) continue;
      const u = this.world.units.get(id);
      if (!u || !hasStillward(u, this.world.time)) continue;
      holders.push({ id, at: t.mesh.position, team: u.team, own: u.team === this.viewerTeam });
    }
    this.stillwards.update(holders, now, this.vfx);
  }

  // The Snowfall over the map this frame: the flakes around the view, the
  // drifts as they stand, and a ball by whoever the viewer sees hold one.
  private updateSnow(now: number, dtMs: number): void {
    const fall = this.snowfall;
    const drifts = this.world.snowDrifts?.();
    if (!fall || !drifts) return;
    const holders: SnowHolder[] = [];
    for (const [id, t] of this.tracked) {
      if (t.kind !== 'champion' || !t.mesh.visible) continue;
      const u = this.world.units.get(id);
      if (!u || u.dead || !snowballOf(u, this.world.time)) continue;
      holders.push({ at: t.mesh.position, height: t.barY });
    }
    fall.update(dtMs / 1000, drifts, this.camFocus, holders, {
      lean: !this.dial.rung.shadows,
      pixels: this.gl.domElement.height,
      now,
    });
  }

  // The authored terrain is the map (ADR 0021): scenery, ground and the
  // painted structures come parsed from the export.
  private buildMap(): void {
    this.scene.add(this.terrain.root);
    const prepareView = this.terrain.prepareView;
    if (prepareView) this.scene.onBeforeRender = (_gl, _scene, camera) => prepareView(camera);
    // It snows (CONTEXT.md: Snowfall): the scenery whitens before it takes
    // the fog, so the fog darkens the snow with the rest.
    const drifts = this.world.snowDrifts?.();
    if (drifts && !this.planet) {
      const cover = new SnowCover();
      const fall = new Snowfall(drifts, (x, z) => this.groundHeight(x, z));
      cover.lay(this.terrain.root);
      this.scene.add(fall.group);
      this.snowCover = cover;
      this.snowfall = fall;
      this.cleanups.push(() => {
        fall.dispose();
        cover.dispose();
      });
    }
    if (this.fogDim) fogDimTree(this.terrain.root, this.fogDim);
    if (this.planet) this.scene.add(this.planet.sky.group);
    else {
      const sky = orchardSky(this.world.map.size);
      this.scene.add(sky);
      this.cleanups.push(() => {
        sky.material.map?.dispose();
        sky.material.dispose();
        sky.geometry.dispose();
      });
    }
  }

  // A unit's body as the match shows it: its mesh, dressed (body_dress.ts:
  // toon unless the terrain authored it, a champion's ghosts on the
  // planet). The fights' warm-up builds its samples here too. The holder
  // holds nothing but the body yet, so the holder is what is dressed.
  private buildBody(u: Readonly<Unit>): UnitFigure {
    const built = this.buildUnitMesh(u);
    const { holder } = built;
    const dress = bodyDress(u.kind, {
      authored: holder.userData.authoredTerrain === true,
      planet: this.planet !== null,
      sheet: this.fogDim !== null,
    });
    dressBody(
      holder,
      dress,
      (body) => this.ghostBody(holder, body),
      (body) => this.fogBody(body),
    );
    return built;
  }

  // A body drawn standing in the fog darkens with it (fog_dim.ts
  // fogDimBody); only on a map with the fog's sheet.
  private fogBody(body: THREE.Object3D): void {
    if (this.fogDim) fogDimBody(body, this.fogDim);
  }

  private buildUnitMesh(u: Readonly<Unit>): UnitFigure {
    const authored = this.terrain.structure(u);
    if (authored) {
      this.snowCover?.lay(authored.holder);
      if (this.fogDim) fogDimTree(authored.holder, this.fogDim);
      return authored;
    }
    const kind = u.kind;
    const color = TEAM_TINT[this.look(u.team)];
    const holder = new THREE.Group();
    // A wight has no body of its own: the whole pack is one instanced field.
    // The bar's height clears a Mourner's head.
    if (kind === 'wight') return { holder, barY: 1.7 };
    if (kind === 'minion') {
      const built = buildMinionMesh(u, color);
      enableShadows(built.holder);
      return built;
    }
    if (kind === 'camp') {
      // A camp body by its kind (camp_shapes.ts): the Spinecrest, a
      // Brackenling, the Barkmaw.
      const built = buildCampMesh(u, holder);
      enableShadows(holder);
      return built;
    }
    if (kind === 'post') {
      // A Range's Strikepost (post_shapes.ts): timber, bare or plated.
      const built = buildPostMesh(u, holder);
      enableShadows(holder);
      return built;
    }
    if (kind === 'creature') {
      // A ring's creature (creature_shapes.ts): its own silhouette, the
      // accent and the beacon in its aspect's color.
      const built = buildCreatureMesh(u, holder);
      enableShadows(holder);
      collectSpinners(holder);
      if (u.creatureId === 'voidmaul') {
        const clock = this.world.ringClocks().find((c) => c.unitId === u.id);
        if (clock?.roseAt != null) {
          this.voidmaulRifts.start(
            u.id,
            this.world.time - clock.roseAt,
            new THREE.Vector3(clock.x, this.groundHeight(clock.x, clock.z), clock.z),
            VOIDMAUL_SCALE * holder.scale.x,
            0,
            () => holder.visible,
          );
        }
      }
      if ((u.creatureId === 'pyrefang' || u.creatureId === 'voidmaul') && built.body) {
        this.upgradeCreatureView(holder, built.body, u.id);
      }
      return built;
    }
    if (kind === 'warden') {
      const built = buildWardenMesh(holder);
      collectSpinners(holder);
      return built;
    }
    // Roster champions resolve through the static manifest; forged ones
    // through the runtime registry their generated model was announced to.
    const def = championVisualDef(u.championId);
    const forgedBar = forgedBarY(u.championId);
    const barY = def?.barY ?? forgedBar ?? 3.0;
    // The match waited for the models before it was shown (readiness.ts),
    // so the rig is normally on hand and mounts in one go; on a line too
    // slow for the grace (game/model_grace.ts) the figure stands in below
    // until the model lands.
    const poolKey = `${u.championId}|${u.skin}|${color}`;
    const pooled = this.planet ? this.visualPool.get(poolKey)?.pop() : undefined;
    // A pooled figure may have been put away on another rung's body.
    if (pooled && u.championId) onBodyRung(pooled.root, u.championId);
    const ready = pooled ?? createChampionVisualNow(u.championId, color, u.skin);
    if (ready) {
      holder.add(ready.root);
      holder.userData.poolKey = poolKey;
      enableShadows(holder);
      this.championVisuals.set(u.id, ready);
      return { holder, barY };
    }
    const figure = buildChampionMesh(u.championId, color, u.skin);
    holder.add(figure);
    // Surface the figure's limb pivots on the holder the render loop sees;
    // without this hoist the walk cycle never runs.
    holder.userData.anim = figure.userData.anim;
    enableShadows(holder);
    if (def || forgedBar !== null) {
      this.upgradeChampionView(holder, figure, u.id, u.championId, color, u.skin);
    }
    return { holder, barY };
  }

  // A champion on another side than its body was colored for: the colors
  // changed in place, a charge's telegraph drawn again in the new ones.
  private changeSide(id: number, u: Readonly<Unit>, t: TrackedUnit, tint: number): void {
    if (t.flashMats) restoreHitFlash(t.flashMats);
    t.flashMats = null;
    t.tint = tint;
    retintTeam(t.mesh, tint);
    if (t.mesh.userData.poolKey) t.mesh.userData.poolKey = `${u.championId}|${u.skin}|${tint}`;
    this.dropWindup(id, false);
  }

  // A champion's figure off a body that left, kept for the next of its
  // kind (a few each); the rest released.
  private poolVisual(key: string, cv: ChampionVisual): void {
    cv.root.removeFromParent();
    cv.root.position.set(0, 0, 0);
    cv.root.rotation.set(0, 0, 0);
    cv.root.scale.setScalar(1);
    const list = this.visualPool.get(key) ?? [];
    if (list.length >= 4) {
      cv.dispose();
      disposeDeep(cv.root);
      return;
    }
    list.push(cv);
    this.visualPool.set(key, list);
  }

  // Swaps a creature's figure for its authored rig once the file is in.
  // A recent rise plays the opening from its current age; a creature first
  // seen later starts idle. The beacon and Ascendant halo stay on the holder.
  private upgradeCreatureView(holder: THREE.Group, figure: THREE.Group, unitId: number): void {
    const id = this.world.units.get(unitId)?.creatureId;
    const loaded = id === 'voidmaul' ? preloadVoidmaul() : preloadPyrefang();
    void loaded.then(() => {
      const t = this.tracked.get(unitId);
      const clock = this.world.ringClocks().find((c) => c.unitId === unitId);
      if (!t || t.mesh !== holder) return;
      const age = clock?.roseAt != null ? this.world.time - clock.roseAt : null;
      const site = this.world.map.rings?.find((r) => r.id === clock?.ring);
      const visual =
        id === 'voidmaul'
          ? createVoidmaulVisual(age, holder.scale.x)
          : createPyrefangVisual(age, holder.scale.x, site?.r ?? null);
      if (!visual) return;
      holder.remove(figure);
      disposeDeep(figure);
      // Its rigged model stands in the fog like the figure it replaces.
      this.fogBody(visual.root);
      holder.add(visual.root);
      this.creatureVisuals.set(unitId, visual);
      const u = this.world.units.get(unitId);
      if (u && id !== 'voidmaul' && age !== null && age < 0.5) {
        this.vfx.lightPulse(u.pos.x, u.pos.z, 0xff7a2a, 4, 2200);
      }
    });
  }

  // Swaps a champion's procedural figure for its rigged GLB once the asset
  // is ready. Fail-soft both ways: on an asset miss the figure stays, and a
  // view that despawned while loading just discards the clone.
  private upgradeChampionView(
    holder: THREE.Group,
    figure: THREE.Group,
    unitId: number,
    championId: string | null,
    teamColor: number,
    skin: number,
  ): void {
    void createChampionVisual(championId, teamColor, skin).then((visual) => {
      if (!visual) return;
      const t = this.tracked.get(unitId);
      if (!t || t.mesh !== holder) {
        visual.dispose();
        disposeDeep(visual.root);
        return;
      }
      holder.remove(figure);
      disposeDeep(figure);
      delete holder.userData.anim;
      enableShadows(visual.root);
      // Dressed as buildBody dressed the figure it replaces.
      const dress = bodyDress('champion', { authored: false, planet: this.planet !== null });
      dressBody(visual.root, dress, (body) => this.ghostBody(holder, body));
      holder.add(visual.root);
      if (t.tint !== teamColor) retintTeam(visual.root, t.tint);
      this.championVisuals.set(unitId, visual);
    });
  }

  // On the planet, a champion's body gets its silhouette twins
  // (planet_ghost.ts), one material for the whole body, colored and
  // switched each frame by render(); body_dress.ts says which bodies.
  private ghostBody(holder: THREE.Object3D, body: THREE.Object3D): void {
    if (!this.planet) return;
    let mat = holder.userData.ghostMat as THREE.MeshBasicMaterial | undefined;
    if (!mat) {
      mat = ghostMaterial(ghostColor('enemy') ?? 0xffffff);
      mat.visible = false;
      holder.userData.ghostMat = mat;
    }
    attachGhosts(body, mat);
  }

  private drawProjectiles(now: number, alpha: number, dtMs: number): void {
    for (const t of this.trackedProjectiles.values()) {
      const x = t.prev.x + (t.curr.x - t.prev.x) * alpha;
      const z = t.prev.z + (t.curr.z - t.prev.z) * alpha;
      let px = x;
      let py = (t.vis?.groundProjectile ? 0 : PROJECTILE_Y) + this.groundHeight(x, z);
      let pz = z;
      if (t.spawnOfs?.source !== undefined) {
        launch(t, this.scene, this.championVisuals.get(t.spawnOfs.source), x, py, z, now);
      }
      if (t.spawnOfs) {
        // A new projectile can sit behind the weapon until the next
        // snapshot. Do not slide it backwards while the path is stationary.
        if (t.prev.x === t.curr.x && t.prev.z === t.curr.z) t.bornAt = now;
        // Muzzle convergence: at the barrel tip at birth, on the sim path
        // a beat later.
        const k = 1 - (now - t.bornAt) / MUZZLE_BLEND_MS;
        if (k <= 0) t.spawnOfs = null;
        else {
          px += t.spawnOfs.x * k;
          py += t.spawnOfs.y * k;
          pz += t.spawnOfs.z * k;
        }
      }
      if (t.crown) {
        py += this.crownLiftAt(t.crown, x, z);
        // The sim's bolt ends at the edge of its victim's body; the drawn
        // missile carries on into the body as it closes, so it strikes
        // the victim and not the air in front of it.
        const reach = this.crownReachAt(t.crown, x, z);
        px += reach.x;
        pz += reach.z;
      }
      paintEffects(this.vfx, t.paint);
      if (!t.crown && !t.vis?.modeledTrail) {
        t.trailDistance = projectileTrail(
          this.vfx.particles,
          t.mesh.position,
          px,
          py,
          pz,
          t.trailDistance,
          t.colors,
          !!t.tag && !t.tag.endsWith('_A'),
          this.vfx.lean || this.vfx.particles.crowded,
        );
      }
      t.mesh.position.set(px, py, pz);
      const ddx = t.curr.x - t.prev.x;
      const ddz = t.curr.z - t.prev.z;
      if (Math.hypot(ddx, ddz) > 0.01) {
        t.mesh.rotation.y = -Math.atan2(ddz, ddx);
        // Catalog meshes author their own proportions.
        if (t.mesh.userData.stretch !== false) t.mesh.scale.set(1.7, 0.85, 0.85);
      }
      if (t.twinTarget !== undefined) {
        const target = t.twinTarget === null ? undefined : this.tracked.get(t.twinTarget)?.mesh;
        const remaining = target?.visible
          ? Math.hypot(target.position.x - x, target.position.z - z)
          : 4;
        arrowFlight(t.mesh, remaining, this.vfx.reducedEffects);
      }
      if (t.crown) this.towerShots.tickProjectile(t.mesh, dtMs, now, this.vfx);
      else t.vis?.projectileTick?.(this.vfx, px, pz, dtMs, t.colors, now, t.mesh);
      paintEffects(this.vfx, null);
      if (t.paint && t.vis?.projectileTick) dyeEffect(t.mesh, t.paint);
    }
  }

  // Visual muzzle spawn: a projectile fired by a champion with an authored
  // muzzle begins its rendered flight at the barrel tip. The live rigged
  // weapon gives the exact tip; the manifest's forward/y estimate covers
  // the procedural figure while the asset loads. Returns the offset from
  // the sim position, or null when the shooter is unknown or muzzle-less.
  private muzzleOffset(p: Readonly<Projectile>): LaunchOffset | null {
    const src = p.sourceId ? this.world.units.get(p.sourceId) : undefined;
    return pendingLaunch(src, p);
  }

  // A bolt fired by a structure: born at its crown, down onto its victim
  // in a straight line (src/render/structure_fire.ts). Null for every
  // other bolt, and for a structure whose figure has no measured height.
  private crownFlight(p: Readonly<Projectile>): TrackedMobile['crown'] {
    const src = p.sourceId ? this.world.units.get(p.sourceId) : undefined;
    if (!src || !isStill(src.kind) || p.homingTargetId === null) return null;
    const topY = this.tracked.get(src.id)?.mesh.userData.topY;
    const target = this.world.units.get(p.homingTargetId);
    if (typeof topY !== 'number' || !target) return null;
    return {
      from: { x: src.pos.x, z: src.pos.z },
      targetId: target.id,
      reach: p.radius + target.radius,
      topY,
    };
  }

  // Where a crown-born bolt sits above the flight line right now, off the
  // positions it is drawn at.
  private crownLiftAt(crown: NonNullable<TrackedMobile['crown']>, x: number, z: number): number {
    const target = this.world.units.get(crown.targetId);
    const progress = target ? flightProgress(crown.from, { x, z }, target.pos, crown.reach) : 1;
    return crownLift(crown.topY, PROJECTILE_Y, progress);
  }

  // How far past the sim's bolt the drawn missile sits, toward its victim:
  // nothing at birth, the whole edge-to-center gap at the strike.
  private crownReachAt(crown: NonNullable<TrackedMobile['crown']>, x: number, z: number): Vec2 {
    const victim = this.tracked.get(crown.targetId);
    if (!victim) return { x: 0, z: 0 };
    const dx = victim.mesh.position.x - x;
    const dz = victim.mesh.position.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return { x: 0, z: 0 };
    const target = this.world.units.get(crown.targetId);
    const progress = target ? flightProgress(crown.from, { x, z }, target.pos, crown.reach) : 1;
    const along = Math.min(d, crown.reach * progress);
    return { x: (dx / d) * along, z: (dz / d) * along };
  }

  // A structure's bolt leaving its crown: the gather collapses and the
  // departure flashes across the flight line, which descends from the
  // crown to the flight height over the distance to the victim.
  private launchTowerShot(
    towerId: number,
    crown: NonNullable<TrackedMobile['crown']>,
    at: THREE.Vector3,
    heading: Vec2 | null,
  ): void {
    const target = this.world.units.get(crown.targetId);
    const dx = heading?.x ?? (target ? target.pos.x - crown.from.x : 1);
    const dz = heading?.z ?? (target ? target.pos.z - crown.from.z : 0);
    const flat = Math.hypot(dx, dz) || 1;
    const run = target
      ? Math.hypot(target.pos.x - crown.from.x, target.pos.z - crown.from.z)
      : flat;
    const drop = Math.max(0, crownHeight(crown.topY) - PROJECTILE_Y);
    this.towerShots.launch(
      towerId,
      at.x,
      at.y,
      at.z,
      dx / flat,
      -drop / Math.max(1, run),
      dz / flat,
      performance.now(),
      this.vfx,
    );
  }

  // The fire line of a projectile seen for the first time: from its shooter
  // to where the sim already carried it (a bolt steps on the tick that
  // spawns it). Null without a shooter in view or a line to read.
  private spawnHeading(p: Readonly<Projectile>): Vec2 | null {
    const src = p.sourceId ? this.world.units.get(p.sourceId) : undefined;
    if (!src) return null;
    const dx = p.pos.x - src.pos.x;
    const dz = p.pos.z - src.pos.z;
    if (Math.hypot(dx, dz) < 0.01) return null;
    return { x: dx, z: dz };
  }

  // The planet's points on the screen for the battle royale's HUD
  // (render/royale_cues.ts): the edge arrows and the sounds by bearing.
  private royaleProjector(planet: PlanetStage): RoyaleProjector {
    const project = (p: Vec3, lift: number): CueProjection => {
      const w = planet.shownAt(p, lift);
      const cam = w.clone().applyMatrix4(this.camera.matrixWorldInverse);
      const v = w.clone().project(this.camera);
      const r = this.canvasRect();
      return {
        x: r.left + ((v.x + 1) / 2) * r.width,
        y: r.top + ((1 - v.y) / 2) * r.height,
        behind: cam.z > 0,
        // Past the horizon the foot projects onto the globe, inside the
        // screen: the HUD points at it by its bearing instead.
        hidden: planet.occluded(w),
      };
    };
    return {
      project,
      unit: (id, over) => {
        const at = planet.drawnAt?.(id);
        if (!at) return null;
        const p = planet.toSphere(at.x, at.z);
        return project(p, over ? (this.overheadTop(id) ?? 3) : 0.1);
      },
      bearing: (p) => {
        // The way along the ground from the followed champion, as the
        // screen draws a step that way from its feet: up is ahead. A far
        // point (over the horizon, round the globe) still reads by the
        // ground's way to it, not by where the sphere puts it.
        const u = this.followId !== null ? planet.base.units.get(this.followId) : undefined;
        const me = u?.pos;
        if (!me || me.y === undefined) {
          const cam = planet.shownAt(p, 0).applyMatrix4(this.camera.matrixWorldInverse);
          if (Math.abs(cam.x) < 1e-6 && Math.abs(cam.z) < 1e-6) return 0;
          return Math.atan2(cam.x, -cam.z);
        }
        const self = { x: me.x, y: me.y, z: me.z };
        const foot = planet.shownAt(self, 0);
        const up = planet.shownAt(self, 1).sub(foot).normalize();
        const way = planet.shownAt(p, 0).sub(foot);
        way.addScaledVector(up, -way.dot(up));
        if (way.lengthSq() < 1e-9) return 0;
        const a = foot.clone().project(this.camera);
        const b = foot.clone().addScaledVector(way.normalize(), 1).project(this.camera);
        const r = this.canvasRect();
        const dx = ((b.x - a.x) * r.width) / 2;
        const dy = ((a.y - b.y) * r.height) / 2;
        if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return 0;
        return Math.atan2(dx, -dy);
      },
      self: () => {
        const u = this.followId !== null ? planet.base.units.get(this.followId) : undefined;
        const p = u?.pos;
        return p && p.y !== undefined ? { x: p.x, y: p.y, z: p.z } : null;
      },
      view: () => {
        const r = this.canvasRect();
        return { width: r.width, height: r.height };
      },
    };
  }

  // A moment the HUD called (render/royale_cues.ts): a takedown punches the
  // camera in and floats its heal, a seed's landing shakes it by distance;
  // the world's side of the caches and of the landing is the marks' own.
  private onRoyaleCue(cue: RoyaleCue): void {
    if (cue.kind === 'seedfall_land' || cue.kind === 'pad_slam') {
      if (cue.shake > 0) this.addShake(cue.shake);
      return;
    }
    if (cue.kind !== 'takedown') return;
    this.addShake(0.25);
    if (!this.vfx.reducedEffects) this.punchAt = performance.now();
    const u = this.followId !== null ? this.world.units.get(this.followId) : undefined;
    const t = this.followId !== null ? this.tracked.get(this.followId) : undefined;
    if (u && cue.heal >= 1) {
      this.fct.spawn(`+${cue.heal}`, '#7dff8a', u.pos.x, (t?.barY ?? 2.4) + 1.6, u.pos.z, 1.1);
    }
  }

  // The camera's lean on a takedown: 6% in at once, eased back over 250 ms.
  private punchZoom(now: number): number {
    const t = (now - this.punchAt) / 250;
    if (t < 0 || t >= 1) return 1;
    return 1 - 0.06 * (1 - t) * (1 - t);
  }

  // A health drop that is the Dusk's burn alone (ui/royale_moments.ts
  // duskTickOnly): no number over the head, no hit sound, no flash. The
  // HUD's pill says the burn; a tick a frame piled "-1 -2" into a smear.
  private duskTick(id: number, dhp: number, maxHp: number): boolean {
    const planet = this.planet;
    if (!planet) return false;
    const r = planet.base.royaleView?.() ?? null;
    const u = planet.base.units.get(id);
    if (!r || !u || u.dead || r.st !== 'play') return false;
    const depth = duskDepth(u.pos, r.dusk);
    return duskTickOnly(dhp, maxHp, r.dusk.b, depth !== null && depth > 0);
  }

  // The frost at the edges: how deep the followed champion stands in the
  // Dusk, eased; and the landing's dust and thud after the drop.
  private stepRoyaleFrame(planet: PlanetStage): void {
    const r = planet.base.royaleView?.() ?? null;
    const u = this.followId !== null ? planet.base.units.get(this.followId) : undefined;
    // A Thornfray's screen burns red at its edge instead (ui/fray_hud.css).
    const cold = r && u && !u.dead && r.st === 'play' && !planet.inFray;
    const level = frostLevel(cold ? duskDepth(u.pos, r.dusk) : null);
    if (Math.abs(level - this.frostShown) > 0.02) {
      this.frostShown = level;
      this.frost.style.opacity = level.toFixed(2);
    }
    if (planet.takeLanding()) {
      const me = this.followId !== null ? this.world.units.get(this.followId) : undefined;
      if (me && !me.dead) {
        this.addShake(0.4);
        playSfx('land');
        this.vfx.rings.spawn(me.pos.x, me.pos.z, 3.4, 0xcbb48a, 700, { alpha: 0.8 });
        this.vfx.rings.spawn(me.pos.x, me.pos.z, 1.8, 0xe8dcc0, 450, { alpha: 0.7 });
        this.vfx.sparkBurst(me.pos.x, 0.3, me.pos.z, 0xb8a27a, 18, 5, {
          life: 0.8,
          up: 2.5,
          gravity: 4,
        });
      }
    }
  }

  // Called once after every sim tick: shifts interpolation history and syncs
  // the mesh sets with the world's units, projectiles, and zones.
  // `gapS`: the match time since the state before (one tick, or a few on a
  // paced connection, game/tick_ease.ts), over which speeds are read.
  onSimTick(gapS = DT): void {
    this.tickGapS = gapS;
    this.planet?.onTick(gapS);
    const scoreRows = this.world.scoreboard();
    // The marked champions on the planet and the mark each wears.
    const auras = this.planet ? markAuras(this.planet.base.royaleView?.() ?? null) : null;
    const attack =
      this.followId === null ? 0 : (this.world.units.get(this.followId)?.stats.ad ?? 0);
    for (const [id, u] of this.world.units) {
      let t = this.tracked.get(id);
      const wasVisible = t?.mesh.visible;
      if (!t) {
        const { holder, barY, pose, post } = this.buildBody(u);
        const overhead = new THREE.Group();
        // Keep plates above transparent spell layers, even over a bright hit.
        if (u.kind === 'champion' || u.kind === 'warden' || u.kind === 'creature')
          overhead.renderOrder = 10;
        holder.add(overhead);
        const plate = u.kind === 'champion' ? new ChampionPlate(barY, this.viewHeight) : null;
        if (plate) overhead.add(plate.sprite);
        const bar = plate ? null : buildUnitBar(overhead, u, barY, this.viewHeight);
        holder.position.set(u.pos.x, this.groundHeight(u.pos.x, u.pos.z), u.pos.z);
        holder.userData.unitId = id;
        holder.userData.team = u.team;
        this.unitLayer.add(holder);
        t = {
          mesh: holder,
          pose,
          post,
          riseStart: u.kind === 'warden' && this.waitingForWarden ? performance.now() : undefined,
          overhead,
          kind: u.kind,
          footprint: footprint(u),
          bar,
          plate,
          shieldFx: null,
          duel:
            u.championId === 'fenn' || championVisualDef(u.championId)?.duelMotion
              ? new DuelMotion(holder, paintOf(u.championId, u.skin))
              : undefined,
          embers:
            u.championId === 'dain' ? new Embers(holder, paintOf(u.championId, u.skin)) : undefined,
          barY,
          tint: TEAM_TINT[this.look(u.team)],
          size: new BodySize(championVisualDef(u.championId)?.height ?? null),
          lastHp: u.hp,
          stunMark: null,
          fumbleMark: null,
          swornMark: null,
          huntedMark: null,
          rootMark: null,
          markAura: null,
          wrathMark: null,
          markPips: null,
          markKey: 0,
          graftIcon: null,
          graftKey: '',
          prev: { x: u.pos.x, z: u.pos.z },
          curr: { x: u.pos.x, z: u.pos.z },
          yaw: u.facing ? Math.atan2(u.facing.x, u.facing.z) : this.restYawOf(id, u),
          walkAmp: 0,
          stride: id * 1.7,
          pulseUntil: 0,
          flashUntil: 0,
          flashMats: null,
          swingUntil: 0,
          swingWindup: 0,
          swingReach: 0,
          swingDir: { x: 0, z: 1 },
          castUntil: 0,
          recallFx: null,
          wasDead: false,
          deadUntil: 0,
          lastLevel: u.level,
          lastStature: u.stature,
        };
        this.tracked.set(id, t);
      } else {
        t.prev = t.curr;
        t.curr = { x: u.pos.x, z: u.pos.z };
      }
      // It, or the viewer, changed sides (The Hunt).
      const tint = TEAM_TINT[this.look(u.team)];
      if (u.kind === 'champion' && t.tint !== tint) this.changeSide(id, u, t, tint);
      // Death edges: a champion falls for a beat instead of popping out,
      // and respawns without sliding across the map from its death spot.
      const nowMs = performance.now();
      if (u.dead && !t.wasDead) {
        t.deadUntil = nowMs + 600;
        if (t.mesh.visible) {
          this.flashMarker(u.pos.x, u.pos.z, 0xff5a3a);
          // A champion death is a moment, not a despawn: a burst of light
          // and sparks, a shockwave, smoke, and a kick if it happens close.
          if (u.kind === 'champion' || u.kind === 'warden' || u.kind === 'creature') {
            const c =
              u.kind === 'creature'
                ? aspectColor(u.aspect, u.ascendant).hex
                : (TEAM_LIGHT[this.look(u.team)] ?? 0xd8b0f0);
            const near = this.sfxGain(u.pos.x, u.pos.z);
            this.vfx.glowFlash(u.pos.x, 1.2, u.pos.z, 3.4, c, 0.35);
            this.vfx.sparkBurst(u.pos.x, 1.0, u.pos.z, c, 26, 9, { life: 0.6, size: 0.5 });
            this.vfx.rings.spawn(u.pos.x, u.pos.z, 3.4, c, 520, { alpha: 0.7 });
            this.vfx.lightPulse(u.pos.x, u.pos.z, c, 2.6, 420);
            this.vfx.smokePuffs(u.pos.x, u.pos.z, 0x555560, 5, 1.2);
            this.addShake(0.22 * near);
            // The HUD already plays the full death knell for YOUR death.
            if (id !== this.followId) playSfx('death', 0.7 * near);
          }
        }
      } else if (!u.dead && t.wasDead) {
        this.lens.respawn(id);
        if (u.kind === 'champion' && !this.planet) t.yaw = this.restYawOf(id, u);
        t.prev = { ...t.curr };
        t.deadUntil = 0;
        t.pulseUntil = nowMs + 320;
      }
      t.wasDead = u.dead;

      // A neutral body carries a nominal team (0): it is drawn only when
      // the viewer's team actually sees it, like an enemy (the camps sit in
      // the fog; the rings' creatures, like the Warden, are always seen).
      const visible =
        (!u.dead || t.deadUntil > nowMs) &&
        ((u.team === this.viewerTeam && !u.neutral) || this.world.isVisible(this.viewerTeam, id)) &&
        // On the planet: within the view's reach, in front of the horizon,
        // and nothing on the ground while the drop shows the globe.
        (this.planet === null || this.planet.sees(u.pos.x, u.pos.z, 1));
      t.mesh.visible = visible;
      t.embers?.sync(u, this.world.time, this.vfx);
      t.duel?.sync(u, t.prev, this.world.time, this.vfx, id === this.followId);
      if (!visible) t.plate?.damage.reset();

      // Damage numbers: your own taken damage in red, your dealt damage via
      // combat notes in gold, and every other visible champion fight in a
      // smaller neutral tone (deferred a frame so notes claim theirs first).
      // Every visible hit also lands a white flash and, on the player, a
      // camera kick, so fights read as impacts rather than draining bars.
      const dhp = t.lastHp - u.hp;
      t.post?.sync(u, dhp, nowMs, this.vfx);
      if (visible && dhp >= 1 && !this.duskTick(id, dhp, u.maxHp)) {
        t.flashUntil = performance.now() + HIT_FLASH_MS;
        // Rigged champions flinch on meaningful hits; the threshold keeps
        // damage-over-time ticks from looping the react forever.
        if (u.kind === 'champion' && dhp >= u.maxHp * 0.04) {
          this.championVisuals.get(id)?.playHit();
        }
        const creature = this.creatureVisuals.get(id);
        if (creature instanceof VoidmaulVisual && dhp >= u.maxHp * 0.015) {
          creature.playHit();
        }
        if (id === this.followId) {
          this.fct.spawnDamage(
            `s${id}`,
            dhp,
            '#ff6a5e',
            u.pos.x,
            t.size.overhead(t.barY) + 1.4,
            u.pos.z,
          );
          playSfx(receivedDamageSound(dhp, u.maxHp));
          if (dhp >= u.maxHp * 0.05) this.addShake(0.28);
        } else if (
          u.kind === 'champion' ||
          u.kind === 'warden' ||
          u.kind === 'creature' ||
          u.kind === 'post'
        ) {
          this.pendingDamage.push({ unitId: id, amount: dhp });
        }
      }
      t.lastHp = u.hp;

      // Level-up: a pillar of light on the champion, for everyone who can
      // see it (the HUD adds the chime for your own).
      if (u.kind === 'champion' && u.level > t.lastLevel) {
        t.lastLevel = u.level;
        if (visible) {
          this.vfx.pillars.spawn(u.pos.x, u.pos.z, 1.1, 5.5, 0xffd94a, 900, 0.5);
          this.vfx.rings.spawn(u.pos.x, u.pos.z, 2.2, 0xffd94a, 600, { alpha: 0.8 });
          this.vfx.sparkBurst(u.pos.x, 0.6, u.pos.z, 0xffd94a, 14, 4, {
            life: 0.7,
            up: 7,
            gravity: 2,
          });
          this.vfx.lightPulse(u.pos.x, u.pos.z, 0xffd94a, 1.8, 500);
        }
      }

      // A takedown made it stronger (CONTEXT.md: Stature): light out of the
      // ground as its crown grows, more for a whole step than for half of one.
      if (u.stature !== t.lastStature) {
        const by = u.stature - t.lastStature;
        t.lastStature = u.stature;
        if (visible && by > 0 && !u.dead) this.strengthen(u.pos.x, u.pos.z, by);
      }

      if (t.plate && visible) {
        const row = scoreRows.find((r) => r.unitId === id);
        // An allied bot's active play rides the plate (ADR 0013): what it is
        // doing, readable at a glance in spectate, replay and practice.
        const play = u.play !== null && u.team === this.viewerTeam ? `  ${u.play}` : '';
        // In a battle royale the plate reads the seat's name (a person's,
        // or a bot's invented one) with the bot mark, and the level.
        const seat = this.planet ? (this.world.seat?.(id) ?? null) : null;
        const label = seat
          ? `${seat.name}${seat.bot ? ' [bot]' : ''}`
          : `${row?.name ?? u.championId ?? ''}${play}`;
        const side = u.team !== this.viewerTeam ? 'enemy' : id === this.followId ? 'self' : 'ally';
        // A replay is told no game: a champion with any stature is in one.
        const stature = this.planet?.inFray || u.stature > 0 ? u.stature : null;
        t.plate.update(u, label, side, this.world.time, stature);
        // A Heartwood's mark over the plate, for everyone who sees it.
        const hw = this.planet && u.grafts.length > 0 ? (heartwoodOf(u) ?? '') : '';
        if (t.graftKey !== hw) {
          if (t.graftIcon) {
            t.overhead.remove(t.graftIcon);
            const mat = t.graftIcon.material as THREE.SpriteMaterial;
            mat.map?.dispose();
            mat.dispose();
            t.graftIcon = null;
          }
          const icon = hw ? heartwoodIcon(hw) : null;
          if (icon) {
            icon.position.set(0, t.barY + 1.75, 0);
            t.overhead.add(icon);
            t.graftIcon = icon;
          }
          t.graftKey = hw;
        }
      }

      t.bar?.update(u, visible, this.world.time, u.team === this.viewerTeam, attack);

      // Crowd-control telegraphs: a yellow "!" for stuns, a ground ring for
      // roots (fairness rule: never hide actionable state). The mark sits
      // above the nameplate, clear of both bars and name.
      const stunned = visible && isStunned(u, this.world.time);
      if (stunned && !t.stunMark) {
        const mark = makeTextSprite('!', '#ffd94a', 0.8);
        if (mark) {
          mark.position.set(0, t.barY + 1.65, 0);
          t.overhead.add(mark);
          t.stunMark = mark;
        }
      }
      if (t.stunMark) {
        t.stunMark.visible = stunned;
        if (stunned && t.plate) t.stunMark.position.y = t.barY + 2.45 * plateScale(this.viewHeight);
      }
      const fumbling = visible && !stunned && isFumbled(u, this.world.time);
      if (fumbling && !t.fumbleMark) {
        const mark = makeTextSprite('?', '#f0a050', 0.8);
        if (mark) {
          mark.position.set(0, t.barY + 1.65, 0);
          t.overhead.add(mark);
          t.fumbleMark = mark;
        }
      }
      if (t.fumbleMark) {
        t.fumbleMark.visible = fumbling;
        if (fumbling && t.plate)
          t.fumbleMark.position.y = t.barY + 2.45 * plateScale(this.viewHeight);
      }
      const sworn = visible && u.kind === 'champion' && isSworn(u, this.world.time);
      if (sworn && !t.swornMark) {
        const pennant = buildSwornPennant();
        pennant.position.set(0.3, t.barY + 1.15, 0);
        t.overhead.add(pennant);
        t.swornMark = pennant;
      }
      if (t.swornMark) {
        t.swornMark.visible = sworn;
        if (sworn) flutterPennant(t.swornMark, nowMs);
      }
      const hunted =
        visible &&
        !u.dead &&
        u.statuses.some((s) => s.kind === 'hunted' && s.until > this.world.time);
      // A mark that comes on in sight answers under its victim; one walking
      // back into sight does not replay it.
      if (hunted && wasVisible && !t.huntedMark?.visible && !this.vfx.reducedEffects) {
        markStruck(this.vfx, u.pos.x, u.pos.z);
      }
      if (hunted && !t.huntedMark) {
        t.huntedMark = buildMark(t.barY);
        t.mesh.add(t.huntedMark);
      }
      if (t.huntedMark) t.huntedMark.visible = hunted;
      const rooted = visible && !stunned && isRooted(u, this.world.time);
      const pinned =
        visible &&
        !u.dead &&
        u.statuses.some((s) => s.kind === 'root' && s.chains && s.until > this.world.time);
      if (pinned && !t.pinChains) {
        t.pinChains = new PinChains(t.mesh, u.radius, nowMs);
        const paint = this.paintOfPinner(u.team);
        if (paint) dyeEffect(t.pinChains, paint);
        // A unit coming into sight already bound should not replay the hit.
        paintEffects(this.vfx, paint);
        if (wasVisible && !this.vfx.reducedEffects) t.pinChains.strike(this.vfx, u.pos.x, u.pos.z);
        paintEffects(this.vfx, null);
      } else if (!pinned && t.pinChains) {
        t.pinChains.release(visible && !u.dead ? this.vfx : undefined);
        t.pinChains = undefined;
      }
      if (rooted && !pinned && !t.rootMark) {
        const ring = new THREE.Mesh(
          this.rootGeometry,
          new THREE.MeshBasicMaterial({ color: 0xb0733a, transparent: true, opacity: 0.85 }),
        );
        ring.userData.sharedGeo = true;
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.09;
        t.mesh.add(ring);
        t.rootMark = ring;
      }
      if (t.rootMark) t.rootMark.visible = rooted && !pinned;
      // Hidden but seen (its own side): half see-through, shimmering. A
      // fumbling champion: dust wheeling over its head.
      if (u.kind === 'champion') {
        const hidden = visible && isStealthed(u, this.world.time);
        // The rigged body only: its materials are its own (assets.ts), where
        // the holder's rings and marks share theirs with the rest.
        const body = this.championVisuals.get(id)?.root ?? null;
        this.veils.step(id, body, hidden, t.curr.x, t.curr.z, t.barY * 0.8, this.vfx, nowMs);
        if (fumbling) {
          let clock = this.swirls.get(id);
          if (!clock) {
            clock = { lastAt: 0 };
            this.swirls.set(id, clock);
          }
          fumbleSwirl(this.vfx, t.curr.x, t.barY + 0.9, t.curr.z, nowMs, clock);
        }
      }

      // The hunted's aura: everyone who sees the champion sees why every
      // globe shows it, pulsing in the mark's color.
      const aura = auras?.get(id) ?? null;
      if (aura && !t.markAura) {
        const ring = new THREE.Mesh(
          this.auraGeometry,
          new THREE.MeshBasicMaterial({
            color: MARK_COLORS[aura].hex,
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        ring.userData.sharedGeo = true;
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.11;
        t.mesh.add(ring);
        t.markAura = ring;
      }
      if (t.markAura) {
        t.markAura.visible = visible && aura !== null && !u.dead;
        if (aura) {
          (t.markAura.material as THREE.MeshBasicMaterial).color.setHex(MARK_COLORS[aura].hex);
          t.markAura.scale.setScalar(1 + 0.12 * Math.sin(nowMs / 160));
        }
      }

      // The Wrath's mark (CONTEXT.md): while the enemy team holds the
      // Wrath, a champion at or under the execute line wears a pulsing
      // diamond in the Wrath's color above everything else on its head,
      // for both sides (the hunted see they are doomed, the hunters who to
      // finish). A team fact read off the world, not a status.
      const doomed =
        visible &&
        u.kind === 'champion' &&
        !u.dead &&
        u.hp <= WRATH_EXECUTE_FRAC * u.maxHp &&
        this.world.teamWrath(otherTeam(u.team)) !== null;
      if (doomed && !t.wrathMark) {
        const mark = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.diamondTexture(),
            color: WRATH_COLOR.hex,
            transparent: true,
            depthTest: false,
          }),
        );
        mark.userData.sharedMap = true;
        mark.position.set(0, t.barY + 2.2, 0);
        t.overhead.add(mark);
        t.wrathMark = mark;
      }
      if (t.wrathMark) {
        t.wrathMark.visible = doomed;
        if (doomed) t.wrathMark.scale.setScalar(1.0 + 0.25 * Math.sin(nowMs / 110));
      }

      // Mark pips: a row of small violet diamonds below the bar, one per
      // stack (Sylra thorns, Elowen mist). The victim sees the trigger
      // building; the caster sees the combo cooking. Both hosts feed this
      // from unit statuses (the wire ships a summed mark chip).
      const markStacks = visible
        ? u.statuses.reduce(
            (acc, s) => acc + (s.kind === 'mark' && s.until > this.world.time ? s.stacks : 0),
            0,
          )
        : 0;
      const shownStacks = Math.min(markStacks, 5);
      if (shownStacks !== t.markKey) {
        t.markKey = shownStacks;
        if (t.markPips) {
          t.overhead.remove(t.markPips);
          disposeDeep(t.markPips);
          t.markPips = null;
        }
        if (shownStacks > 0) {
          const group = new THREE.Group();
          for (let i = 0; i < shownStacks; i++) {
            const sprite = new THREE.Sprite(
              new THREE.SpriteMaterial({
                map: this.diamondTexture(),
                color: 0xcf8aff,
                transparent: true,
                depthTest: false,
              }),
            );
            sprite.userData.sharedMap = true;
            sprite.scale.setScalar(0.42);
            sprite.position.set(
              (i - (shownStacks - 1) / 2) * 0.46,
              t.barY + (t.plate ? -1.15 : 0.52),
              0,
            );
            sprite.renderOrder = 7;
            group.add(sprite);
          }
          t.overhead.add(group);
          t.markPips = group;
        }
      }

      // Recall channel: a spinning blue ring and glow column while the
      // status runs, on any champion the viewer can see.
      if (u.kind === 'champion') {
        const recalling =
          visible && u.statuses.some((s) => s.kind === 'recall' && s.until > this.world.time);
        if (recalling && !t.recallFx) {
          // Big and unmistakable: a wide pulsing ring, a lit ground disc,
          // and a tall column of light (playtest: the old one was invisible).
          const fx = new THREE.Group();
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(1.6, 2.05, 32),
            new THREE.MeshBasicMaterial({
              color: 0x6ac9e8,
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.14;
          const glow = new THREE.Mesh(
            new THREE.CircleGeometry(1.6, 32),
            new THREE.MeshBasicMaterial({
              color: 0x9fe0ff,
              transparent: true,
              opacity: 0.3,
              depthWrite: false,
            }),
          );
          glow.rotation.x = -Math.PI / 2;
          glow.position.y = 0.12;
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.9, 1.55, 8, 16, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0x9fe0ff,
              transparent: true,
              opacity: 0.42,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          beam.position.y = 4;
          fx.add(ring, glow, beam);
          t.mesh.add(fx);
          t.recallFx = fx;
        }
        if (t.recallFx) t.recallFx.visible = recalling;
      }
    }
    for (const [id, t] of this.tracked) {
      if (!this.world.units.has(id)) {
        if (t.kind === 'wight') {
          const killed = t.mesh.visible && (this.world.wasKilled?.(id) ?? true);
          this.wights.remove(id, killed, performance.now());
          this.unitLayer.remove(t.mesh);
          this.tracked.delete(id);
          this.veils.lift(id);
          continue;
        }
        t.embers?.clear();
        t.duel?.clear();
        t.pinChains?.release();
        // Fog and the planet's moving window can remove a living body.
        if (t.pose && this.world.wasKilled?.(id) === false) t.mesh.visible = false;
        if (t.mesh.visible) {
          if (t.kind === 'warden') {
            // A removal need not be a kill. Colour a transfer only on a
            // fresh, public team buff in the same tick.
            let tint = 0xde9eff;
            if (!this.planet)
              for (const team of [0, 1] as const) {
                const until = this.world.teamBuff(team)?.until ?? 0;
                if (until <= (this.boons.get(team) ?? 0)) continue;
                tint = TEAM_LIGHT[this.look(team)] ?? tint;
                this.vfx.onSound('shell_chord', t.curr.x, t.curr.z);
                for (const [uid, recipient] of this.tracked) {
                  const ally = this.world.units.get(uid);
                  if (
                    ally?.kind === 'champion' &&
                    ally.team === team &&
                    !ally.dead &&
                    recipient.mesh.visible
                  ) {
                    blessing(this.vfx, recipient.mesh, 'crown');
                  }
                }
              }
            this.vfx.rings.spawn(t.curr.x, t.curr.z, 3.6, tint, 640, { width: 0.18, alpha: 0.84 });
            this.vfx.sparkBurst(t.curr.x, 1.37, t.curr.z, tint, 17, 5, { life: 0.64, up: 5 });
          } else if (t.kind === 'minion') {
            this.vfx.sparkBurst(t.curr.x, 0.8, t.curr.z, 0xd8d0c0, 4, 3.5, {
              life: 0.3,
              size: 0.28,
            });
          } else if (t.kind === 'tower' || t.kind === 'sanctum') {
            const near = this.sfxGain(t.curr.x, t.curr.z);
            this.vfx.debris.burst(t.curr.x, t.curr.z, 0x8a8a92, 14, { up: 11, size: 0.34 });
            this.vfx.smokePuffs(t.curr.x, t.curr.z, 0x777770, 10, 2.4);
            this.vfx.glowFlash(t.curr.x, 2.5, t.curr.z, 4.5, 0xffc878, 0.4);
            this.vfx.rings.spawn(t.curr.x, t.curr.z, 5, 0xffc878, 650, { alpha: 0.6 });
            this.vfx.lightPulse(t.curr.x, t.curr.z, 0xffc878, 3, 500);
            this.addShake(0.2 + 0.3 * near);
          }
        }
        // Fade out instead of popping, then dispose for real (units churn
        // by the hundreds per match).
        this.endShieldFx(t, false);
        const creature = this.creatureVisuals.get(id);
        if (creature) {
          // The authored death plays before the creature fades; its bars go.
          this.creatureVisuals.delete(id);
          this.creatureRests.delete(id);
          creature.playDeath();
          t.overhead.visible = false;
          this.dying.push({
            mesh: t.mesh,
            start: performance.now(),
            holdMs:
              creature instanceof VoidmaulVisual ? creature.deathDurationMs : CREATURE_FALL_MS,
            step: (dtMs) => creature.update(dtMs, { moving: false, speed: 0 }),
          });
          const dispose = t.mesh.userData.dispose as (() => void) | undefined;
          t.mesh.userData.dispose = () => {
            dispose?.();
            creature.dispose();
          };
        } else if (t.pose && t.mesh.visible) {
          const pose = t.pose;
          const holdMs = t.kind === 'warden' ? 720 : t.kind === 'camp' ? 380 : 230;
          const start = performance.now();
          const phase = t.stride;
          const walk = t.walkAmp;
          t.overhead.visible = false;
          this.dying.push({
            mesh: t.mesh,
            start,
            holdMs,
            fall: (now) => {
              const age = Math.max(0, Math.min(1, (now - start) / holdMs));
              const fall = age * age * (3 - 2 * age);
              pose(start + holdMs * age, phase, walk, 0, fall);
            },
          });
        } else {
          this.dying.push({ mesh: t.mesh, start: performance.now() });
        }
        this.tracked.delete(id);
        this.veils.lift(id);
        this.swirls.delete(id);
        const cv = this.championVisuals.get(id);
        if (cv) {
          this.championVisuals.delete(id);
          const key = t.mesh.userData.poolKey as string | undefined;
          if (this.planet && key !== undefined) {
            // Kept for the champion's return: taken off its body once the
            // fade is over, the hit flash put back first.
            if (t.flashMats) restoreHitFlash(t.flashMats);
            t.flashMats = null;
            const entry = this.dying[this.dying.length - 1];
            if (entry?.mesh === t.mesh) entry.release = () => this.poolVisual(key, cv);
          } else {
            // Stop the mixer now; the clone's GPU resources go with the mesh
            // when the death fade hands it to disposeDeep.
            cv.dispose();
          }
        }
      }
    }

    this.terrain.lightRings?.(
      this.world.ringClocks(),
      (id) => this.tracked.get(id)?.mesh.visible === true,
      this.world.time,
    );
    this.waitingForWarden = this.world.objectiveSpawnAt() !== null;
    if (!this.planet)
      for (const team of [0, 1] as const)
        this.boons.set(team, this.world.teamBuff(team)?.until ?? 0);

    for (const [id, p] of this.world.projectiles) {
      const t = this.trackedProjectiles.get(id);
      if (!t) {
        const teamLight = TEAM_LIGHT[this.look(p.team)] ?? 0xffffff;
        const crown = this.crownFlight(p);
        // A structure's bolt is the authored missile (vfx/tower_shot_fx.ts),
        // whatever art the bolt would otherwise get.
        const vis = crown ? null : spellVisualOf(p.vfx, this.world);
        const paint = crown ? null : castPaint(this.world.units, p.vfx, p.sourceId, p.casterSkin);
        const colors = spellColorsOf(p.vfx, this.world, teamLight, vis?.projectilePalette, paint);
        const mesh = crown
          ? this.towerShots.projectile(performance.now())
          : vis?.projectile
            ? vis.projectile(p.radius, colors)
            : buildProjectileMesh(p, this.world, teamLight, paint);
        // An authored bolt is painted; the plain one is built in its colours.
        if (paint && vis?.projectile) dyeEffect(mesh, paint);
        const spawnOfs = this.muzzleOffset(p);
        mesh.position.set(
          p.pos.x + (spawnOfs?.x ?? 0),
          PROJECTILE_Y +
            this.groundHeight(p.pos.x, p.pos.z) +
            (spawnOfs?.y ?? 0) +
            (crown ? this.crownLiftAt(crown, p.pos.x, p.pos.z) : 0),
          p.pos.z + (spawnOfs?.z ?? 0),
        );
        // Headed the right way from its first frame: the per-frame turn
        // reads the tick delta, which is zero until the second sync, and a
        // meter-long tracer pointing down +x for a tick is a visible flinch.
        const heading = this.spawnHeading(p);
        if (heading) mesh.rotation.y = -Math.atan2(heading.z, heading.x);
        if (crown && p.sourceId) this.launchTowerShot(p.sourceId, crown, mesh.position, heading);
        if (p.vfx === 'ashvyn_A') {
          const archer = this.tracked.get(p.sourceId);
          if (archer?.mesh.visible) {
            paintEffects(this.vfx, paint);
            archer.duel?.nightbow?.fire(this.vfx, mesh, this.championVisuals.get(p.sourceId)?.root);
            paintEffects(this.vfx, null);
          }
        }
        this.scene.add(mesh);
        this.trackedProjectiles.set(id, {
          twinTarget:
            p.vfx === 'ashvyn_A' && mesh.getObjectByName('twinArrow')
              ? p.homingTargetId
              : undefined,
          mesh,
          trailDistance: 0,
          color: colors.main,
          paint,
          prev: { x: p.pos.x, z: p.pos.z },
          curr: { x: p.pos.x, z: p.pos.z },
          tag: p.vfx,
          team: p.team,
          colors,
          vis,
          spawnOfs,
          bornAt: performance.now(),
          crown,
        });
      } else {
        if (t.twinTarget === null) t.twinTarget = p.homingTargetId;
        t.prev = t.curr;
        t.curr = { x: p.pos.x, z: p.pos.z };
      }
    }
    for (const [id, t] of this.trackedProjectiles) {
      if (!this.world.projectiles.has(id)) {
        const tail = trailEnd(t.tag);
        if (tail && t.mesh.visible) this.vfx.onSound(tail, t.curr.x, t.curr.z);
        paintEffects(this.vfx, t.paint);
        // Authored impact where the bolt ended; tagged spells burst in
        // their own school; auto-attack bolts without authored art (the
        // '_A' tags and the untagged minion bolts) land a real contact
        // spark at body height instead of a flat ground ring.
        if (t.crown) {
          // The sim ends a homing bolt at the edge of its victim's body;
          // the strike lands on the victim itself, at its drawn position.
          const victim = this.tracked.get(t.crown.targetId);
          const hit = victim?.mesh.visible ? victim.mesh.position : t.mesh.position;
          this.towerShots.impact(
            hit.x,
            victim?.mesh.visible ? hit.y + PROJECTILE_Y : hit.y,
            hit.z,
            hit.x - t.prev.x,
            0,
            hit.z - t.prev.z,
            performance.now(),
            this.vfx,
          );
        } else if (this.stillwards.stop(t.prev, t.curr, t.team, performance.now(), this.vfx)) {
          // Broken on a dome: its spark is drawn, and it hit nobody.
        } else if (t.vis?.impact) t.vis.impact(this.vfx, t.curr.x, t.curr.z, t.colors);
        else {
          const { x, z } = t.curr;
          if (t.tag && !t.tag.endsWith('_A')) {
            genericImpact(this.vfx, x, z, t.colors, x - t.prev.x, z - t.prev.z);
          } else {
            this.vfx.contact(x, z, x - t.prev.x, z - t.prev.z, t.color, t.tag ? 1 : 0.7);
          }
        }
        paintEffects(this.vfx, null);
        this.scene.remove(t.mesh);
        disposeDeep(t.mesh);
        this.trackedProjectiles.delete(id);
      }
    }

    for (const [id, z] of this.world.zones) {
      // Its caster, or the viewer, changed sides: drawn again as what it is
      // to the viewer now.
      const drawn = this.trackedZones.get(id);
      if (drawn && drawn.hostile !== (z.team !== this.viewerTeam)) {
        this.scene.remove(drawn.mesh);
        disposeDeep(drawn.mesh);
        this.trackedZones.delete(id);
      }
      if (!this.trackedZones.has(id)) {
        const paint = castPaint(this.world.units, z.vfx, z.sourceId, z.casterSkin);
        const teamTint = TEAM_TINT[this.look(z.team)];
        const colors = spellColorsOf(z.vfx, this.world, teamTint, undefined, paint);
        const vis = spellVisualOf(z.vfx, this.world);
        const hostile = z.team !== this.viewerTeam;
        const mesh = vis?.zone
          ? vis.zone(z.radius, colors, hostile)
          : buildZoneMesh(z, this.world, TEAM_TINT[this.look(z.team)], hostile, paint);
        if (paint && vis?.zone) dyeEffect(mesh, paint);
        mesh.position.set(z.pos.x, this.groundHeight(z.pos.x, z.pos.z) + 0.1, z.pos.z);
        mesh.visible = !this.world.zoneSeen || this.world.zoneSeen(this.viewerTeam, z);
        // One new scar per knock, even when several wights climb out.
        // Recolouring or revealing an old scar must not replay the gesture.
        if (!drawn && mesh.visible && z.vfx === 'sabran_P' && z.until - this.world.time >= 0.4)
          this.championVisuals.get(z.sourceId)?.playKnock();
        // Telegraphs must never lose the draw-order lottery against the
        // river's translucent layers: lift catalog meshes above them.
        if (vis?.zone) {
          mesh.traverse((c) => {
            if (c.renderOrder === 0) c.renderOrder = 4;
          });
        }
        this.scene.add(mesh);
        const spec = resolveSpec(z.vfx, this.world);
        // Only a freshly triggered, visible cloud. A planted pod has the
        // separate _trap tag and revealing an older cloud must stay silent.
        if (
          mesh.visible &&
          !drawn &&
          z.vfx === 'nisk_R' &&
          spec?.kind === 'trap' &&
          z.until - this.world.time >= spec.burst.duration - 0.2
        )
          this.vfx.onSound('sourpod_burst', z.pos.x, z.pos.z);
        this.trackedZones.set(id, {
          mesh,
          paint,
          tag: z.vfx,
          colors,
          vis,
          radius: z.radius,
          x: z.pos.x,
          z: z.pos.z,
          bornAt: drawn?.bornAt ?? performance.now(),
          hostile,
          started:
            z.vfx === 'ashvyn_R' && z.until > 0 && spec?.kind === 'zone'
              ? z.until - spec.duration
              : undefined,
          hasDetonate: endsInBlast(z.vfx, this.world),
          custom: vis?.zone !== undefined,
        });
      }
    }
    for (const [id, tz] of this.trackedZones) {
      if (!this.world.zones.has(id)) {
        // A concealed zone must not give its position away through its
        // explosion, sound or shake.
        if (tz.hasDetonate && tz.mesh.visible) {
          paintEffects(this.vfx, tz.paint);
          if (tz.vis?.detonate) tz.vis.detonate(this.vfx, tz.x, tz.z, tz.radius, tz.colors);
          else genericDetonate(this.vfx, tz.x, tz.z, tz.radius, tz.colors);
          paintEffects(this.vfx, null);
        }
        this.scene.remove(tz.mesh);
        disposeDeep(tz.mesh);
        this.trackedZones.delete(id);
      }
    }

    // Ability walls: a rampart along the segment (rampart.ts: Korrath's
    // jagged stone, the Oathfield's banded ashlar), gone with the wall. The
    // sim already blocks the ground; this is purely the read.
    for (const [id, w] of this.world.walls) {
      if (this.trackedWalls.has(id)) continue;
      const dx = w.b.x - w.a.x;
      const dz = w.b.z - w.a.z;
      const length = Math.max(0.8, Math.hypot(dx, dz));
      const holder = buildRampart(id, length, w.ring !== undefined);
      holder.position.set((w.a.x + w.b.x) / 2, -1.3, (w.a.z + w.b.z) / 2);
      holder.position.y += this.groundHeight(holder.position.x, holder.position.z);
      holder.rotation.y = -Math.atan2(dz, dx);
      this.scene.add(holder);
      this.trackedWalls.set(id, { holder, bornMs: performance.now() });
      // The earth answers: dust and sparks along the rising line.
      const bursts = Math.max(2, Math.round(length / 1.2));
      for (let i = 0; i <= bursts; i++) {
        const t = i / bursts;
        const x = w.a.x + dx * t;
        const z = w.a.z + dz * t;
        this.vfx.sparkBurst(x, 0.4, z, 0xb9b19a, 6, 5, { life: 0.45, size: 0.4, gravity: 9 });
      }
      this.vfx.glowFlash((w.a.x + w.b.x) / 2, 0.8, (w.a.z + w.b.z) / 2, 1.4, 0xcfc7ae, 0.2);
    }
    for (const [id, t] of this.trackedWalls) {
      if (!this.world.walls.has(id)) {
        // Crumble: rubble and a softer dust fall where the rampart stood.
        const { x, z } = t.holder.position;
        this.vfx.sparkBurst(x, 0.9, z, 0x8d8877, 10, 3.5, { life: 0.5, size: 0.35, gravity: 11 });
        this.vfx.debris.burst(x, z, 0x6f6a5b, 8, { speed: 5, up: 7, size: 0.16 });
        this.scene.remove(t.holder);
        disposeDeep(t.holder);
        this.trackedWalls.delete(id);
        continue;
      }
      // The rise: the stones shove up out of the ground over the first beat.
      const p = Math.min(1, (performance.now() - t.bornMs) / 240);
      t.holder.position.y =
        this.groundHeight(t.holder.position.x, t.holder.position.z) - 1.3 * (1 - p) * (1 - p);
    }

    // Traveling dashes read as motion: a short-lived streak dot under any
    // unit in flight (offline worlds carry activeDash; the online mirror
    // shows the fast position updates instead).
    for (const [id, u] of this.world.units) {
      if (!u.activeDash || u.dead) continue;
      const actor = this.tracked.get(id);
      if (!actor?.mesh.visible || actor.duel) continue;
      this.vfx.glowFlash(u.pos.x, 0.35, u.pos.z, 0.55, 0xdfefff, 0.22);
    }

    this.syncWindups();
    this.fogStale = true;
  }

  // Windup telegraphs: build one for every visible champion charging a
  // cast, release or drop it when the charge resolves or cancels. The
  // fairness rule: if the enemy can see the caster, the enemy sees the aim.
  private syncWindups(): void {
    for (const [id, u] of this.world.units) {
      const t = this.tracked.get(id);
      const visible = t?.mesh.visible ?? false;
      const pending = u.kind === 'champion' && !u.dead && visible ? u.pendingSpell : null;
      const existing = this.windups.get(id);
      if (pending && u.championId) {
        if (existing && existing.key === pending.key) continue;
        if (existing) this.dropWindup(id, false);
        this.buildWindupFx(id, u, pending.key, pending.aim, pending.resolveAt);
      } else if (existing) {
        // Gone from pendingSpell: fired if the caster is alive and free,
        // canceled if a stun or death broke the charge.
        const fired = visible && !u.dead && !isStunned(u, this.world.time);
        this.dropWindup(id, fired);
      }
    }
    for (const id of [...this.windups.keys()]) {
      if (!this.world.units.has(id)) this.dropWindup(id, false);
    }
  }

  private buildWindupFx(
    id: number,
    u: Readonly<Unit>,
    key: AbilityKey,
    aim: Vec2,
    resolveAt: number,
  ): void {
    if (!u.championId) return;
    const def = this.world.championDef(u.championId)?.abilities[key];
    if (!def?.windup) return;
    const spec = def.spec;
    const school = schoolColorOf(spec);
    const hostile = u.team !== this.viewerTeam;
    // Warning orange for enemy charges, targeting blue for allied ones.
    const tone = hostile ? 0xff6a3a : 0x64c8ff;
    const group = new THREE.Group();
    const mat = (opacity: number): THREE.MeshBasicMaterial => {
      const m = new THREE.MeshBasicMaterial({
        color: tone,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      m.toneMapped = false;
      return m;
    };
    const flat = (mesh: THREE.Mesh, y: number): THREE.Mesh => {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      return mesh;
    };
    let fill: THREE.Mesh | null = null;
    let fillMode: WindupFx['fillMode'] = null;
    let len = 0;
    let width = 1;
    let followCaster = false;
    const clampAim = (range: number): Vec2 => {
      const dx = aim.x - u.pos.x;
      const dz = aim.z - u.pos.z;
      const d = Math.hypot(dx, dz);
      if (d <= range || d === 0) return { x: aim.x, z: aim.z };
      return { x: u.pos.x + (dx / d) * range, z: u.pos.z + (dz / d) * range };
    };
    let shownAim = aim;
    const guide = buildChargeGuide(`${u.championId}_${key}`, spec, hostile, this.terrain.heightAt);
    if (guide) {
      followCaster = true;
      if (spec.kind === 'dash') shownAim = clampAim(spec.range);
      group.add(guide.group);
    } else if (spec.kind === 'skillshot' || spec.kind === 'dash' || spec.kind === 'crack') {
      followCaster = true;
      len = spec.range;
      width = Math.max(0.8, (spec.kind === 'dash' ? 0.5 : spec.radius) * 2);
      if (spec.kind === 'dash') {
        shownAim = clampAim(spec.range);
        len = Math.hypot(shownAim.x - u.pos.x, shownAim.z - u.pos.z) || spec.range;
      }
      // A unit strip stretched to the range: on the planet cut along its
      // length so the bend lays it on the curve (a 120 m line included).
      const cuts = this.lineSegments(len);
      const outlineGeo = new THREE.PlaneGeometry(width, 1, 1, cuts);
      outlineGeo.translate(0, 0.5, 0);
      const outline = flat(new THREE.Mesh(outlineGeo, mat(0.24)), 0.12);
      outline.scale.y = len;
      group.add(outline);
      const fillGeo = new THREE.PlaneGeometry(width * 0.92, 1, 1, cuts);
      fillGeo.translate(0, 0.5, 0);
      fill = flat(new THREE.Mesh(fillGeo, mat(0.48)), 0.13);
      fill.scale.y = 0.001;
      group.add(fill);
      fillMode = 'length';
      // Hard edge rails: the classic MOBA read that survives any ground color.
      const rails: THREE.Mesh[] = [];
      for (const side of [-1, 1]) {
        const railGeo = new THREE.PlaneGeometry(0.14, 1, 1, cuts);
        railGeo.translate((side * width) / 2, 0.5, 0);
        const rail = flat(new THREE.Mesh(railGeo, mat(0.85)), 0.14);
        rail.scale.y = len;
        group.add(rail);
        rails.push(rail);
      }
      // The line meshes re-aim per frame; updateWindups spins these.
      group.userData.line = [outline, fill, ...rails];
      if (spec.kind === 'dash' && spec.landRadius) {
        const land = flat(
          new THREE.Mesh(
            new THREE.RingGeometry(spec.landRadius - 0.14, spec.landRadius, 36),
            mat(0.7),
          ),
          0.12,
        );
        group.userData.landRing = land;
        group.add(land);
      }
      group.position.set(u.pos.x, this.groundHeight(u.pos.x, u.pos.z), u.pos.z);
    } else if (spec.kind === 'zone') {
      shownAim = clampAim(def.castRange);
      group.add(
        flat(
          new THREE.Mesh(new THREE.RingGeometry(spec.radius - 0.32, spec.radius, 44), mat(0.85)),
          0.12,
        ),
      );
      fill = flat(new THREE.Mesh(new THREE.CircleGeometry(spec.radius, 40), mat(0.3)), 0.13);
      fill.scale.setScalar(0.01);
      group.add(fill);
      fillMode = 'radial';
      group.position.set(shownAim.x, this.groundHeight(shownAim.x, shownAim.z), shownAim.z);
    } else if (spec.kind === 'cone') {
      followCaster = true;
      const start = -spec.halfAngle;
      const angle = 2 * spec.halfAngle;
      const rim = flat(
        new THREE.Mesh(
          new THREE.RingGeometry(spec.range - 0.13, spec.range, 32, 1, start, angle),
          mat(0.88),
        ),
        0.13,
      );
      const outline = flat(
        new THREE.Mesh(new THREE.CircleGeometry(spec.range, 32, start, angle), mat(0.17)),
        0.11,
      );
      fill = flat(
        new THREE.Mesh(new THREE.CircleGeometry(spec.range, 32, start, angle), mat(0.34)),
        0.12,
      );
      group.add(outline, rim, fill);
      group.userData.cone = [outline, rim, fill];
      fillMode = 'radial';
      group.position.set(u.pos.x, this.groundHeight(u.pos.x, u.pos.z), u.pos.z);
    } else {
      // Burst, targeted: a charging circle around the caster.
      followCaster = true;
      const r = spec.kind === 'burst' ? spec.radius : Math.max(2, def.castRange);
      group.add(flat(new THREE.Mesh(new THREE.RingGeometry(r - 0.14, r, 44), mat(0.7)), 0.12));
      fill = flat(new THREE.Mesh(new THREE.CircleGeometry(r, 40), mat(0.24)), 0.13);
      fill.scale.setScalar(0.01);
      group.add(fill);
      fillMode = 'radial';
      group.position.set(u.pos.x, this.groundHeight(u.pos.x, u.pos.z), u.pos.z);
    }
    this.scene.add(group);
    const durMs = def.windup * 1000;
    const remainingMs = Math.max(0, (resolveAt - this.world.time) * 1000);
    this.windups.set(id, {
      key,
      guide,
      group,
      fill,
      fillMode,
      aim: shownAim,
      len,
      width,
      startMs: performance.now() - (durMs - remainingMs),
      durMs,
      colors: school,
      vis: spellVisualOf(`${u.championId}_${key}`, this.world),
      specKind: spec.kind,
      followCaster,
    });
  }

  private dropWindup(id: number, fired: boolean): void {
    const w = this.windups.get(id);
    if (!w) return;
    this.windups.delete(id);
    const t = this.tracked.get(id);
    const fromX = t?.curr.x ?? w.aim.x;
    const fromZ = t?.curr.z ?? w.aim.z;
    if (fired) {
      paintEffects(this.vfx, unitPaint(this.world.units, id));
      // The authored release bang (a rifle shot), distance attenuated like
      // every other combat sound.
      if (w.vis?.releaseSfx) {
        playSfx(w.vis.releaseSfx, id === this.followId ? 1 : 0.7 * this.sfxGain(fromX, fromZ), {
          pan: id === this.followId ? 0 : this.sfxPan(fromX, fromZ),
        });
      }
      const release = w.vis?.release;
      if (release) {
        const tag = `${this.world.units.get(id)?.championId}_${w.key}`;
        const visual = this.championVisuals.get(id);
        fitCharge(visual, tag, Math.hypot(w.aim.x - fromX, w.aim.z - fromZ));
        releaseEffect(this.vfx, this.scene, visual, tag, (exit) =>
          release(
            this.vfx,
            fromX,
            fromZ,
            w.aim.x,
            w.aim.z,
            w.colors,
            tag === 'torv_E' && t ? stompPoint(t.mesh) : exit,
          ),
        );
      } else if (w.specKind === 'dash') {
        // A landing dash without authored art still thumps.
        this.vfx.sparkBurst(w.aim.x, 0.7, w.aim.z, w.colors.main, 8, 7, { life: 0.4 });
        this.vfx.rings.spawn(w.aim.x, w.aim.z, 2, w.colors.main, 420, { alpha: 0.6 });
      }
      paintEffects(this.vfx, null);
    }
    this.scene.remove(w.group);
    disposeDeep(w.group);
  }

  // Where a tracked unit is drawn this frame: the followed champion where
  // the world draws it ahead (selfDrawn), anything else between its last
  // two snapshots.
  private drawnXZ(id: number, t: { prev: Vec2; curr: Vec2 }, alpha: number): Vec2 {
    const ahead = id === this.followId ? this.selfDrawn : null;
    if (ahead) return { x: ahead.x, z: ahead.z };
    return {
      x: t.prev.x + (t.curr.x - t.prev.x) * alpha,
      z: t.prev.z + (t.curr.z - t.prev.z) * alpha,
    };
  }

  // The followed champion where this frame drew it, when the world draws
  // it ahead of its newest state (the in-match guidance's arrow starts at
  // its feet); null when it is drawn between snapshots.
  selfDrawnAt(): Vec2 | null {
    if (!this.selfDrawn) return null;
    if (this.planet) return this.planet.toSphere(this.selfDrawn.x, this.selfDrawn.z);
    return { x: this.selfDrawn.x, z: this.selfDrawn.z };
  }

  // Per-frame telegraph upkeep: follow the caster, re-aim line shapes,
  // grow the progress fill, and run the charge effect at the caster.
  private updateWindups(now: number, alpha: number): void {
    for (const [id, w] of this.windups) {
      const t = this.tracked.get(id);
      if (!t) continue;
      const { x: cx, z: cz } = this.drawnXZ(id, t, alpha);
      w.group.visible = t.mesh.visible;
      if (!w.group.visible) continue;
      if (w.followCaster) {
        w.group.position.x = cx;
        w.group.position.z = cz;
      }
      const cone = w.group.userData.cone as THREE.Mesh[] | undefined;
      if (cone) {
        const yaw = -Math.atan2(w.aim.z - cz, w.aim.x - cx);
        for (const part of cone) part.rotation.z = yaw;
      }
      const line = w.group.userData.line as THREE.Mesh[] | undefined;
      if (line) {
        const dx = w.aim.x - cx;
        const dz = w.aim.z - cz;
        if (Math.hypot(dx, dz) > 0.05) {
          const rot = Math.atan2(dx, dz) + Math.PI;
          for (const m of line) m.rotation.z = rot;
        }
      }
      const landRing = w.group.userData.landRing as THREE.Mesh | undefined;
      if (landRing) landRing.position.set(w.aim.x - cx, 0.12, w.aim.z - cz);
      const progress = Math.max(0, Math.min(1, (now - w.startMs) / w.durMs));
      w.guide?.update(w.group.position, w.aim, progress);
      if (w.fill) {
        if (w.fillMode === 'length') w.fill.scale.y = Math.max(0.001, progress * w.len);
        else w.fill.scale.setScalar(Math.max(0.01, progress));
      }
      paintEffects(this.vfx, unitPaint(this.world.units, id));
      if (w.vis?.windupTick)
        w.vis.windupTick(
          this.vfx,
          cx,
          cz,
          progress,
          w.colors,
          16,
          w.vis.chargeAtMuzzle ? weaponPoint(this.scene, this.championVisuals.get(id)) : undefined,
        );
      else genericWindupTick(this.vfx, cx, cz, progress, w.colors);
      paintEffects(this.vfx, null);
    }
  }

  // The grade on the canvas, for a page drawing at its best: the top rung
  // of a context made with nothing left out.
  private gradePicture(top: boolean): void {
    this.graded = top && this.dial.leanLevel === 0;
    this.gl.domElement.style.filter = this.graded ? 'saturate(1.08) contrast(1.05)' : '';
  }

  // Dark ground where the viewer's team has no sight, soft-edged holes
  // around every friendly unit.
  private paintFog(): void {
    const g = this.fogCanvas.getContext('2d');
    if (!g) return;
    const pixels = this.fogCanvas.width;
    const scale = pixels / this.world.map.size;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, pixels, pixels);
    g.fillStyle = 'rgba(0, 0, 0, 0.44)';
    g.fillRect(0, 0, pixels, pixels);
    g.globalCompositeOperation = 'destination-out';
    for (const u of this.world.units.values()) {
      // A neutral body's nominal team gives nobody sight: without this a
      // ring's creature punched a hole in team 0's fog around its own
      // platform (the maintainer's complaint, ADR 0023).
      if ((u.team !== this.viewerTeam && u.id !== this.sightId) || u.dead || u.neutral) continue;
      const r = Math.max(4, u.sightRange) * scale;
      const x = u.pos.x * scale;
      const y = u.pos.z * scale;
      const grad = g.createRadialGradient(x, y, r * 0.55, x, y, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // A ring's whole circle while its creature rises (render/ring_fog.ts):
    // paint only, the units on the ring are still the sim's to reveal.
    for (const clock of this.world.ringClocks()) {
      const age = clock.roseAt !== null ? this.world.time - clock.roseAt : null;
      const open = ringFogOpening(clock.unitId !== null ? age : null);
      if (open <= 0) continue;
      const site = this.world.map.rings?.find((r) => r.id === clock.ring);
      if (!site) continue;
      const x = site.x * scale;
      const y = site.z * scale;
      const inner = site.r * scale;
      const outer = (site.r + RING_FOG_EDGE) * scale;
      const grad = g.createRadialGradient(x, y, inner, x, y, outer);
      grad.addColorStop(0, `rgba(0,0,0,${open})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, outer, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(0,0,0,${open})`;
      g.beginPath();
      g.arc(x, y, inner, 0, Math.PI * 2);
      g.fill();
    }
    this.fogTexture.needsUpdate = true;
  }

  // alpha in [0, 1): progress through the current tick, for interpolation.
  // `frameAt`: the time requestAnimationFrame handed the frame, which the
  // quality dial reads the screen's refresh from. `draw` false: everything
  // is placed but the frame is not drawn (game/draw_yield.ts).
  render(alpha: number, frameAt?: number, draw = true): void {
    // A new frame: the canvas's place is read again, once.
    this.canvasAt.forget();
    // No context, or a restored one still waiting on the terrain's
    // pictures: a draw now would upload the closed ones.
    if (this.picture.blocked()) {
      this.dial.gap();
      return;
    }
    const now = performance.now();
    // The map's programs still linking: the picture waits for them.
    if (this.warmup?.holds(now)) {
      this.dial.gap();
      return;
    }
    const dtMs = Math.min(100, now - this.lastFrameAt);
    this.lastFrameAt = now;
    if (this.fogStale) {
      this.fogStale = false;
      this.paintFog();
    }
    this.vfx.lean = !this.dial.rung.shadows;
    // The planet: its stage first (the drop, the landing), then the chart
    // re-centered on the focus, everything already placed carried along.
    if (this.planet) {
      const follow = this.followId !== null ? this.planet.base.units.get(this.followId) : undefined;
      this.planet.update(now, dtMs, this.fogTexture, follow?.pos ?? null);
      const remap =
        this.planet.takeRemap() ?? this.planet.recenterOn(this.camFocus.x, this.camFocus.z);
      if (remap) this.rechart(remap);
    }

    // Flush the deferred damage numbers: combat notes have run by now, so
    // any victim the viewer hit this tick is skipped (its gold number is
    // already up) and the rest print small and neutral.
    if (this.pendingDamage.length > 0) {
      for (const p of this.pendingDamage) {
        if (this.selfHitTargets.has(p.unitId)) continue;
        const u = this.world.units.get(p.unitId);
        const t = this.tracked.get(p.unitId);
        if (!u || !t?.mesh.visible) continue;
        if (!t.post)
          playSfx('hit', 0.33 * this.sfxGain(u.pos.x, u.pos.z), {
            pan: this.sfxPan(u.pos.x, u.pos.z),
          });
        const over = t.size.overhead(t.barY) + 1.1;
        this.fct.spawnAmbient(p.amount, u.pos.x, over, u.pos.z, p.unitId);
      }
      this.pendingDamage.length = 0;
    }
    this.selfHitTargets.clear();
    this.selfDrawn =
      this.followId !== null ? (this.world.predictedPos?.(this.followId, now) ?? null) : null;
    let followPos: THREE.Vector3 | null = null;
    let watchPos: THREE.Vector3 | null = null;
    const fadeAt: { id: number; x: number; y: number; z: number }[] = [];
    const crowned: Parameters<PlanetStage['seatStature']>[0][number][] = [];
    if (draw) this.contacts.begin(this.tracked.size);
    for (const [id, t] of this.tracked) {
      const ahead = id === this.followId ? this.selfDrawn : null;
      const { x, z } = this.drawnXZ(id, t, alpha);
      const dx = ahead ? (ahead.heading?.x ?? 0) : t.curr.x - t.prev.x;
      const dz = ahead ? (ahead.heading?.z ?? 0) : t.curr.z - t.prev.z;
      // The time that step took: the prediction's heading is one tick's,
      // two snapshots are the gap between them apart.
      const stepS = ahead ? DT : this.tickGapS;
      const speed = Math.hypot(dx, dz) / stepS;
      const creature = this.creatureVisuals.get(id);
      // A rigged creature turns and walks like the living do.
      const living =
        t.kind === 'champion' ||
        t.kind === 'wight' ||
        t.pose !== undefined ||
        creature !== undefined;
      const moving =
        living && (ahead ? ahead.heading !== null : Math.abs(dx) + Math.abs(dz) > 0.02);

      if (living) {
        // Smoothly turn to face the direction of motion.
        if (moving && now >= t.swingUntil - RECOVERY_MS && now >= (t.bowAimUntil ?? 0)) {
          const target = Math.atan2(dx, dz);
          let dyaw = target - t.yaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          t.yaw += dyaw * blendMotion(dtMs, 62);
        } else if (creature) {
          // Home and calm, a creature turns back to its lane.
          const rest = this.creatureRests.get(id);
          if (
            rest &&
            now - t.swingUntil > REST_AFTER_SWING_MS &&
            Math.abs(x - rest.home.x) + Math.abs(z - rest.home.z) < HOME_RADIUS
          ) {
            let dyaw = rest.yaw - t.yaw;
            while (dyaw > Math.PI) dyaw -= Math.PI * 2;
            while (dyaw < -Math.PI) dyaw += Math.PI * 2;
            t.yaw += dyaw * blendMotion(dtMs, 320);
          }
        }
        t.mesh.rotation.y = t.yaw;
        // Blend the walk cycle in and out instead of snapping.
        t.walkAmp += ((moving ? 1 : 0) - t.walkAmp) * blendMotion(dtMs, 75);
        if (moving) t.stride += strideStep(speed, dtMs);
      }

      const phase = t.stride;
      const cv = this.championVisuals.get(id);
      // Rigged champions bob inside their clips; only figures fake it.
      let bobY = cv || creature || t.pose ? 0 : Math.abs(Math.sin(phase)) * 0.1 * t.walkAmp;
      // Airborne (knockups): the whole body lifts and hangs.
      if (living) {
        const unit = this.world.units.get(id);
        if (unit?.statuses.some((st) => st.kind === 'airborne' && st.until > this.world.time)) {
          bobY = 1.2 + Math.sin(now * 0.02) * 0.15;
        }
      }
      // On the planet: thrown along a pad's arc, or the last of the drop.
      if (this.planet && t.kind === 'champion') bobY += this.planet.liftOf(id, x, z);
      // Auto-attack lunge: a short hop toward the victim.
      const swinging = t.swingUntil > now;
      const swingK =
        swinging && !(creature instanceof VoidmaulVisual)
          ? swingPose(now - t.swingUntil + RECOVERY_MS + t.swingWindup, t.swingWindup)
          : 0;
      const ground = this.groundHeight(x, z);
      t.mesh.position.set(
        x + t.swingDir.x * swingK * t.swingReach,
        ground + bobY,
        z + t.swingDir.z * swingK * t.swingReach,
      );
      if (draw && t.mesh.visible && !t.wasDead) {
        const reach = t.kind === 'tower' ? 2.1 : this.dial.rung.shadows ? 0 : 0.9;
        this.contacts.add(
          t.mesh.position,
          ground,
          t.footprint * t.size.value,
          reach,
          this.planet ? this.terrain.heightAt : undefined,
        );
      }
      if (swinging) t.mesh.rotation.y = t.yaw;
      // The overhead UI never turns with the body: its anchors stay put.
      // On the planet it also turns to the camera on the curve, and hides
      // behind the horizon (its marks draw through everything).
      t.overhead.rotation.y = -t.mesh.rotation.y;
      if (this.planet) {
        t.overhead.rotation.y += this.planet.overheadYaw(x, z);
        t.overhead.visible = this.planet.sees(x, z, t.barY + 1);
        // Shadows from the bodies near the focus only (the shadow pass
        // draws each caster's body a second time).
        const casts = t.mesh.visible && this.planet.castsShadow(x, z);
        if (t.mesh.userData.casts !== casts) {
          t.mesh.userData.casts = casts;
          t.mesh.traverse((o) => {
            if (!(o as THREE.Mesh).isMesh) return;
            if (o.userData.caster === undefined) o.userData.caster = o.castShadow;
            o.castShadow = casts && o.userData.caster === true;
          });
        }
      }

      if (t.kind === 'wight') this.placeWight(id, t, moving, speed, dtMs, now);
      if (t.huntedMark?.visible) tickMark(t.huntedMark, now);
      const anim = t.mesh.userData.anim as AnimParts | undefined;
      creature?.update(dtMs, { moving, speed }, (at) =>
        this.vfx.particles.spawn({
          x: at.x + (Math.random() - 0.5) * 0.4,
          y: at.y,
          z: at.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 0.6,
          vy: 1.4 + Math.random() * 1.4,
          vz: (Math.random() - 0.5) * 0.6,
          life: 0.7 + Math.random() * 0.6,
          size0: 0.22 + Math.random() * 0.14,
          size1: 0.05,
          color0: 0xffd070,
          color1: 0xff3a08,
          alpha0: 0.95,
          alpha1: 0,
          sprite: SPRITE.fleck,
          gravity: -0.6,
          drag: 0.8,
        }),
      );
      if (cv) {
        // The rigged path: the mixer owns the pose; one-shots (attack, cast,
        // hit, death) are fired from combat notes and sync edges. Speed is
        // the measured per-tick displacement, so slows and hastes read in
        // the stride.
        if (t.embers?.guarding) cv.landCast('W');
        const actor = this.world.units.get(id);
        cv.update(dtMs, {
          travelEnded: !traveling(actor),
          moving,
          windingUp: this.windups.has(id),
          dead: actor?.dead ?? false,
          speed,
        });
      } else if (anim) {
        // Walk cycle on the limb pivots; a slow breath at rest.
        const swing = Math.sin(phase) * t.walkAmp;
        anim.legs[0]!.rotation.x = swing * 0.7;
        anim.legs[1]!.rotation.x = -swing * 0.7;
        anim.arms[0]!.rotation.x = -swing * 0.5;
        // The right arm strikes during an auto-attack swing.
        anim.arms[1]!.rotation.x = swinging ? -1.7 * swingK : swing * 0.5;
        // Spell casts read on the body: both arms raise, held high for the
        // whole charge of a windup.
        if (this.windups.has(id)) {
          anim.arms[0]!.rotation.x = -2.3;
          anim.arms[1]!.rotation.x = -2.3;
        } else if (t.castUntil > now && !swinging) {
          const castK = Math.sin(((t.castUntil - now) / 420) * Math.PI);
          anim.arms[0]!.rotation.x = -2.1 * castK;
          anim.arms[1]!.rotation.x = -2.1 * castK;
        }
        const breath = Math.sin(now * 0.0021 + id) * (1 - t.walkAmp);
        anim.torso.scale.y = 1 + breath * 0.025;
        anim.head.position.y = 2.02 + breath * 0.03;
      } else if (t.pose) {
        const rise =
          t.riseStart === undefined ? 1 : Math.min(1, Math.max(0, (now - t.riseStart) / 670));
        t.pose(now, phase, t.walkAmp, swingK, 0, rise);
      }

      t.embers?.tick(now, this.world.time);
      t.duel?.tick(now, this.world.time, alpha, cv?.root);
      t.pinChains?.tick(now, this.vfx.reducedEffects);
      t.post?.tick(now);
      // Recall channel spin: the ring breathes and the column throbs.
      if (t.recallFx?.visible) {
        t.recallFx.rotation.y = now * 0.004;
        const ringMesh = t.recallFx.children[0] as THREE.Mesh | undefined;
        if (ringMesh) ringMesh.scale.setScalar(1 + 0.1 * Math.sin(now * 0.006));
        const beamMat = (t.recallFx.children[2] as THREE.Mesh | undefined)?.material as
          | THREE.MeshBasicMaterial
          | undefined;
        if (beamMat) beamMat.opacity = 0.32 + 0.18 * Math.sin(now * 0.008);
      }

      // Cast pulse: a brief swell of the whole body.
      let s = 1;
      if (t.pulseUntil > now) s = 1 + 0.16 * Math.sin(((t.pulseUntil - now) / 280) * Math.PI);
      if (t.kind === 'champion' && this.planet) {
        const giant = id === this.planet.giant;
        const steps = this.world.units.get(id)?.stature ?? 0;
        s *= t.size.step(now, giant, t.wasDead, this.vfx.reducedEffects, steps);
        if (steps > 0 && t.mesh.visible && !t.wasDead) {
          const height = (t.size.heightM ?? 2.4) * s;
          const girth = bodyEffectScale(this.world.units.get(id)?.championId) * s;
          crowned.push({ unitId: id, steps, x, z, lift: bobY, height, girth });
        }
        const { scale, lift } = t.size.over;
        t.overhead.scale.setScalar(scale);
        t.overhead.position.y = lift;
        if (t.size.took && t.mesh.visible) this.crownGiant(x, z, t.tint);
      }
      if (living) t.mesh.scale.setScalar(s);

      // Champion death fall: tip over and sink through the brief window the
      // corpse stays visible. Rigged champions play their death clip instead.
      if (t.kind === 'champion' && !cv) {
        if (t.deadUntil > now) {
          const age = 1 - (t.deadUntil - now) / 600;
          t.mesh.rotation.x = age * 1.2;
          t.mesh.position.y = this.groundHeight(x, z) - age * 0.6;
        } else {
          t.mesh.rotation.x = 0;
        }
      }

      // Hit flash: the body flares in its own colours, restored on expiry.
      if (t.flashUntil > now && !this.vfx.reducedEffects) {
        if (!t.flashMats) t.flashMats = collectFlashMats(t.mesh);
        applyHitFlash(t.flashMats, (t.flashUntil - now) / HIT_FLASH_MS);
      } else if (t.flashMats) {
        restoreHitFlash(t.flashMats);
        t.flashMats = null;
      }

      const spinners = t.mesh.userData.spinners as THREE.Object3D[] | undefined;
      if (spinners) for (const sp of spinners) sp.rotation.y = now * 0.0006;
      if (id === this.followId) followPos = new THREE.Vector3(x, this.groundHeight(x, z), z);
      if (id === this.watchId) watchPos = new THREE.Vector3(x, this.groundHeight(x, z), z);
      // The champions the planet's props thin out for: the followed one,
      // then the nearest others in view (planet_dusk.ts).
      if (this.planet && t.kind === 'champion' && t.mesh.visible) {
        fadeAt.push({ id, x, y: t.mesh.position.y, z });
      }
      // Its silhouette through what hides it: the followed champion's
      // always, the others' near the focus, in the relation's color.
      const ghost = t.mesh.userData.ghostMat as THREE.MeshBasicMaterial | undefined;
      if (ghost && this.planet) {
        const team = this.world.units.get(id)?.team;
        const color = ghostColor(
          id === this.followId ? 'own' : team === this.viewerTeam ? 'ally' : 'enemy',
        );
        ghost.visible =
          t.mesh.visible && color !== null && (id === this.followId || this.planet.nearFocus(x, z));
        if (color !== null && ghost.color.getHex() !== color) ghost.color.setHex(color);
      }
    }

    if (this.planet) {
      this.planet.setFadeTargets(fadeAt, this.followId);
      this.planet.seatGiant(now);
      this.planet.seatStature(crowned, now);
    }
    this.wights.coarse = this.smallScreen || !this.dial.rung.shadows;
    this.wights.focus = this.dial.rung.shadows ? null : this.camFocus;
    this.wights.draw(now);
    this.placeIndicators(now, alpha);
    this.updateAimPreview();
    this.drawProjectiles(now, alpha, dtMs);
    // An authored shield body lives exactly as long as the status it
    // dresses: ticked every frame with the time left, ended (with its
    // burst) the frame the status is gone, dropped silently on death.
    for (const [id, t] of this.tracked) {
      const fx = t.shieldFx;
      if (!fx) continue;
      const u = this.world.units.get(id);
      let until = -Infinity;
      for (const s of u?.statuses ?? []) {
        if (s.kind === 'shield' && s.until > this.world.time && s.until > until) until = s.until;
      }
      if (!u || u.dead || until === -Infinity) this.endShieldFx(t, !!u && !u.dead);
      else {
        fx.vis.shieldTick?.(fx.holder, now - fx.bornAt, (until - this.world.time) * 1000);
        if (fx.paint) dyeEffect(fx.holder, fx.paint);
      }
    }
    for (const [id, tz] of this.trackedZones) {
      // A hidden pod shows only while the viewer's team sees it (the
      // offline world answers; the online mirror only holds what is seen).
      const zone = this.world.zones.get(id);
      tz.mesh.visible = !zone || !this.world.zoneSeen || this.world.zoneSeen(this.viewerTeam, zone);
      if (!tz.mesh.visible) continue;
      if (!tz.custom) {
        const fill = tz.mesh.userData.fill as THREE.MeshBasicMaterial;
        fill.opacity = 0.14 + 0.04 * Math.sin(now * 0.006 + id);
      }
      paintEffects(this.vfx, tz.paint);
      tz.vis?.zoneTick?.(
        this.vfx,
        tz.mesh,
        tz.x,
        tz.z,
        tz.radius,
        tz.started === undefined
          ? now - tz.bornAt
          : Math.max(0, 1000 * (this.world.time + alpha * this.tickGapS - tz.started)),
        tz.colors,
        dtMs,
      );
      paintEffects(this.vfx, null);
      if (tz.paint && tz.vis?.zoneTick) dyeEffect(tz.mesh, tz.paint);
    }
    this.updateWindups(now, alpha);
    this.vfx.update(now, dtMs, this.camDirScene);
    this.updateStillwards(now);
    this.updateSnow(now, dtMs);
    this.voidmaulRifts.update(dtMs);
    this.voidmaulImpacts.update(dtMs);
    this.towerShots.update(now);
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]!;
      d.step?.(dtMs);
      d.fall?.(now);
      const age = (now - d.start - (d.holdMs ?? 0)) / 380;
      if (age < 0) continue;
      if (age >= 1) {
        d.release?.();
        (d.mesh.userData.dispose as (() => void) | undefined)?.();
        this.unitLayer.remove(d.mesh);
        this.scene.remove(d.mesh);
        disposeDeep(d.mesh);
        this.dying.splice(i, 1);
      } else {
        // Fall over and sink while shrinking, instead of popping away,
        // into the ground it stood on.
        d.mesh.scale.setScalar(Math.max(0.01, 1 - age));
        if (!d.fall) d.mesh.rotation.x = age * 1.1;
        d.mesh.position.y = this.groundHeight(d.mesh.position.x, d.mesh.position.z) - age * 0.35;
      }
    }
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const m = this.markers[i]!;
      const age = (now - m.bornAt) / 600;
      if (age >= 1) {
        this.scene.remove(m.mesh);
        m.material.dispose();
        // Only cast effects own their geometry.
        if (m.grow) m.mesh.geometry.dispose();
        this.markers.splice(i, 1);
      } else if (m.grow) {
        m.mesh.scale.setScalar(0.55 + 0.75 * age);
        m.material.opacity = 0.7 * (1 - age * age);
      } else if (m.mesh.geometry === this.moveGeometry) {
        const remaining = 1 - age;
        m.mesh.scale.setScalar(0.64 + 0.64 * remaining ** 3);
        m.material.opacity = 1 - age * age;
      } else {
        m.mesh.scale.setScalar(1 - 0.4 * age);
        m.material.opacity = 0.9 * (1 - age);
      }
    }

    this.fct.update(now, plateScale(this.viewHeight));

    const followed = this.followId !== null ? this.tracked.get(this.followId) : undefined;
    if (followPos && followed) {
      if (!this.planet) this.selfRing.rotation.y = followed.yaw;
      this.selfRing.position.x = followPos.x;
      this.selfRing.position.z = followPos.z;
      this.selfRing.position.y = this.groundHeight(followPos.x, followPos.z) + 0.07;
    }
    const selfUnit = this.followId !== null ? this.world.units.get(this.followId) : undefined;
    this.selfRing.visible = !!followPos && !!followed?.mesh.visible && !!selfUnit && !selfUnit.dead;
    this.terrain.trackPlayer?.(
      selfUnit?.kind === 'champion' &&
        !selfUnit.dead &&
        selfUnit.team === this.viewerTeam &&
        followed?.mesh.visible
        ? followPos
        : null,
    );
    this.towerReach.update(selfUnit ?? null, followPos, this.world.units.values(), now);
    this.terrain.updateTowers?.(
      this.world.units,
      this.world.time + alpha * this.tickGapS,
      this.vfx.reducedEffects,
    );
    this.terrain.updateCourts?.(
      this.viewerTeam,
      selfUnit && !selfUnit.dead && selfUnit.team === this.viewerTeam ? followPos : null,
      this.vfx.reducedEffects ? 0 : now / 1000,
    );

    // Low-hp warning: the vignette turns into a pulsing red frame under 30
    // percent health, scaling up as death gets closer.
    const hpFrac = selfUnit && !selfUnit.dead ? selfUnit.hp / selfUnit.maxHp : 1;
    const lowHp = lowHealthOpacity(hpFrac, this.vfx.reducedEffects ? 0 : now);
    if (lowHp !== null) {
      if (!this.lowHpActive) {
        this.lowHpActive = true;
        // Its own layer while it pulses: an opacity change then repaints
        // nothing.
        this.lowHpFrame.style.willChange = 'opacity';
        this.vignette.style.visibility = 'hidden';
      }
      this.lowHpFrame.style.opacity = lowHp.toFixed(3);
    } else if (this.lowHpActive) {
      this.lowHpActive = false;
      this.lowHpFrame.style.opacity = '0';
      this.lowHpFrame.style.willChange = '';
      this.vignette.style.visibility = '';
    }

    if (draw) this.contacts.finish();
    // Use the same point for the first frame of an edge pan and for follow.
    // Manual looks, the death camera and the planet keep their own targets.
    const tracking =
      watchPos ??
      (!this.planet && !this.freeCam && followPos && selfUnit?.team === this.viewerTeam
        ? courtFocus(
            this.world.map,
            this.viewerTeam,
            followPos,
            this.zoom,
            this.camera.aspect,
            this.viewHeight,
          )
        : followPos);
    this.updateFreeCam(dtMs, tracking);
    const destination =
      this.freeCam ??
      tracking ??
      new THREE.Vector3(this.world.map.size / 2, 0, this.world.map.size / 2);
    const subject = this.freeCam
      ? null
      : watchPos
        ? this.watchId
        : followPos
          ? this.followId
          : null;
    const target = this.lens.focus(
      now,
      destination,
      subject,
      this.vfx.reducedEffects || !!this.planet?.droppingNow || !!this.planet?.divingNow,
    );
    this.camFocus.x = target.x;
    this.camFocus.z = target.z;
    if (this.planet) {
      // The rig on the curve (the globe's orbit through the drop).
      const focus = target.clone();
      focus.y = this.groundHeight(focus.x, focus.z);
      this.stepRoyaleFrame(this.planet);
      this.planet.placeView(focus, this.zoom * this.punchZoom(now), dtMs);
      if (this.shakeAmp > 0.001) {
        const k = this.shakeAmp * this.shakeAmp * 0.55;
        this.camera.position.x += (Math.random() * 2 - 1) * k;
        this.camera.position.z += (Math.random() * 2 - 1) * k;
        this.shakeAmp = Math.max(0, this.shakeAmp - dtMs * 0.0021);
      }
      this.planet.sunFollow(this.sun);
      this.camera.getWorldDirection(this.camDir);
      this.camDirScene.set(this.camDir.x, this.camDir.y, -this.camDir.z);
      this.planet.bendScene(this.scene);
      // Left out: the next frame drawn is counted over the whole wait.
      if (!draw) return;
      this.dial.settle();
      this.placePlates();
      const restore = this.planet.beginDraw(this.vfx.pooledLights());
      this.gl.render(this.scene, this.camera);
      restore();
      this.programs.keep(this.gl.info.programs ?? []);
      this.shown();
      this.drew(now, frameAt);
      return;
    }
    const eye = this.toScene(target);
    this.camera.position.copy(eye).addScaledVector(this.cameraOffset, this.zoom);
    if (this.shakeAmp > 0.001) {
      const k = this.shakeAmp * this.shakeAmp * 0.55;
      this.camera.position.x += (Math.random() * 2 - 1) * k;
      this.camera.position.z += (Math.random() * 2 - 1) * k;
      this.shakeAmp = Math.max(0, this.shakeAmp - dtMs * 0.0021);
    }
    this.camera.lookAt(eye);
    this.camera.getWorldDirection(this.camDir);
    this.camDirScene.set(this.camDir.x, this.camDir.y, -this.camDir.z);
    // The fog sheet reads the canvas along the camera's rays, in its own
    // (mirrored) frame.
    this.fogMesh.updateWorldMatrix(true, false);
    this.fogMesh.worldToLocal(this.fogUniforms.cameraLocal.value.copy(this.camera.position));
    this.fogDim?.colFogFromWorld.value.copy(this.fogMesh.matrixWorld).invert();
    if (!draw) return;
    this.dial.settle();
    this.placePlates();
    this.snowfall?.look(this.camera);
    this.gl.render(this.scene, this.camera);
    this.programs.keep(this.gl.info.programs ?? []);
    this.shown();
    this.drew(now, frameAt);
  }

  // A frame drawn, begun at `began`: the quality dial judges it, unless it
  // was the planet's drop or dive (a view of its own, only glanced at for a
  // page far too slow), and starts afresh on the ground after them.
  private drew(began: number, frameAt: number | undefined): void {
    this.frameMeter?.draw(performance.now());
    const drop = this.planet !== null && (this.planet.droppingNow || this.planet.divingNow);
    if (drop) {
      this.viewingDrop = true;
      this.dial.aside(frameAt ?? began, performance.now() - began);
      return;
    }
    if (this.viewingDrop) {
      this.viewingDrop = false;
      this.dial.pause(began);
    }
    this.dial.frame(frameAt ?? began, performance.now() - began);
  }

  // A frame is on the canvas: the first one settles `drawn`.
  private shown(): void {
    if (!this.markDrawn) return;
    this.markDrawn();
    this.markDrawn = null;
  }

  // The planet's chart moved (planet_stage.ts): every point already placed
  // in it carried to the same spot of ground in the new one, the tracked
  // histories, the scene's placed objects, the pooled effects.
  private rechart(map: ChartRemap): void {
    const mv = (p: Vec2): Vec2 => map(p.x, p.z);
    for (const t of this.tracked.values()) {
      t.prev = mv(t.prev);
      t.curr = mv(t.curr);
    }
    for (const t of this.trackedProjectiles.values()) {
      t.prev = mv(t.prev);
      t.curr = mv(t.curr);
      if (t.crown) t.crown.from = mv(t.crown.from);
    }
    for (const tz of this.trackedZones.values()) {
      const q = map(tz.x, tz.z);
      tz.x = q.x;
      tz.z = q.z;
    }
    for (const w of this.windups.values()) w.aim = mv(w.aim);
    if (this.freeCam) {
      const q = map(this.freeCam.x, this.freeCam.z);
      this.freeCam.x = q.x;
      this.freeCam.z = q.z;
    }
    this.camFocus = mv(this.camFocus);
    this.lens.rechart(map);
    if (this.aimWorld) this.aimWorld = mv(this.aimWorld);
    const shift = (o: THREE.Object3D): void => {
      if (o.userData.chartFixed || o.userData.unbent) return;
      const q = map(o.position.x, o.position.z);
      o.position.x = q.x;
      o.position.z = q.z;
    };
    for (const o of this.scene.children) if (o !== this.unitLayer) shift(o);
    for (const o of this.unitLayer.children) shift(o);
    this.vfx.rechart(map);
    this.wights.rechart(map);
    this.fct.rechart(map);
    if (this.planet) this.vfx.chartEpoch = this.planet.epoch;
  }

  // A wight where this frame draws its unit, or nothing while unseen.
  private placeWight(
    id: number,
    t: TrackedUnit,
    moving: boolean,
    speed: number,
    dtMs: number,
    now: number,
  ): void {
    const u = this.world.units.get(id);
    if (!u || !t.mesh.visible) {
      this.wights.hide(id);
      return;
    }
    // Standing, it turns to where the sim has it look.
    if (!moving && u.facing && now >= t.swingUntil) t.yaw = Math.atan2(u.facing.x, u.facing.z);
    const { x, y, z } = t.mesh.position;
    const color = waveColor(u.team === this.viewerTeam, u.hp, u.stats.armor, 0);
    const light = unitPaint(this.world.units, u.ownerId)?.main;
    const at = { x, y, z, yaw: t.yaw, moving, speed, dtMs, light };
    this.wights.place(id, u, at, this.look(u.team), color, this.world.time, now);
  }

  // Places the attack reticle and hover ring on their units' interpolated
  // positions; both hide as soon as the unit dies, despawns, or slips out
  // of the viewer's sight.
  private placeIndicators(now: number, alpha: number): void {
    const place = (mesh: THREE.Object3D, id: number | null): boolean => {
      if (id === null) return false;
      const u = this.world.units.get(id);
      const t = this.tracked.get(id);
      if (!u || !t || u.dead || !t.mesh.visible) return false;
      const { x, z } = this.drawnXZ(id, t, alpha);
      mesh.position.x = x;
      mesh.position.z = z;
      mesh.position.y = this.groundHeight(x, z) + 0.12;
      const s = u.radius + 0.3;
      mesh.scale.set(s, s, 1);
      return true;
    };
    // The order itself survives fog: only death or despawn clears the
    // target, losing sight of it merely hides the reticle.
    const target =
      this.attackTargetId !== null ? this.world.units.get(this.attackTargetId) : undefined;
    if (!target || target.dead) this.attackTargetId = null;
    this.targetReticle.visible = place(this.targetReticle, this.attackTargetId);
    this.targetSpinner.rotation.z = now * 0.0022;
    this.hoverRing.visible =
      this.hoverTargetId !== this.attackTargetId && place(this.hoverRing, this.hoverTargetId);
  }

  // Same rays as a click, without a second DOM measurement or any
  // dependency on page rotation. The mini-map clips at its canvas edges.
  minimapView(selfId?: number) {
    if (this.planet || this.camera.position.y <= 0) return null;
    const corners: Vec2[] = [];
    for (const [x, y] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
      const hit = this.groundHit();
      if (!hit) return null;
      corners.push(hit);
    }
    return { corners, yaw: selfId === undefined ? undefined : this.tracked.get(selfId)?.yaw };
  }

  // Unprojects a screen point, in the stage's pixels (a pointer mapped by
  // game/match_stage.ts), onto the ground plane. On the planet, onto the
  // sphere: the point carries y (null through the drop, whose taps pick
  // a landing instead).
  groundPointAt(screenX: number, screenY: number): Vec2 | null {
    if (this.planet) {
      this.setRayFrom(screenX, screenY);
      return this.planet.groundPointAt(this.raycaster.ray);
    }
    return this.localGroundPointAt(screenX, screenY);
  }

  // The same in the renderer's own space (the plane's, the planet's chart).
  private localGroundPointAt(screenX: number, screenY: number): Vec2 | null {
    if (this.planet) {
      const p = this.groundPointAt(screenX, screenY);
      return p ? this.planet.toLocal(p) : null;
    }
    this.setRayFrom(screenX, screenY);
    return this.groundHit();
  }

  private groundHit(): Vec2 | null {
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      for (let iteration = 0; iteration < 5; iteration++) {
        const height = this.groundHeight(hit.x, this.sceneZ(hit.z));
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
        if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
      }
      return { x: hit.x, z: this.sceneZ(hit.z) };
    }
    return null;
  }

  private setRayFrom(screenX: number, screenY: number): void {
    const rect = this.canvasRect();
    const ndc = new THREE.Vector2(
      ((screenX - rect.left) / rect.width) * 2 - 1,
      -((screenY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  // Full teardown for the same-page return to menu: window listeners off,
  // animation mixers stopped, DOM out, GL context released. Scene objects
  // are not disposed one by one: losing the context (closeRenderer, last)
  // reclaims the GPU side, the kept programs with it, and the JS side goes
  // with this instance. The shared champion template cache (assets.ts)
  // deliberately survives for the next match.
  dispose(): void {
    this.disposed = true;
    this.shown();
    this.wights.dispose();
    for (const off of this.cleanups) off();
    this.cleanups.length = 0;
    for (const cv of this.championVisuals.values()) cv.dispose();
    for (const pv of this.creatureVisuals.values()) pv.dispose();
    this.creatureVisuals.clear();
    this.championVisuals.clear();
    for (const marker of this.markers) {
      marker.material.dispose();
      if (marker.grow) marker.mesh.geometry.dispose();
    }
    this.moveGeometry.dispose();
    this.markerGeometry.dispose();
    this.contacts.dispose();
    this.fct.dispose();
    this.fogTexture.dispose();
    this.fogDim?.colFogGround.value.dispose();
    this.fogMesh.geometry.dispose();
    (this.fogMesh.material as THREE.Material).dispose();
    this.vignette.remove();
    this.lowHpFrame.remove();
    this.frost.remove();
    this.gl.domElement.remove();
    this.towerShots.dispose();
    this.towerReach.dispose();
    this.planet?.dispose();
    for (const list of this.visualPool.values()) for (const cv of list) cv.dispose();
    this.visualPool.clear();
    this.voidmaulRifts.dispose();
    this.voidmaulImpacts.dispose();
    this.terrain.dispose();
    closeRenderer(this.gl);
  }
}
