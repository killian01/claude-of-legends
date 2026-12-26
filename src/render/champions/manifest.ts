// The champion visual manifest: which rigged GLB each champion uses and how
// to drive it. Pure data and small lookups, zero three.js imports, so the
// clip-contract test can pin this table against the shipped GLB files from
// plain node. The models and source animation packs are recorded in
// CREDITS.md; the loader lives in assets.ts, the runtime in visual.ts.

import { UNRELEASED_CHAMPIONS } from '../../sim/content/champions';
import { SABRAN_VISUAL } from './sabran';

// Clip names as they appear inside the GLB. `windup` holds (loops) while a
// cast is charging; the others are one-shots except idle/run.
export interface ChampionClipNames {
  idle: string;
  run: string;
  attack: string;
  cast: string;
  windup: string;
  death: string;
  // Some rigs (velociraptor) ship no hit-react clip.
  hit?: string;
}

// Per-ability cast overrides (forged champions: the creator's own pick
// per spell slot). An absent key plays the shared cast clip.
export type SpellClipNames = Partial<Record<'Q' | 'W' | 'E' | 'R', string>>;

// A signature prop follows its bone's position and rotation from idle.
// Author the idle pose relative to the champion's facing. The unit-scale
// anchor keeps the different rig scales out of the weapon transform.
// Bone names are tried raw and GLTFLoader-sanitized ("handslot.r" arrives as
// "handslotr").
export interface ChampionPropDef {
  // The prop's GLB (a Meshy weapon export, or an Armory weapon built by
  // scripts/build_armory.py). Normalized at load so its bounding-box
  // center sits on the anchor and its longest axis spans `size` world units.
  url: string;
  // The body's own file carries the prop as this node: it is taken from there
  // and `url`, the file it was built as, is never fetched.
  node?: string;
  size?: number;
  bone: string;
  // 'origin' anchors the GLB's authored origin on the bone instead of the
  // bounding-box center. The file is then authored in Blender against the
  // idle rest pose: origin on the bone point, rest orientation in root space
  // (facing +Z), so alignment lives in the asset, not in offset tuning here.
  // Hand bones sit at the WRIST joint; author the grip at the measured palm
  // offset (the centroid of the hand-weighted vertices), not at the origin.
  anchor?: 'origin';
  // The prop keeps its authored orientation and follows its bone in
  // position only, skipping the hand rotation delta. For a two-handed GLB
  // weapon the delta would tilt it with the raising arm (a rifle pointing
  // skyward mid-aim); a fixed pose keeps the barrel level.
  fixedPose?: boolean;
  // Distance along local +Y from the file origin to the barrel exit.
  muzzleY?: number;
  // Offset of the bore from the center of the normalized prop.
  muzzleX?: number;
  // Additional constraints on the grip as the arm rises and falls.
  grip?: 'shield' | 'relative';
  // Out-of-combat mount: while the champion idles or runs the prop rides
  // this bone instead (weapon slung on the back); combat (windup, attack,
  // cast) returns it to `bone`. rot and pos mirror the main fields.
  stowed?: {
    // Midpoint offset on the way around the shoulder, in visual-root units.
    arc?: readonly [number, number, number];
    bone: string;
    rot?: readonly [number, number, number];
    pos?: readonly [number, number, number];
  };
  // Euler XYZ rotation of the prop inside its anchor, radians.
  rot?: readonly [number, number, number];
  // Position offset inside the anchor, world units, for fine placement.
  pos?: readonly [number, number, number];
}

// A GLB prop's materials are named for the role they play
// (scripts/build_armory.py authors them so): 'accent' takes the skin's
// accent color, as the procedural props' bands did, and a name starting
// with 'light' is drawn unlit in its authored color or picture (lit glass).
// Any other material keeps its authored color.
export type PropMaterialRole = 'accent' | 'light' | null;

export function propMaterialRole(materialName: string): PropMaterialRole {
  if (materialName === 'accent') return 'accent';
  if (materialName.startsWith('light')) return 'light';
  return null;
}

