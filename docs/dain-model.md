# Dain's model

Dain faces -Y in Blender and +Z in the game. The 26,000-triangle body,
1024 px colour map, biped and four finger bones come from the guard and
closed fists export of 2026-12-19. The fingers keep their two curls in
every clip. The renderer scales the 0.9782 m bind height to 4.1 units.

## Motion review

The old idle shifted the pelvis by 0.16 m across the ring. The stride
matched endpoints but reversed hip travel at the seam. One supporting
boot advanced while the ground moved back and the soles sank as much
as 0.039 m. The auto opened 0.062 m above the floor, changed stance and
threw a second punch after the only strike. W and E shared a long push
that ended with the arms extended. Q and R held the legs still, and a
move could fade R at the auto release. Hit had no clip. Death started
with lowered hands and moved the hip about 0.8 m sideways.

The new actions share a staggered guard. The right fist leads at chest
height, the left protects the chin. Hip and rib motion precede the reach,
with a separate head turn. The two-link leg solver places the ankle from
the hip and boot paths at each frame. During support the toe travels back
at 3.75 world units per second. The mixer scales that rate with movement.
The auto already shifts weight over the lead boot, so the renderer skips
the extra whole-body lunge.

The run uses the Walk track. At 24 fps the interpolated knee and hip
rotations took the left toe 0.00693 world units below ground at 18.5
and the right 0.00687 below at 8.5. Keep the ankle target 1.15 model mm
above its old path during flat support and 2.5 mm higher on the next
key, as the boot rolls off the toe. The horizontal path stays the same.
At 16 samples per frame the lowest sole is 0.00038 above the floor on
both meshes. The light mesh shares the full rig and has no clip of its own.

## Limb fit and skin

The first guard bake used the imported pivots. A plane 55 percent down
each upper arm then measured 0.2965 m on the left and 0.3258 m on the
right. At a fixed 0.210 m from the center those outlines measured 0.3092
and 0.3082 m. The left elbow was 0.054 m ahead of the center of the wrap,
the right 0.028 m. The two nominal forearm lengths differed by 7 percent.

In that bake the left elbow bent through 136 degrees in guard and the
right through 95. At three quarters down the left upper arm the forearm
already had a quarter of the skin weight. A quarter down the left forearm
the upper arm still had 15 percent. At this second cut the skin kept 70.1
percent of its bind area. Removing the roll alone gave 70.6 percent.
Removing the bend alone gave 96.4 percent. The main loss came from
blending the two sides of a deep fold.

The build brings the two arm centerlines forward onto matched pivots.
It keeps the original outlines, adjusts the thumbs for the closed grip,
and centers the knuckle ramps on the finger joints. Upper arms measure
0.1390 m, forearms 0.1302 m. The thigh and calf pairs measure 0.2461
and 0.2606 m. The elbows, wrists, knees and ankles blend locally.
The hanging front panel keeps its shared weights. Both hands roll
toward each other during E to clear the opposite fist.

`own_body.share_roll` projects a joint turn onto the actual link axis.
The skin bones form a separate two-bone branch. Each receives the
change from the previous share in its own bind basis. Elbows and knees
carry only the swing. The remaining roll goes to the hand or boot.
Apply this after blending the death pose and before measuring the floor.
The light mesh protects vertices within 0.001 m of the floor during the
fall, since it shares the full mesh's hip track.

## Match beats

Frames are counted from zero at 24 fps. The simulation owns movement,
damage and statuses. The manifest's spell release sets the earliest
return to the stride on a move order.

