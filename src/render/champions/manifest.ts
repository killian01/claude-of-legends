// The champion visual manifest: which rigged GLB each champion uses and how
// to drive it. Pure data and small lookups, zero three.js imports, so the
// clip-contract test can pin this table against the shipped GLB files from
// plain node. The models and source animation packs are recorded in
// CREDITS.md; the loader lives in assets.ts, the runtime in visual.ts.

import { UNRELEASED_CHAMPIONS } from '../../sim/content/champions';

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
  grip?: 'staff' | 'shield' | 'maul';
  // Out-of-combat mount: while the champion idles or runs the prop rides
  // this bone instead (weapon slung on the back); combat (windup, attack,
  // cast) snaps it back to `bone`. rot and pos mirror the main fields.
  stowed?: {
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
// with 'light' is drawn unlit in its authored color (a lantern's flame).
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
    // A move order can cut the recovery once this spell reaches its own beat.
    spellRelease?: Partial<Record<keyof SpellClipNames, number>>;
  };
  // A lower draw can have a different exit from the ordinary attack.
  pinMuzzle?: { forward: number; y: number; side: number };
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
  // Mesh names tinted with the skin body color (team color on default skins):
  // capes and cloth, so allegiance reads on the body and not only the ring.
  teamMeshes?: readonly string[];
  // Mesh names that glow with the skin accent color (Dain's ember fists).
  accentGlowMeshes?: readonly string[];
  // World units per second at which the run clip's feet look planted; the
  // renderer scales the clip's time to the champion's actual speed from it.
  runSpeed?: number;
  // Drop root-node rotation tracks from every clip at load. Some rigs bake
  // a different root facing into individual clips (the goblin's Idle turns
  // it around); stripping the track keeps facing stable across clips.
  stripRootRotation?: boolean;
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
  // Drawn translucent-capable from the load (opacity stays 1), so hiding
  // fades the body by a uniform alone, never relinking its shader
  // (render/status_veils.ts): a champion that hides often (Nisk's lurk).
  fades?: boolean;
  props?: readonly ChampionPropDef[];
  // The same body at half its triangles or fewer, on the same skeleton
  // (scripts/build_body_rungs.py): drawn on the dial's shadowless rungs
  // (body_rung.ts). A made body of one skinned mesh only.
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

const FENN_DAGGER = armory('fenn_dagger', 0.8846);

// The measurements for these grips and contact effects were
// made at the old import heights. Keep the floor and strike range fixed.
const RAMPART_HEIGHT = 4.7;
const STONEHORN_HEIGHT = 4.25;
export const RAMPART_SCALE = RAMPART_HEIGHT / 3.6;
const STONEHORN_SCALE = STONEHORN_HEIGHT / 3.3;

export function bodyEffectScale(id: string | null | undefined): number {
  return id === 'korrath' ? RAMPART_SCALE : id === 'torv' ? STONEHORN_SCALE : 1;
}