// How the cinematic portrait poses this champion: which clip, how far into
// it (0..1 of the clip), and the turn toward the camera. portrait.ts owns
// the lights and framing; this is only the champion-specific drama.
export interface ChampionPortraitPose {
  clip?: keyof ChampionClipNames;
  time?: number;
  yaw?: number;
  // Camera distance multiplier; below 1 frames wider.
  zoom?: number;
}

export interface ChampionVisualDef {
  url: string;
  // World-space height the model is normalized to (feet land on y = 0).
  height: number;
  // Extra lift after grounding, for champions that hover.
  yOffset?: number;
  // Forward correction, radians, for models not authored facing +Z.
  yawOffset?: number;
  // Health bar height above the feet for this silhouette.
  barY: number;
  // The authored strike supplies its own travel. A fixed point is local
  // to the body, a weapon follows its posed exit and target keeps the victim flash.
  strike?: 'weapon' | 'target' | readonly [number, number, number];
  cut?: { color: number; style?: 'heavy' | 'fist' };
  impactAim?: Partial<Record<'Q' | 'W' | 'E' | 'R', 'wall' | 'projectile'>>;
  faceStep?: boolean;
  duelMotion?: boolean;
  // Where projectiles visually leave the weapon: world units ahead of the
  // unit center along the fire direction, and height above the feet. The
  // renderer converges the bolt onto the sim-true path right after spawn.
  muzzle?: { forward: number; y: number; side?: number };
  // The autos crack like a rifle instead of whipping air: a gun in the
  // model, not any champion whose projectiles leave a muzzle.
  firearm?: boolean;
  clips: ChampionClipNames;
  // Per-ability cast overrides (forged champions only so far): the key's
  // own clip instead of the shared cast.
  spellClips?: SpellClipNames;
  // Native clips keep their authored timing. Attack release is the source
  // beat to align to the simulation's windup, including attack-speed buffs.
  authoredTiming?: {
    attackRelease: number;
    knockRelease?: number;
    // Finish blending before a short held pose at the start of a cast.
    castFade?: Partial<Record<keyof SpellClipNames, number>>;
    // A submerging body must surface before motion can cut its return.
    resumeStride?: Partial<Record<keyof SpellClipNames, number>>;
    // A move order can cut the recovery once this spell reaches its own beat.
    spellRelease?: Partial<Record<keyof SpellClipNames, number>>;
  };
  // Visible aim source, and poses that must be at release on first draw.
  castAim?: Partial<Record<keyof SpellClipNames, 'pending' | 'shot' | 'zone'>>;
  launches?: Partial<
    Record<
      'A' | keyof SpellClipNames,
      {
        estimate?: { forward: number; y: number; side: number };
        effect?: boolean;
      }
    >
  >;
  // The keyed weight shift supplies the accent.
  skipCastPulse?: boolean;
  armedRun?: string;
  // Prefix of the gait tracks on a rig with independent leg roots.
  stridePrefix?: string | readonly string[];
  // Upper-body calls cycle without resetting the hips or planted foot.
  knockClips?: readonly string[];
  movingShot?: { key: 'A' | 'R'; plant?: readonly [number, number] };
  // Travel ends on this key's release. A planted charge also scales its steps.
  flight?: {
    key: 'Q' | 'E' | 'R';
    steps?: boolean;
    instant?: boolean;
    recast?: { clip: string; landing: number };
  };
  // A weapon included in the character GLB, in its own local coordinates.
  embeddedMuzzle?: { node: string; position: readonly [number, number, number] };
  // A spell thrown from the free hand instead of the primary weapon.
  otherHand?: {
    tag: string;
    node: string;
    position: readonly [number, number, number];
    forward: number;
    y: number;
    side: number;
  };
  // Node names removed from the clone (baked accessories we replace or drop).
  hide?: readonly string[];
  // Thin cloth with a visible lining shares its texture on both faces.
  doubleSidedMeshes?: readonly string[];
  // Use the material and its map alone on these meshes.
  ignoreVertexColors?: readonly string[];
  // Mesh names tinted with the skin body color (team color on default skins):
  // capes and cloth, so allegiance reads on the body and not only the ring.
  teamMeshes?: readonly string[];
  // Mesh names that glow with the skin accent color (Dain's ember fists).
  accentGlowMeshes?: readonly string[];
  // Spare the body from direct spell light. Matte meshes also skip its rim.
  sparedBySpellLight?: boolean;
  // Suppress additive highlights across the folds of matte fabrics.
  matteMeshes?: readonly string[];
  // Keep the original lamp hue on the base skin.
  baseGlow?: Readonly<Record<string, number>>;
  // World units per second at which the run clip's feet look planted; the
  // renderer scales the clip's time to the champion's actual speed from it.
  runSpeed?: number;
  // Clips whose ground travel is baked into the hip bone (Meshy motions ship
  // with root motion): the loader pins their hip position track to its first
  // key so they play on the spot; the sim stays the only source of movement.
  inPlaceClips?: readonly string[];
  // Cinematic portrait pose; portrait.ts falls back to idle when absent.
  portrait?: ChampionPortraitPose;
  // Material names recolored outright (flat-colored creature rigs only).
  recolor?: Readonly<Record<string, number>>;
  // Uniform multiply tint over every material (subtle palette shifts).
  tint?: number;
  // Whole-body opacity below 1 renders the champion translucent (Elowen).
  opacity?: number;
  // Meshes left whole when the rest is translucent. A translucent face shows
  // the layers behind it in patches (the mouth, the jaw, the hair's roots).
  solidMeshes?: readonly string[];
  // Thin meshes seen from inside as well as outside (a halo): the material
  // draws front faces alone, so half of such a ring would be missing.
  twoSidedMeshes?: readonly string[];
  // Drawn translucent-capable from the load (opacity stays 1), so hiding
  // fades the body by a uniform alone, never relinking its shader
  // (render/status_veils.ts): a champion that hides often (Nisk's lurk).
  fades?: boolean;
  props?: readonly ChampionPropDef[];
  // The same body at half its triangles or fewer, on the same skeleton
  // (scripts/build_body_rungs.py): drawn on the dial's shadowless rungs
  // (body_rung.ts). A body of several parts is one mesh here.
  lite?: string;
}