| Clip | Last frame | Motion |
|---|---:|---|
| Idle | 72 | Breathing loop over a fixed base. Also the windup slot since the kit has no charged cast. |
| Walk | 20 | Alternating support on frames 0 to 8 and 10 to 18. The opposite shoulder leads each step. |
| Attack | 19 | Step onto the right boot, turn the hips and drive the left fist to the edge at frame 7. Recover the guard. The mixer scales frame 7 to the attack windup. |
| Cast_Q | 22 | The right fist reaches out on frame 2 as the dash starts. Hold through frame 13 to cover the 7-unit flight at 18 units/s and the stop effect. |
| Cast_W | 19 | Gather the arms on the jump and brace low on frame 10. A shorter flight advances to the brace when the shield appears. |
| Cast_E | 12 | The two fists meet on frame 2 during ignition and snap apart. This also supplies the generic cast. |
| Cast_R | 46 | Lift both arms, draw the left back first and slam with the right on frames 31 to 33 across the 1.3 s detonation. While moving, the stride carries the lift until the downswing. |
| Hit | 10 | Head recoil, knee compression and recovery in 0.35 s. |
| Death | 57 | Blend the old stagger into the guard, release the planted feet as the knees buckle, land on the side and hold the final nine frames. The mixer fits the fall into 0.55 s. |

## Rebuild

Use Blender 4.2 from the repository root. Set `OUT` to an existing art
output directory outside the checkout. The source is the finished rig at
2539f124. Its idle supplies the wrist roll and finger curls and its death
clip supplies the stagger and impact. Keep this input separate from the
output. No raw generation files are needed.

~~~sh
git show 2539f124:public/models/champions/dain.glb > "$OUT/guard.glb"
blender -b --factory-startup --python-exit-code 1 -P scripts/build_dain_body.py -- \
  "$OUT/guard.glb" "$PWD/public/models/champions/dain.glb"
blender -b --factory-startup --python-exit-code 1 -P scripts/build_body_rungs.py -- --only dain
blender -b --factory-startup --python-exit-code 1 -P scripts/check_dain.py
pnpm exec vitest run tests/champion_visuals.test.ts tests/body_stance.test.ts \
  tests/body_rungs.test.ts tests/dain_effects.test.ts tests/dain_motion.test.ts tests/dain_skin.test.ts
~~~

`scripts/dain_motion.py` defines the action beats, arm directions and leg
solver. The build keys parent-local rotations with continuous quaternion
signs and uses the deformed skin for floor contact on the fall. Append
`--blend "$OUT/dain.blend"` to the body build for the editable actions.
The checker reimports the GLB and samples the loop seams, toe drift and
floor. Its intersection check groups triangles by dominant bone, skipping
seams, and checks forearms and fists against each other, legs and trunk.
The mixer tests sample the shipped skeleton at the simulation beats.
Keep the left knuckle at 2.48 world units on contact. The stance to
strike changes are +0.578 forward at the hip, +0.139 in the forward
offset of Spine02 from the hip and -54.8 degrees of shoulder yaw.
The local knuckle point in the manifest drives the contact flash.
`tests/dain_reach.test.ts` checks the ordinary and ignited punch on
both meshes at base cadence and with a full speed build.

The checker also cuts the exported mesh across each limb. It compares
paired lengths and convex girths in bind pose, then compares each area's
ratio to its own bind area on all 286 frames, on both meshes. Keep the
same triangles assigned to each link throughout. Exclude the front panel,
hip plate and triangles spanning the crotch from thigh cuts. The outer
wrap and trouser outlines are part of the measured surface. Check
shoulder, hand and boot outlines in bind pose with the arms open.

The local limits are 1 percent difference in link length, 4 percent in
girth and 92 to 112 percent of bind area during motion. The wider upper
bound allows the trousers to gather in the deep squat. The full mesh
keeps at least 95.2 percent of the measured arm sections, the light one
93.8 percent. In the first guard frame the left forearm quarter section
keeps 98.7 percent on the full mesh and 97.3 percent on the light one.
`tests/dain_skin.test.ts` takes independent cuts through the skinned
triangles with Three.js and checks the twist tracks and hinge axes.

## Emberfall