const ALL_VISUALS: Readonly<Record<string, ChampionVisualDef>> = {
  // Korrath, the Bulwark: a living rampart golem forged from fortress iron
  // and masonry. Meshy-generated model; the tower shield and siege maul are
  // separate Meshy GLB props riding the hands (CREDITS.md).
  korrath: {
    url: '/models/champions/korrath.glb',
    lite: '/models/champions/korrath_lite.glb',
    // The tallest silhouette on the roster: a rampart should dwarf even Torv.
    height: RAMPART_HEIGHT,
    // Clear the standing armor and stride. The maul may cross on a strike.
    barY: 6.8,
    clips: {
      idle: 'Short_Breathe_and_Look_Around',
      // A giant's gait: the Walking clip's leg swing is amplified 1.6x in
      // the GLB (hips lowered to keep ground contact), so he covers ground
      // in long slow strides instead of a sped-up stroll.
      run: 'Walking',
      // Autos and ability casts both swing the maul; the windup braces
      // behind the tower shield while a cast charges.
      attack: 'Right_Hand_Sword_Slash',
      cast: 'Charged_Slash',
      windup: 'Shield_Push_Left',
      death: 'Dead',
    },
    // The combat clips shipped from Meshy with baked hip lunges; the GLB's
    // hip tracks were flattened horizontally in Blender (vertical weight
    // kept), so no runtime inPlaceClips pinning here. Dead keeps its full
    // travel: the fall to the ground is the clip.
    // Measured stance-phase ground speed of the amplified stride: at his
    // real move speed the clip plays at ~0.59x, slow and heavy.
    runSpeed: 6.2,
    portrait: { clip: 'idle', time: 0.2, yaw: -0.25, zoom: 0.74 },
    // Both weapon GLBs are authored in Blender against the idle rest pose
    // (the runtime's rest capture), hand-placed on the posed model: file
    // origin on the wrist bone, weapon offset baked inside the file so both
    // mount with no offsets here. The fists are sculpted closed in the mesh
    // (the rig has no finger bones), handles pass through the fist volume.
    props: [
      // The siege maul projects forward from his closed right fist.
      // Its head clears the ground as the hand swings back on each step.
      {
        url: '/models/champions/korrath_maul.glb',
        size: 2.91 * RAMPART_SCALE,
        bone: 'RightHand',
        grip: 'maul',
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
        fixedPose: true,
      },
    ],
  },
  // Dain, Emberfist: a bare-chested brawler, ember cracks in his skin.
  // The closed guard, planted stride and spell beats are baked on DainRig
  // by scripts/build_dain_body.py (docs/dain-model.md).
  dain: {
    url: '/models/champions/dain.glb',
    lite: '/models/champions/dain_lite.glb',
    height: 4.1,
    barY: 5.0,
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
    // The bounds include the staff, a head above her hat (the file stands
    // 1.095 for a 0.974 body): this height puts her hat near 3.9, well
    // over the roster's chunky casters, because her slender true-scale
    // proportions read far smaller than a stylized figure of the same
    // height (tuned by eye in the playtest). sylra_fx.ts derives the
    // effects' scale from it.
    height: 4.35,
    barY: 5.4,
    // Thorn bolts leave the staff's tip, raised forward on the Q release
    // (measured by the export script, scaled with the height).
    muzzle: { forward: 2.0, y: 3.45 },
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast_Q',
      // Her kit has no windup; the idle stands in.
      windup: 'Idle',
      death: 'Death',
    },
    // Every spell has its own cast: the staff plants for the bramble
    // field, the free hand raises the shell, the overgrowth is a long
    // two-handed call.
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: { attackRelease: 0.35 },
    embeddedMuzzle: { node: 'Sylra_Staff', position: [0, 0.96, 0] },
    // The cane walk ships with a lengthened stride at 1.6x its authored
    // pace (export_sylra.py) and plants at 4.0 world units a second at this
    // height (the export's 1.01 source units a second), so at her move
    // speed the feet plant and a cycle takes 0.93 s.
    runSpeed: 4.0,
    portrait: { clip: 'cast', time: 0.3, yaw: 0.6 },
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
  // rides 10 cm above the file's floor), so no yOffset here.
  elowen: {
    url: '/models/champions/elowen.glb',
    // The file stands 1.055 source metres to the halo; at Sylra's scale
    // (3.98 world units a metre) that puts the halo near 4.2 and her feet
    // about 0.4 above the ground while she levitates.
    height: 4.2,
    barY: 5.1,
    // The mist leaves her open right hand: the auto and the lance spawn on
    // the hand bone itself, wherever the gesture holds it (the palm is a
    // few centimetres down the bone). The plain muzzle is the estimate
    // when the rig is not up yet (the release hand, measured by the
    // export script and scaled with the height).
    embeddedMuzzle: { node: 'R_Hand', position: [0, 0.06, 0] },
    muzzle: { forward: 1.2, y: 2.75 },
    clips: {
      idle: 'Levitate',
      run: 'Glide',
      attack: 'Attack',
      cast: 'Cast_Q',
      // Her kit has no windup; the idle stands in.
      windup: 'Levitate',
      death: 'Death',
    },
    // Every spell has its own gesture: the lance leaves the right palm,
    // the veil is laid with both hands, the step folds her into herself,
    // the whiteout opens her and her cloth to the sky.
    spellClips: { Q: 'Cast_Q', W: 'Cast_W', E: 'Cast_E', R: 'Cast_R' },
    authoredTiming: { attackRelease: 0.55 },
    opacity: 0.8,
    portrait: { clip: 'cast', time: 0.6, yaw: 0.45 },
  },
  // Vesk, the Longshot: a goblin artillerist lugging a rifle taller than he is.
  // The rifle and body are separate Meshy exports (CREDITS.md).
  vesk: {
    url: '/models/champions/vesk.glb',
    lite: '/models/champions/vesk_lite.glb',
    height: 2.2,
    // Above the stowed rifle's tip, so the bar never crosses the silhouette.
    barY: 3.6,
    // Bolts leave at the rifle's front, shoulder high.
    muzzle: { forward: 3.35, y: 1.38 },
    firearm: true,
    // The export has no standing shot; Run_and_Shoot (0.67s) is the only
    // clip that actually fires, and the one-shot window compresses it to
    // attack tempo. The loader fits its brace to the standing aim loop.
    clips: {
      idle: 'Long_Breathe_and_Look_Around',
      run: 'Running',
      attack: 'Run_and_Shoot',
      cast: 'Run_and_Shoot',
      windup: 'Archery_Aim_with_Lateral_Scan',
      death: 'Knock_Down_1',
      hit: 'Hit_Reaction_with_Bow',
    },
    inPlaceClips: ['Run_and_Shoot'],
    runSpeed: 3.0,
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
        stowed: { bone: 'Spine02', rot: [0, 0, 0.96], pos: [0, 0.21, -0.41] },
      },
    ],
  },
  // Nightbow, both halves of the string and the nocked arrows share the
  // body's clips. The simulation takes over the arrows at release.
  ashvyn: {
    url: '/models/champions/ashvyn.glb',
    height: 4,
    barY: 4.9,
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
    pinMuzzle: { forward: 1.71, y: 2.87, side: -0.48 },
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
    embeddedMuzzle: { node: 'Torso', position: [0, 0, 0.0074] },
    muzzle: { forward: 0.36, y: 1.1 },
    yOffset: 0.3,
    barY: 2.7,
    clips: {
      idle: 'Flying_Idle',
      run: 'Fast_Flying',
      attack: 'Punch',
      cast: 'Punch',
      windup: 'Punch',
      death: 'Death',
      hit: 'HitReact',
    },
    portrait: { clip: 'idle', time: 0.4, yaw: 0.45, zoom: 0.8 },
  },
  // Torv, Stonehorn: a horned colossus of weathered stone.
  torv: {
    url: '/models/champions/torv.glb',
    teamMeshes: ['Mantle'],
    // Broader than Sylra, between her and Elowen in height.
    height: STONEHORN_HEIGHT,
    // The far wing rises above the halo through the walk at match pitch.
    barY: 7.8,
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Punch',
      cast: 'Punch',
      windup: 'Punch',
      death: 'Death',
      hit: 'HitReact',
    },
    // Median backward travel of the planted soles at the new height.
    runSpeed: 4.27,
    portrait: { clip: 'attack', time: 0.28, yaw: 0.5, zoom: 0.54 },
  },
  // Rhoka, Wildclaw: a raptor, all claws and forward weight.
  rhoka: {
    url: '/models/champions/rhoka.glb',
    teamMeshes: ['Mantle'],
    height: 1.6,
    barY: 2.3,
    clips: {
      idle: 'Velociraptor_Idle',
      run: 'Velociraptor_Run',
      attack: 'Velociraptor_Attack',
      cast: 'Velociraptor_Attack',
      windup: 'Velociraptor_Attack',
      death: 'Velociraptor_Death',
    },
    // Long raptor strides: the run clip covers ground fast at full speed.
    runSpeed: 4.5,
    portrait: { clip: 'idle', time: 0.3, yaw: -2.3, zoom: 0.75 },
  },
  // Nisk, the Hushdart: a goblin of the brush with a dart tube longer than
  // its arm, the roster's smallest champion.
  nisk: {
    url: '/models/champions/nisk.glb',
    teamMeshes: ['Mantle'],
    height: 1.55,
    barY: 2.2,
    // Darts leave the tube's end, held at the mouth.
    muzzle: { forward: 1.0, y: 1.05 },
    clips: {
      idle: 'Idle',
      run: 'Run',
      attack: 'Attack',
      cast: 'Attack',
      windup: 'Attack',
      death: 'Death',
      hit: 'HitRecieve',
    },
    // The Idle clip bakes a different root facing (the goblin turns round).
    stripRootRotation: true,
    // It hides often (Lie Low): its body fades without a shader relink.
    fades: true,
    runSpeed: 3.2,
    // Facing the camera: the goblin's eyes are the face of the card.
    portrait: { clip: 'idle', time: 0.3, yaw: -0.4, zoom: 0.75 },
    props: [
      {
        ...armory('nisk_blowgun', 1.35),
        bone: 'Arm.R_end',
        rot: [Math.PI / 2, 0, 0],
        pos: [0.061, 0.045, -0.024],
        fixedPose: true,
        muzzleY: 1.13,
      },
    ],
  },
  // Ostrand, the Pledgeblade: a knight in steel plate, a long blade in his
  // sword hand. The cape takes the skin's body color.
  ostrand: {
    url: '/models/champions/ostrand.glb',
    height: 2.6,
    barY: 3.3,
    clips: {
      ...KAYKIT_CLIPS,
      attack: '1H_Melee_Attack_Slice_Diagonal',
      cast: '1H_Melee_Attack_Chop',
      windup: 'Block',
    },
    teamMeshes: ['Mantle'],
    runSpeed: 3.9,
    portrait: { clip: 'attack', time: 0.4, yaw: 0.5 },
    // Lance Drive extends the blade. Gauntlet Throw leaves the empty left fist.
    muzzle: { forward: 1.3, y: 1.45, side: -0.78 },
    otherHand: {
      tag: 'ostrand_E',
      node: 'handslotl',
      position: [0, 0, 0],
      forward: 0.11,
      y: 1.07,
      side: 0.52,
    },
    props: [
      { ...armory('ostrand_blade', 1.53), bone: 'handslot.r', rot: [1.27, 0, 0.21], muzzleY: 1.28 },
    ],
  },
  // Ysmer, the Turnlamp: a hooded lamplighter in a tattered violet coat.
  // Her own model (docs/ysmer-model.md): a rigged generation from her
  // concept art, finished by scripts/build_ysmer_body.py (one body mesh at
  // a body's weight, turned to face +Z, five clips trimmed to their beat,
  // the run made a stride in place, a fall added to the death). The lamp pole is the
  // Armory's, riding the right hand bone.
  ysmer: {
    url: '/models/champions/ysmer.glb',
    lite: '/models/champions/ysmer_lite.glb',
    // The file stands 1.0 source metre to the hood; at the made bodies'
    // scale (Sylra, Elowen) she stands near 3.9, under Elowen's halo.
    height: 3.9,
    barY: 4.8,
    clips: {
      idle: 'Idle',
      run: 'Walk',
      attack: 'Attack',
      cast: 'Cast',
      // Her kit has no windup; the idle stands in.
      windup: 'Idle',
      death: 'Death',
    },
    // The lantern comes down overhead on the target: the bolt flies at the
    // bottom of the swing, 1.25 s into the clip (the build's summary).
    authoredTiming: { attackRelease: 1.25 },
    // Wick Shot and the spark fly from her lantern hand wherever the swing
    // holds it; the plain muzzle is the estimate before the rig is up.
    embeddedMuzzle: { node: 'R_Hand', position: [0, 0.06, 0] },
    muzzle: { forward: 1.6, y: 2.0 },
    // The stride's planted foot travels 0.9 source metre a second under her
    // hips: 3.5 world units at this height, near her move speed, so her
    // feet stay on their marks.
    runSpeed: 3.5,
    portrait: { clip: 'cast', time: 0.4, yaw: 0.45 },
    // The lamplighter's staff stands in her right fist on her stance: the
    // grip sits in the middle of the hand, not at the wrist the bone marks
    // (the build's summary, at her height), and the staff is turned on its
    // long axis so the lantern hangs out at her side, clear of her face.
    props: [
      {
        ...armory('ysmer_lantern', 4.531),
        bone: 'R_Hand',
        grip: 'staff',
        pos: [0.0897, -0.0359, 0.2987],
        rot: [0, 1.0, 0],
      },
    ],
  },
};

// The roster's visuals, every host's preload and readiness list: a champion
// behind the release switch (ChampionDef.released) is left out, so no player
// downloads a model nobody can pick yet. It joins the moment it is released.
export const CHAMPION_VISUALS: Readonly<Record<string, ChampionVisualDef>> = Object.fromEntries(
  Object.entries(ALL_VISUALS).filter(([id]) => UNRELEASED_CHAMPIONS[id] === undefined),
);

// Every def, released or not: the clip contract test pins them all.
export const ALL_CHAMPION_VISUALS = ALL_VISUALS;

export function championVisualDef(championId: string | null): ChampionVisualDef | null {
  return (championId && CHAMPION_VISUALS[championId]) || null;
}