// KayKit humanoid rigs share one clip vocabulary; spelling it once keeps the
// ten defs readable. Attack is per champion (sword swing vs bow vs bolt).
const KAYKIT_CLIPS = {
  idle: 'Idle',
  run: 'Running_A',
  cast: 'Spellcast_Shoot',
  windup: 'Spellcasting',
  death: 'Death_A',
  hit: 'Hit_A',
} as const;

// The Armory: held weapons built in Blender by scripts/build_armory.py, in
// world units. Use each file's longest span for `size` to preserve its scale
// (tests/armory.test.ts).
export const ARMORY_FILES = [
  'ostrand_blade',
  'fenn_dagger',
  'nisk_blowgun',
  'ysmer_lantern',
] as const;

function armory(
  file: (typeof ARMORY_FILES)[number],
  size: number,
): Pick<ChampionPropDef, 'url' | 'size' | 'anchor'> {
  return { url: `/models/champions/${file}.glb`, size, anchor: 'origin' };
}

// Ysmer's lantern with its chain, from its hook to its drop.
const LAMP_SPAN = 1.224;

const FENN_DAGGER = armory('fenn_dagger', 0.8846);

// The measurements for these grips and contact effects were
// made at the old import heights. Keep the floor and strike range fixed.
const RAMPART_HEIGHT = 4.7;
const WILDCLAW_HEIGHT = 2.45;
const PLEDGE_SCALE = 4 / 2.6;
const STONEHORN_HEIGHT = 4.25;
export const RAMPART_SCALE = RAMPART_HEIGHT / 3.6;
const STONEHORN_SCALE = STONEHORN_HEIGHT / 3.3;

export function bodyEffectScale(id: string | null | undefined): number {
  if (id === 'ostrand') return PLEDGE_SCALE;
  if (id === 'rhoka') return WILDCLAW_HEIGHT / 1.6;
  return id === 'korrath' ? RAMPART_SCALE : id === 'torv' ? STONEHORN_SCALE : 1;
}