`scripts/build_dain_effects.py` builds `public/models/effects/dain_emberfall.glb` (about
16,700 triangles, 1.2 MB, six meshes) from nothing, in world units at the sim's radius
(6, the stunning heart 2.2), in the matter of Cinder Guard and Ember Flurry: the comet
(a torn boulder with molten seams) and the fire it falls in; the eruption's fire (a gout
of eighteen tongues over the heart, a wall of them thrown out to the rim); three crowns
of cinder splinters, the heart's first; the comet's rock flung out; and the ground, burnt
to the rim with molten cracks. `src/render/vfx/dain_emberfall.ts` plays them over the
catalog's flash, wave, smoke, scorch and shake; the splinters stand over a second and
sink inside two, the ground cools for five. `tests/dain_effects.test.ts` holds the file to
the runtime.

## Blazing Jab

`scripts/build_dain_jab.py` builds `public/models/effects/dain_blazing_jab.glb` (about
8,500 triangles, 0.28 MB, in four meshes) from nothing. No part is a primitive: every one is a
subdivided tube or strip licked by noise into flame tongues and painted with a colour
attribute (white-hot at the heart, through yellow and orange to a deep red that fades
to black at its rims), so the game draws it additive with soft edges:

- the ram, two layers round the fist (a narrow head of yellow flame with no white-hot
  ball in it, licked into tongues from the knuckles back, bright on their crests and
  deep red between, so the fist shows inside, and a wider dimmer sheath), riding his hand for
  the dash (`TimedEffects.attachTo`) a little ahead of the knuckles once it is thrown;
- the trail, a tube of flame from where he left to where he is, and the furrow, a
  ground strip with a jagged molten crack and its branches, both stretched each frame
  to the run (one unit long in the file);
- the hit where he stops: a bell of fire thrown on along the line, opening through nine
  poses, and the ring of heat at its mouth, over a flash, sparks, rock chips, a scorch
  and a short shake.

The furrow glows on for 2.6 s, then is gone. `tests/dain_effects.test.ts` holds the
file and its beats to the sim's dash.

## Ember Flurry

`scripts/build_dain_flurry.py` builds `public/models/effects/dain_ember_flurry.glb`
(about 14,600 triangles, 1 MB, six meshes) from nothing, with the rock, the paint and the
scorch of `scripts/build_dain_guard.py`. `src/render/vfx/dain_flurry.ts` plays it:

- the clash, a star of thirty tongues opening where the fists meet (frame 2 of `Cast_E`);
- the gauntlet, eleven splinters of cracked cinder round each hand, and the flame that
  streams back off it (five poses, the last one the first again), both laid along the
  forearm every frame for as long as the strike is armed;
- the blow, on the body his swing went for (`Embers.swing`, told by the attack note): two
  crowns of flame thrown to the splash's radius (2), a gout and nine embers through them,
  the rock flying to pieces, and a burnt star that stays for 3.4 s.

Its fire is drawn over what is behind it as well as added to it (`coverFire` in
`dain_guard.ts`), so it stays orange on pale paving where fire only added turns white.
`tests/dain_flurry.test.ts` holds the file to the sim's splash and the blow to the struck
body. The news picture is the stage's frame 6 (`burst/frame-0006.png`):

    node scripts/present_champion.mjs dain <dir> --keys E --alone E=-0.5,-0.9,0,near \
        --near -2,1.2,2.2,1.5 --size 1280x720 --keep

## The light rung

On a page drawing a match a few frames a second, once the quality dial has stepped down
to its shadowless rungs, the body is drawn on `dain_lite.glb`: the same mesh collapsed to
7,000 triangles by `scripts/build_body_rungs.py`, on the same skeleton, with no clip and
no image of its own (`src/render/champions/body_rung.ts` swaps only the geometry, so the
clips, the texture and the material stay this file's). `tests/body_rungs.test.ts` holds it
to the body: the same joints in the same order, the same attributes, the same bounds.