const ALL_VISUALS: Readonly<Record<string, ChampionVisualDef>> = {
  sabran: SABRAN_VISUAL,
  // Korrath, the Bulwark: a living rampart golem forged from fortress iron
  // and masonry. Meshy-generated model; the tower shield and siege maul are
  // separate Meshy GLB props riding the hands (CREDITS.md).
  korrath: {
    cut: { color: 0xffdba8, style: 'heavy' },
    impactAim: { W: 'wall', E: 'projectile' },
    flight: { key: 'R' },
    skipCastPulse: true,
    url: '/models/champions/korrath.glb',
    lite: '/models/champions/korrath_lite.glb',
    // The tallest silhouette on the roster: a rampart should dwarf even Torv.
    height: RAMPART_HEIGHT,
    // Clear the standing armor and stride. The maul may cross on a strike.
    barY: 7.28,
    strike: [0, 2.47, 2.55],
    clips: {
      idle: 'Idle',
      run: 'Stride',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Brace',
      hit: 'Hit',
      death: 'Death',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      // Earthbreak holds the pose through the flight after its 0.40 windup.
      spellRelease: { Q: 0.3, W: 2 / 24, E: 2 / 24, R: 0.9 },
    },
    runSpeed: 3.65,
    portrait: { clip: 'idle', time: 0.2, yaw: -0.25, zoom: 0.69 },
    // Sculpted closed fists. Choke up along the shaft so the head
    // meets the target edge at the strike, even at rampart scale.
    props: [
      {
        url: '/models/champions/korrath_maul.glb',
        size: 2.91 * RAMPART_SCALE,
        bone: 'RightHand',
        grip: 'relative',
        pos: [-0.364, 0.02, -0.82],
        anchor: 'origin',
      },
      // Carried on the left flank, lion face outward, bottom at the ground,
      // the fist pressed on the flat of the back between the carry rails.
      // Position-only follow keeps it planted vertical through arm swings.
      {
        url: '/models/champions/korrath_shield.glb',
        size: 2.35 * RAMPART_SCALE,
        bone: 'LeftHand',
        anchor: 'origin',
        grip: 'shield',
        rot: [0, -Math.PI / 10, 0],
        pos: [0.09, 0, 0],
        fixedPose: true,
      },
    ],
  },
  // Dain, Emberfist: a bare-chested brawler, ember cracks in his skin.
  // The closed guard, planted stride and spell beats are baked on DainRig
  // by scripts/build_dain_body.py (docs/dain-model.md).
  dain: {
    faceStep: true,
    cut: { color: 0xff8438, style: 'fist' },
    movingShot: { key: 'R', plant: [27 / 24, 31 / 24] },
    url: '/models/champions/dain.glb',
    lite: '/models/champions/dain_lite.glb',
    height: 4.1,
    barY: 5.58,
    strike: 'weapon',
    // Leading knuckle in the closed left hand's coordinates.
    embeddedMuzzle: { node: 'L_Hand', position: [0.01983, 0.03388, 0.03824] },
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast_E',
      // No charged spell in this kit.
      windup: 'Idle',
      hit: 'Hit',
      death: 'Death',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 7 / 24,
      // Keep Q extended through the stop. W can land early on the shield edge.
      spellRelease: { Q: 13 / 24, W: 10 / 24, E: 2 / 24, R: 1.3 },
    },
    runSpeed: 3.75,
    portrait: { clip: 'attack', time: 7 / 19, yaw: 0.5 },
  },
  // Sylra, Thornweaver: a forest witch leaning on her thorn staff. Her own
  // model (docs/sylra-model.md): a Tripo generation regrouped, rigged and
  // animated in Blender, exported by scripts/export_sylra.py. The staff is
  // baked into every clip as a free node of the file, so no prop rides a
  // bone here and the death can drop it beside her.
  sylra: {
    url: '/models/champions/sylra.glb',
    lite: '/models/champions/sylra_lite.glb',
    // The bounds include the staff, a head above her hat (the file stands
    // 1.095 for a 0.974 body): this height puts her hat near 3.9, well
    // over the roster's chunky casters, because her slender true-scale
    // proportions read far smaller than a stylized figure of the same
    // height (tuned by eye in the playtest). sylra_fx.ts derives the
    // effects' scale from it.
    height: 4.35,
    barY: 5.83,
    // Thorn bolts leave the staff's tip, raised forward on the Q release
    // (measured by the export script, scaled with the height).
    muzzle: { forward: 1.69, y: 3.76, side: -0.96 },
    launches: { A: {}, Q: { estimate: { forward: 2.51, y: 3.03, side: -0.84 } } },
    castAim: { Q: 'shot', W: 'zone', R: 'zone' },
    skipCastPulse: true,
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast_Q',
      // Her kit has no windup; the idle stands in.
      windup: 'Idle',
      death: 'Death',
      hit: 'Hit',
    },
    // Every spell has its own cast: the staff plants for the bramble
    // field, the free hand raises the shell, the overgrowth is a long
    // two-handed call.
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 1.25 },
    },
    embeddedMuzzle: { node: 'Sylra_Staff', position: [0, 0.96, 0] },
    // The loaded part of the step moves the toe back 4.57 units per second.
    runSpeed: 4.57,
    portrait: { clip: 'cast', time: 0.3, yaw: 0.6, zoom: 0.78 },
  },
  // Fenn, the Quickblade: a slight hooded silhouette, a dagger in each hand.
  fenn: {
    url: '/models/champions/fenn.glb',
    height: 2.15,
    barY: 2.85,
    clips: { ...KAYKIT_CLIPS, attack: 'Dualwield_Melee_Attack_Chop' },
    teamMeshes: ['Mantle'],
    runSpeed: 3.9,
    portrait: { clip: 'attack', time: 0.45, yaw: 0.6 },
    props: [
      { ...FENN_DAGGER, bone: 'handslot.r', rot: [1.32, 0, 0.26] },
      { ...FENN_DAGGER, bone: 'handslot.l', rot: [1.32, 0, -0.26] },
    ],
  },
  // Elowen, Mistward: a translucent mist spirit that never touches the
  // ground. Her own model (docs/elowen-model.md): a Tripo generation
  // segmented into seven meshes so the skirt, sleeves and hair float on
  // their own bone chains, every clip generated in Blender, exported by
  // scripts/export_elowen.py. The hover is baked into the clips (her root
  // carries the pointed toes clear of the floor), so no yOffset here.
  elowen: {
    faceStep: true,
    url: '/models/champions/elowen.glb',
    lite: '/models/champions/elowen_lite.glb',
    // The pointed toes just clear the floor at the bottom of the idle.
    // Glide retains its original lift of at least 0.42 world units.
    height: 4.2,
    barY: 6.32,
    // The mist leaves her open right hand: the auto and the lance spawn on
    // the hand bone itself, wherever the gesture holds it (the palm is a
    // few centimetres down the bone). The plain muzzle is the estimate
    // when the rig is not up yet (the release hand, measured by the
    // export script and scaled with the height).
    embeddedMuzzle: { node: 'R_Hand', position: [0, 0.06, 0] },
    muzzle: { forward: 1.16, y: 3.07, side: -1.28 },
    launches: { A: {}, Q: { estimate: { forward: 1.42, y: 3.08, side: -1.15 } } },
    castAim: { Q: 'shot', W: 'zone', R: 'zone' },
    skipCastPulse: true,
    clips: {
      idle: 'Levitate',
      run: 'Glide',
      attack: 'Attack',
      cast: 'Cast_Q',
      // Her kit has no windup; the idle stands in.
      windup: 'Levitate',
      death: 'Death',
      hit: 'Hit',
    },
    // Every spell has its own gesture: the lance leaves the right palm,
    // the veil is laid with both hands, the step folds her into herself,
    // the whiteout opens her and her cloth to the sky.
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.55,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 2 / 24 },
    },
    opacity: 0.8,
    solidMeshes: ['Elowen_Body'],
    // Drawn whole her pale costume burns out in the sun: its folds and trim
    // read a little under full white.
    tint: 0xd3deec,
    twoSidedMeshes: ['Elowen_Halo'],
    portrait: { clip: 'cast', time: 0.6, yaw: 0.45, zoom: 0.63 },
  },
  // Vesk, the Longshot: a goblin artillerist lugging a rifle taller than he is.
  // The rifle and body are separate Meshy exports (CREDITS.md).
  vesk: {
    url: '/models/champions/vesk.glb',
    lite: '/models/champions/vesk_lite.glb',
    height: 2.2,
    // Above the stowed rifle's tip, so the bar never crosses the silhouette.
    barY: 4.77,
    // Bolts leave at the rifle's front, shoulder high.
    muzzle: { forward: 3.43, y: 1.35, side: -0.15 },
    launches: {
      Q: { estimate: { forward: 3.52, y: 1.29, side: -0.09 } },
      R: { estimate: { forward: 3.33, y: 1.18, side: -0.45 } },
    },
    firearm: true,
    skipCastPulse: true,
    flight: { key: 'E', instant: true },
    castAim: { Q: 'pending', R: 'pending' },
    movingShot: { key: 'A' },
    clips: {
      idle: 'Idle',
      run: 'Carry',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Aim',
      death: 'Death',
      hit: 'Hit',
    },
    armedRun: 'Stride',
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 0.3, W: 2 / 24, E: 3 / 16, R: 0.6 },
    },
    runSpeed: 3.55,
    portrait: { clip: 'windup', time: 0.3, yaw: 0.3, zoom: 0.72 },
    // The Meshy rifle export rides the right hand, long as the goblin is
    // tall: the silhouette IS the joke. Authored muzzle-up along Y, laid
    // forward by the rotation.
    props: [
      {
        url: '/models/champions/vesk_rifle.glb',
        size: 3.9,
        bone: 'RightHand',
        // +Y runs down the bore, +X toward the scope. The trigger sits
        // 0.91 behind center. Place it in the palm just ahead of the wrist.
        rot: [Math.PI / 2, Math.PI / 2, 0],
        pos: [0, 0, 1.03],
        fixedPose: true,
        muzzleY: 1.95,
        muzzleX: 0.126,
        // Sling diagonally so even the lowest stride clears the stock.
        stowed: {
          arc: [-1.08, 0.12, -0.6],
          bone: 'Spine02',
          rot: [0, 0, 1.04],
          pos: [0.39, 0.095, -0.42],
        },
      },
    ],
  },
  // Nightbow, both halves of the string and the nocked arrows share the
  // body's clips. The simulation takes over the arrows at release.
  ashvyn: {
    faceStep: true,
    url: '/models/champions/ashvyn.glb',
    height: 4,
    barY: 5.66,
    duelMotion: true,
    clips: {
      idle: 'Idle',
      run: 'Run',
      attack: 'Nightbow',
      cast: 'Cast_E',
      windup: 'Idle',
      hit: 'Hit',
      death: 'Death',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.3,
      spellRelease: { Q: 0.25, W: 0.3, E: 0.08, R: 0.43 },
    },
    // The exported feet move at 3.7 at the original 2.25 height.
    runSpeed: 6.58,
    muzzle: { forward: 1.63, y: 3.28, side: -0.45 },
    castAim: { Q: 'pending', E: 'shot', R: 'zone' },
    launches: {
      A: {},
      Q: { effect: true },
      E: { estimate: { forward: 1.71, y: 2.87, side: -0.48 } },
    },
    embeddedMuzzle: { node: 'BowGrip', position: [0, 0.1, 0.076] },
    teamMeshes: ['Mantle'],
    accentGlowMeshes: ['StringUpper', 'StringLower', 'Eclipse', 'VolleyLeft', 'VolleyRight'],
    portrait: { clip: 'attack', time: 0.54, yaw: 0.55, zoom: 0.73 },
  },
  // Maera, Tidecaller: a small winged water spirit riding its own swell.
  maera: {
    url: '/models/champions/maera.glb',
    teamMeshes: ['Mantle'],
    height: 1.85,
    // The bolt forms on the front of the water spirit's chest.
    embeddedMuzzle: { node: 'Pearl', position: [0, 0, 0] },
    muzzle: { forward: 0.4338, y: 1.214 },
    launches: { A: {} },
    castAim: { Q: 'shot', W: 'zone', E: 'shot', R: 'pending' },
    skipCastPulse: true,
    yOffset: 0.3,
    barY: 4.41,
    runSpeed: 3.65,
    clips: {
      idle: 'Idle',
      run: 'Fly',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Idle',
      death: 'Death',
      hit: 'Hit',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 0.5 },
    },
    portrait: { clip: 'idle', time: 0.4, yaw: 0.45, zoom: 0.8 },
  },
  // Torv, Stonehorn: a horned colossus of weathered stone.
  torv: {
    cut: { color: 0xffc477, style: 'heavy' },
    impactAim: { R: 'projectile' },
    flight: { key: 'Q', steps: true },
    skipCastPulse: true,
    url: '/models/champions/torv.glb',
    teamMeshes: ['Mantle'],
    // Broader than Sylra, between her and Elowen in height.
    height: STONEHORN_HEIGHT,
    // The far wing rises above the halo through the walk at match pitch.
    barY: 7.5,
    strike: [0, 1.77, 2.52],
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Punch',
      cast: 'Cast_Q',
      windup: 'Brace',
      death: 'Death',
      hit: 'HitReact',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 0.25 + 6 / 13, W: 0.25, E: 0.3, R: 2 / 24 },
    },
    runSpeed: 3.7,
    portrait: { clip: 'attack', time: 0.28, yaw: 0.5, zoom: 0.49 },
  },
  // Rhoka, Wildclaw: a raptor, all claws and forward weight.
  rhoka: {
    cut: { color: 0xff6253 },
    url: '/models/champions/rhoka.glb',
    teamMeshes: ['Mantle'],
    height: WILDCLAW_HEIGHT,
    stridePrefix: 'Back',
    barY: 5.43,
    skipCastPulse: true,
    flight: { key: 'Q', instant: true },
    embeddedMuzzle: { node: 'Talon', position: [0, 0, 0] },
    strike: 'weapon',
    duelMotion: true,
    clips: {
      idle: 'Idle',
      run: 'Run',
      attack: 'Attack',
      cast: 'Cast_W',
      windup: 'Idle',
      death: 'Death',
      hit: 'Hit',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 8 / 24, W: 0.3, E: 2 / 24, R: 2 / 24 },
    },
    runSpeed: 3.8,
    portrait: { clip: 'idle', time: 0.3, yaw: -0.52, zoom: 0.46 },
  },
  // Nisk, the Hushdart: a goblin of the brush with a dart tube longer than
  // its arm, the roster's smallest champion.
  nisk: {
    url: '/models/champions/nisk.glb',
    teamMeshes: ['Mantle'],
    height: 1.55,
    barY: 3.2,
    stridePrefix: 'Leg',
    skipCastPulse: true,
    castAim: { Q: 'shot' },
    launches: { A: {}, Q: { estimate: { forward: 2.02, y: 0.73, side: -0.15 } } },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 2 / 24 },
    },
    // Darts leave the tube's end, held at the mouth.
    muzzle: { forward: 1.905, y: 0.85, side: 0.081 },
    clips: {
      idle: 'Idle',
      run: 'Run',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Idle',
      death: 'Death',
      hit: 'Hit',
    },
    // It hides often (Lie Low): its body fades without a shader relink.
    fades: true,
    runSpeed: 3.7,
    // Facing the camera: the goblin's eyes are the face of the card.
    portrait: { clip: 'idle', time: 0.3, yaw: -0.4, zoom: 0.75 },
    props: [
      {
        ...armory('nisk_blowgun', 1.35),
        bone: 'Arm.R_end',
        rot: [Math.PI / 2, 0, 0],
        pos: [-0.025, -0.147, 0],
        grip: 'relative',
        muzzleY: 1.13,
      },
    ],
  },
  // Ostrand, the Pledgeblade: a knight in steel plate, a long blade in his
  // sword hand. The cape takes the skin's body color.
  ostrand: {
    cut: { color: 0xffdf83 },
    url: '/models/champions/ostrand.glb',
    height: 4,
    barY: 5.37,
    skipCastPulse: true,
    castAim: { Q: 'shot', E: 'shot' },
    launches: { Q: {}, E: {} },
    flight: { key: 'E', instant: true, recast: { clip: 'Pursuit', landing: 8 / 24 } },
    strike: 'weapon',
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Idle',
      death: 'Death',
      hit: 'Hit',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 0.35,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 2 / 24 },
    },
    teamMeshes: ['Mantle'],
    runSpeed: 3.7,
    portrait: { clip: 'idle', time: 0, yaw: 0.42, zoom: 0.78 },
    muzzle: { forward: 3.37, y: 1.96, side: 0.015 },
    otherHand: {
      tag: 'ostrand_E',
      node: 'handslotl',
      position: [0, 0, 0],
      forward: 1.45,
      y: 2.34,
      side: 0.09,
    },
    props: [
      {
        ...armory('ostrand_blade', 1.53 * PLEDGE_SCALE),
        bone: 'handslot.r',
        grip: 'relative',
        rot: [1.91282107, 0.07117005, 0.19714346],
        muzzleY: 1.28 * PLEDGE_SCALE,
      },
    ],
  },
  // Ysmer, the Turnlamp: a hooded lamplighter in a tattered violet coat.
  // The Turnlamp's right palm carries both the staff and the three exits.
  ysmer: {
    skipCastPulse: true,
    castAim: { Q: 'shot', E: 'shot' },
    launches: {
      A: {},
      Q: { estimate: { forward: 1.66, y: 2.396, side: -0.499 } },
      E: { estimate: { forward: 1.514, y: 2.79, side: -0.799 } },
    },
    url: '/models/champions/ysmer.glb',
    lite: '/models/champions/ysmer_lite.glb',
    // The file stands 1.0 source metre to the hood; at the made bodies'
    // scale (Sylra, Elowen) she stands near 3.9, under Elowen's halo.
    height: 3.9,
    barY: 5.91,
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast_Q',
      windup: 'Idle',
      hit: 'Hit',
      death: 'Death',
    },
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: {
      attackRelease: 8 / 24,
      spellRelease: { Q: 2 / 24, W: 2 / 24, E: 2 / 24, R: 2 / 24 },
    },
    embeddedMuzzle: { node: 'R_Hand', position: [0, 0.06, 0] },
    muzzle: { forward: 1.828, y: 2.534, side: -0.476 },
    runSpeed: 3.65,
    portrait: { clip: 'idle', time: 0.4, yaw: 0.45 },
    props: [
      {
        ...armory('ysmer_lantern', 3.971),
        node: 'Staff',
        bone: 'R_Hand',
        grip: 'relative',
        pos: [0, 0.00816648, 0.23385745],
        rot: [-3.0626377, -1.13860786, -3.01631638],
      },
      // The lantern on its chain, hung from the crook by a bone of its own.
      {
        ...armory('ysmer_lantern', LAMP_SPAN),
        node: 'Lantern',
        bone: 'Lamp',
        grip: 'relative',
        rot: [0, -2, 0],
      },
    ],
  },
  // Vorrund, the Gatewrest, while he is hidden: a borrowed body, never one a
  // player sees (docs/design/vorrund.md, Slices).
  vorrund: {
    url: '/models/champions/torv.glb',
    teamMeshes: ['Mantle'],
    height: STONEHORN_HEIGHT,
    barY: 7.5,
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Punch',
      cast: 'Cast_Q',
      windup: 'Brace',
      death: 'Death',
      hit: 'HitReact',
    },
    runSpeed: 3.7,
    portrait: { clip: 'attack', time: 0.28, yaw: 0.5, zoom: 0.49 },
  },
};

// The roster's visuals, every host's preload and readiness list: a champion
// behind the release switch (ChampionDef.released) is left out, so no player
// downloads a model nobody can pick yet. It joins the moment it is released.
export const CHAMPION_VISUALS: Readonly<Record<string, ChampionVisualDef>> = Object.fromEntries(
  Object.entries(ALL_VISUALS).filter(([id]) => UNRELEASED_CHAMPIONS[id] === undefined),
);

// Every def, released or not: the clip contract test pins them all.
export const ALL_CHAMPION_VISUALS: Readonly<Record<string, ChampionVisualDef>> = ALL_VISUALS;

export function championVisualDef(championId: string | null): ChampionVisualDef | null {
  return (championId && CHAMPION_VISUALS[championId]) || null;
}
