# Sabran, the Graveknock

## Brief

A narrow, bowed column of tar under a broad hood, about seven heads tall.
Aim for 4.5 units standing, between Sylra (4.35) and Korrath (4.7).
Soot covers about 70%, silt brown and worn iron 25%, cold blue 5%.
Read the pale clay mask inside the hood, one eye and one lantern above it.
The right hand slides along the Sounding Rod for leverage. The left joins
for Attack, Q, W, R and the third knock.
Black oak carries an iron shoe to find graves. Name tags hang below the cage
that protects the grave-glass. The coat tails need delayed chains of their own.
Separate the team trim, the eye, the rod, the tags and the glass.

## Keyed timing

24 fps, zero based. A loop includes its matching last key. The lengths below are intervals.
Basic windup is min(0.35, 0.3 / cadence) seconds. At 20 Hz the other
unannounced events have two visible ticks to reach contact. Where there is
advance warning, start the lift before the event. Verify against the roster
before enabling play. No clip moves the champion across the map.

| Clip | Frames | Beat | Weight and exit |
| --- | ---: | --- | --- |
| Idle | 72 loop | 36 | Breathe against the planted rod |
| Walk | 24 loop | 0 and 12 | Shift over each boot, rod bears every other step, target 3.65 units/s |
| Attack | 22 | 8, scaled to 0.35 s | Turn, step forward and swing through chest height, range 5 |
| Knock, Knock_2, Knock_3 | 16 each | 2, on rise every 2 or 5 s | Dip, turn across the plant, then stamp with both hands over uninterrupted feet |
| Cast_Q | 20 | 6 (0.25 s) | Drive the shoe into the ground ahead of the lead boot to start a 7 unit crack that opens in 0.25 s |
| Cast_W | 18 | 2 | Fire on the draw, sweep across the body with both hands, bolt travels 9 |
| Cast_E | 24 | 2 | Brace on the shoe and crouch at the exchanged wight's position within 12 |
| Cast_R | 41.2 | 13.2 (0.55 s) | Gather from idle, hold overhead, drive down into a crouch and recover over 28 frames |
| Hit | 10 | 2 | Head snaps back, chest turns and free hand guards the ribs |
| Death | 32 | 32 | Knees give way on death, settle on the back, rod to the right |

Full including staff 16000 to 26000 triangles, 1024 JPEG, 1 to 6 MB.
Rod up to 5000 triangles and five primitives, 512 maximum texture.
Lite up to 8000 and half the triangles, under 600000 bytes, no images or
animations. Four normalised weights per vertex.

## The two releases from the glass

The attack carries a dark lump of grave soil with smaller pieces held together by
a pale blue seam. They separate slightly as the clod leaves the glass. It turns
as a unit inside its 0.35 radius. At 30 units/s it must read as a solid object
over the five units of attack range.

W starts as a bright seed in the cage. A white core and three blue blades of
light open forward, without a tail behind the exit. It travels at 22 units/s
for up to nine units, inside a 0.55 radius. Both shots take their first position
from the same glass on different poses. The projectile owns its shape once
launched. Terrain, cracks, summoning, swaps, impact bursts and sound belong to
the other design slices.

## Provenance and reproduction

Use the supplied December 17 portrait and December 18 reference, static twin
and rigged file. Keep these four originals outside the checkout. The static
file identifies Tripo as its generator. The rigged file supplies the surface
and base colour. Neither its skeleton nor its imported clips drive the new
body. The crouch and grip exposed skin welded to coat, legs and fingers. The
hood, clay mask, chest, shoulder scales, sleeves, coat, cape and boots keep
the source folds. `sabran_parts.py` projects the dried silt onto the atlas
from the bind pose, leaving a dark collar and tarred coat below. The yoke
and shoulder gussets use the same salt gradient on their own wrap.
The legs and articulated gloves use a strip at the foot of the same atlas. Only the clear side supplies each
mirrored pair. The rest stance faces Blender -Y and glTF +Z.

Set `OUT` to an external build folder and `ART` to
`$OUT/art_src/sabran`. Put `sabran.webp`, `sabran_reference.png`,
`sabran_static.glb` and `sabran.glb` there. Blender 4.2 LTS runs the
geometry scripts. Host Python uses NumPy and Pillow. Use Node 22 for the tests.
With a retained `surface.npz` and `tar.jpg`, start at `sabran_parts.py`.

```sh
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/sabran_source.py -- "$ART"
python3 scripts/sabran_parts.py "$ART"
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/build_sabran_body.py -- "$OUT" mesh
```

Look at the bare body with `scripts/body_stills.py`. Repeat the last command
with each of `rig`, `skin`, `motion`, `rod`, `cloth`, `export` in order,
reviewing the result of each. The actions live on separate muted NLA tracks.
R uses 24 IK samples per frame on entry, four through the lift and
18 on the plunge. W and Attack take six steps per frame to keep the
glass on its arc. E takes five to keep the shoe planted through the exchange.
The exporter restores the authored timestamps for these
samples, including the fractional frame on R. Use the GLB to review time.
The checker reads the exported file back. Each export retains the pre-pack
file in `$OUT/dense`. Use the same Blender flags for the following checks.

```sh
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT"
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" views
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" cloth
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" rod
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" cloth
python3 scripts/sabran_outline.py "$OUT" rod cloth 7.82
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/sabran_shots.py -- "$OUT"
```

Copy the two body files into `public/models/champions` and the shots into
`public/models/effects` after review. Run
`BODY_BASELINE="$OUT/dense" pnpm vitest run tests/body_packing.test.ts -t sabran`
against these copies. The gallery, real-time match and presentation page
need a PC. No browser map on the shared machine.

## What to check on a rebuild

* The shell has 20,876 triangles. Including eye, clasp and 4,998 triangles
  of rod, tags and glass gives 25,982. One 1024 square opaque JPEG uses
  276,806 bytes. The staff shares a separate 512 square JPEG of 62,678
  bytes between the oak, iron and glass. Both images survive packing intact.
  The same brown wraps and brass bands sit on both sleeves. The cap
  narrows by 17 percent through its widest section. The matte cloth takes
  a proportional sky fill and skips additive rims on both light passes.
  Measure the decoded crown, mask, cape, wraps, skirt and boots with their
  vertex colours. Check the blue lamp after the skin accent is assigned.
  The oak carries grain under the brown vertex wash. The mesh
  named Mantle is the team clasp. The blue cape belongs to Sexton.
  Both gloves have the same stitched leather. The closed lining wraps
  a separate strip of folded cloth. Sample brightness and local contrast
  on both strips after decoding the JPEG. Measure the colour of the band
  across the shoulder blades on the mesh, including on the light body.
  The light geometry has 7,963 triangles. It replaces only Sexton. Give the
  cape and long coat points enough edges to follow the bent knee, and keep
  the heel on the full mesh's support surface as the foot rolls in Death.
* There are 88 bones, 36 mirrored pairs, up to four normalized weights.
  The 120 stress sections span 97.91 to 100.07 percent of bind area.
  Across 1,449 poses per mesh, 34,776 cuts span 96.41 to 100.14 percent
  on full and 95.87 to 100.46 percent on light. The narrowest cut is on
  the right forearm in R on full and W on light.
* Check the closed lining on both shoulders against the sleeve and collar.
  Cast rays across the back of the vest in rib space. The scales used to
  meet at the front while the lifted arms left a hole behind them.
  From the front, probe a 19 by 15 grid over the left shoulder during
  the two-handed reaches. The old back seam faced the viewer at up to
  104 points. The rolled edge and closed yoke leave at most 10 such
  points on each mesh. The limit is 12, allowing for the torn edges.
  In the front view the neck to outer scale distances must agree within
  five percent at quarter frames in Idle and Walk. The collar carries the inner edge.
  The outer scale takes 30 percent of the upper arm motion. Check the
  closed gusset from the side on Q and the third knock, including the
  return of the hand. The clavicle turns another 17 degrees on the reach. The turned mask and
  projecting brow must still show in profile.
  The cuff cut removes the loose straps. Each sole has a continuous welt.
* The free panel test includes triangles with all three dominant owners
  among Coat, Pleat, Rags, Seam and their back and fold bones, or among the
  three Drape, Fringe and TipCloth chains. It excludes attachment seams with mixed ownership.
  Both legs are tested against each surface: none for the cape. The coat
  may cross under itself in a deep crouch, below 350 triangle pairs (330
  measured in E), where no view of the knee close-ups shows it.
  Cast a grid of rays through the skirt from the knees up. Checking only
  the hem misses a split behind the thighs on Q and the deeper knocks.
  The back edges of the two pleats overlap as the knees bend. The lower
  edges part on a long step to let the opposite boot pass.
  Compare the thigh and front panel in the plane normal to the thigh.
  The clearance limit on the tested poses is three percent of height.
  Check both meshes in the low E and the Attack lunge. Keep the pleat
  clear of the bent knee when drawing the upper panel down.
  The Lambert conversion lights both faces of Sexton so the inside of a
  raised hem still shows the same fabric. Other bodies keep their settings.
  Weld the UV splits before counting the two coat panels and the train.
  Check the top row against the yoke in chest space. Chest owns the entire
  seam, while the lower cape follows the pelvis during a moving knock.
  Each step sends a wave through the fringe. Compare its peak with the
  bend of the last link. Check the front of the shin against the panel
  in four horizontal slices on frames 9 and 21, including on light.
  The three knocks touch on frame 2 and stay down through the recovery.
  Compare the counterweight, trunk turn and loaded elbow on the first two.
  On Q the shoe plants at two degrees from vertical on frame 6 and
  stays in front of the leading boot through frame 8.5. Check the lowest
  point on the iron between samples as well as on the keys.
  Check the loaded elbow below the shoulder on Q, E and the third knock.
  Test each Knock against all 24 phases of Walk as well. The light cape
  originally crossed at Walk frame 7 on the third Knock. All 1,224
  independent cape and leg combinations now clear on each mesh.
* Compare the preceding export with the new one at the match camera.
  At height 4.65 the
  fitted scale is 4.64753. Idle hood height is 4.635.
* Both rungs give a planted speed of 3.65 within 0.003. At six samples
  per frame, worst drift of the bearing edge is under 0.00026 world units.
  The heel takes the weight with the toe raised 19 degrees. The heel
  rises 35 degrees before the toe leaves the floor.
* The shaft is 1.096 source units long. The right palm, fingers and
  tips contact it at 1,378 samples, including the slide through frame 6
  of Death. The left joins on 384 fully braced samples across five clips.
  Measure the exit at Rod local (0, 0.345, 0), the origin of GraveGlass.
  Test W and Attack on the first draw over four facings, moving, turning, on a hill and
  on a simultaneous note. Attack turns the torso and steps through on
  the left. At the blow the palms sit 163 and 313 mm below the rod origin
  in bind coordinates, leaving 342 mm behind the rear hand. The hands
  are 0.71 world units apart, more than a forearm: the front hand works
  up the shaft on frames 6 to 8 and returns on 13 to 16. The rear hand
  cannot go further back without the forearm entering the chest.
  R plants its feet a third of the height apart. Narrower than that, the
  right panel touches the left leg. The first two knocks turn the
  shoulders opposite ways. Check the forward glass exit at release.
  W fires at frame 2 during the draw. Check the forward fist 232 mm
  along the shaft from the rear one from frame 5 through 8.5, the lantern
  already out ahead: the spell starts at its core.
  Check the wrist and the angular change between keys on the outward
  sweep and on the return past the face. Project the eight blows
  onto the same ground at match elevation to compare their outlines.
* Q, E and the third knock stagger the boots by 15 to 20 percent of
  height with the pelvis between the heels. Load the forward knee more.
  The rear boot steps first. Rotate the leading boot only while it
  travels. In each split step, check both skinned soles at 192 Hz. One
  must bear weight with its ankle and toe fixed throughout the transfer.
* E stays above ground. From frame 2 to 18 the hand pulls against the
  planted rod. Keep the fist at the same station from frame 2 to 15.
  Check the bent wind-up and the spread of the fingers as the palm
  presses forward, then down and back between frames 3 and 13.
  Sample the area above the knees on a 5 mm grid on both meshes.
  The trailing panel overlaps the split behind the loaded thigh.
  Compare the width at the knee with both bands
  below it. The coat hangs from the knee and hips on every side. Check the
  same three bands in profile on Walk, Q and the two-handed knock.
* R uses the ordinary 0.08 s fade. The lower hand closes at frame 3.
  Keep the lower hand at the chest and the forearm below the chin
  during the high hold from frame 8 to 10.2. Plant on frame 13.2. The feet
  step apart before impact and stay planted through frame 25. The cape
  bends at the fringe, peaks three frames late and settles over ten.
  Both palms stay on the upright shaft through frame 25.2 and drop
  together between chest and belt on contact. On Q the lower hand
  closes at frame 2 before the lift and stays down through the recoil.
  Compare the width of the coat on frame 13.2 with frame 8 of Q.
  Exclude the reach of the arms from this measurement.
* Death releases the grip after frame 6. The fingers open by frame 9.
  Check the hips at 13, back at 18 and head at 22. The staff bounces at 20,
  falls 39 degrees out to the side and comes to rest at 22. From frame 22 the skirt must stay within 100 mm of
  either leg, with 95 percent of each side within 80 mm in source space.
  The two front edges fold down between the boots. Check their clearance
  as well as the height of both knees and the top of the coat.
* The exposed oak is roughly 14 mm in radius in source coordinates.
  Between the iron bands at the grip it narrows to 11.5 mm. A chain of
  22 links circles the top. Seven chains of three to seven links carry
  the name tags. Check the swivel against gravity on Attack, W and the
  overhead hold. The grip, shoe tip and glass origin stay on axis.

## The coat as cloth

`sabran_skirt.py` hangs the long coat from the belt. It solves a lattice of
16 columns round each leg, pushes it out of the legs, the boots and the
staff, then fits twelve bones a side (four columns, three rows) to it. Cloth
never follows the shin. A lying wearer is covered: the front drops onto the
legs and the sides spread on the ground. The hem trails the belt by about two
frames and every clip ends exactly where Idle starts.

Rigid bones cannot fold round a knee. The push that keeps a knee covered also
carries a whole front panel forward, as a wing, so the two lower front bones
go half of the way back to where the cloth hangs (`EASE_BACK`). Judge a
change from the side on E, R and the third knock, and then from close on the
knee: less push shows the leg through, more throws the hem out.

Profile the upper sleeve with `SLEEVE` in `build_sabran_body.py`. A thin root
draws the shoulder as a ball on a stalk; a wide one, or a sharp one, opens a
see-through cut at the arm that the checker counts.

The paint gives each garment its own colour to its own border. Hood and cape
are the light values that carry the figure on a dark ground, the robe is a
dull grey brown, the leather a little smoother, metal only on the brass and
iron. `tests/sabran_judged.test.ts` holds one measure per fault the judges
have found.

The lantern's crown is an open ring and the crystal's point rises through it.
A lid hides the light from the match's camera, which looks from high above.

`check_sabran.check` takes the light file as a third argument and then
measures only the light mesh. To measure the full one, call it without.

## The walking staff

In Idle the right elbow hangs at 8 degrees and the left at 7 in front
projection. The right forearm reaches outward. The hips start 45 mm
toward the rod and travel 27 mm sideways. The free knee eases from
12 to 18 degrees. Measure 5 to 8 degrees of yaw on the head and
check the delayed curl of the free fingers. The cage follows the breath by
about four frames and sways through 1.9 degrees around the fixed shoe.

On Walk the free upper arm swings about 22 degrees back and 18 forward.
The wrist passes the thigh and travels about 17 percent of standing
height. Including the cage in the height gives 15 percent in the studio.
The supporting upper arm stays between 6 and 10 degrees from vertical
seen from the front. The ribs turn against the hips while the elbow
stays inside the staff. The central tip of the cape travels about nine
percent of height on each step.

The shoe plants 217 mm to the right and 335 mm ahead in the source.
The hand takes the shaft 23 mm lower than in Idle. Let the iron pass
just outside the elbow as the weight shifts. The hand passes over the
shoe near frame 8. The shoe lifts after frame 10 and rises 57 mm on the
return. Keep the pitch within 15 degrees throughout.

Measure from the shoe to GraveGlass in body space on the packed GLB at
144 Hz. Front is the absolute angle to vertical in the front view. Omit
end-on views shorter than 5 percent of the shaft. Side is the absolute
angle out of the forward plane, including when aiming directly ahead.
The last column measures front lean through the game mixer from all 24
stride phases. W crosses the body deliberately. Its moving value is the
angle out of the forward plane during the blend. R keeps the lantern above both fists all the way down.
Death lays the staff on the ground.

| Clip | Peak front (deg) | Peak side (deg) | Moving (deg) |
| --- | ---: | ---: | ---: |
| Idle | 0.60 | 0.60 | |
| Walk | 1.45 | 1.45 | 1.45 |
| Attack | 0.60 | 0.60 | |
| Knock | 0.60 | 0.60 | 1.45 |
| Knock_2 | 0.60 | 0.60 | 1.45 |
| Knock_3 | 0.60 | 0.60 | 1.45 |
| Cast_Q | 5.85 | 5.81 | 5.85 |
| Cast_W | ≤90 | ≤56 | ≤32 |
| Cast_E | 0.60 | 0.60 | 1.45 |
| Cast_R | 0.60 | 0.60 | 1.45 |
| Hit | 0.60 | 0.60 | |
| Death | 90.00 | ≤46 | |

The wrist inherits the elbow's endpoint. Five joints at that point undo
the arm and trunk rotations in reverse order. A sixth carries the swing
of the shaft. The palm rolls around it. This keeps the hand attached and
lets the mixer blend the shaft direction directly. Interpolating shoulder,
elbow and wrist alone used to throw the cage sideways between keys.
Run `pnpm vitest run tests/sabran_{motion,gestures,skin}.test.ts` after
changing the grip.

## Weight and presentation

| Export | Bytes | Gzip | JSON | Tracks | JPEG bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense | 7662988 | 3364769 | 745624 | 3168 | 316761 |
| Packed | 4188708 | 2373585 | 287420 | 1144 | 316761 |
| Light, both | 560608 | 191464 | 21648 | 0 | 0 |

Compare packed and dense matrices at 60 Hz including last keys and fades.
The shot file adds 34,564 bytes when enabled. The plate anchor is 7.82.
Idle and Walk clear the main strip at both 900 and 390 pixels high. The test samples the actual iron at
144 Hz, putting each vertex directly away from the camera to bound all
facings. These figures refer to the bottom of the main strip. A momentary
strike can still cross it. Check the real-time material and plate on PC.

The isolated dev page `present.html?champion=sabran` can show the body
before the kit lands. It borrows Elowen's movement at 3.65 in that tab and
calls the mixer directly for gestures. It uses the real kit once registered,
including when hidden. The public roster and preload still exclude it until
release. The dev handle `window.__present.knock()` can interrupt the walk
with a knock. The right view for E requires a wight at the destination.

The visible passive scar starts the lift. The shoe lands 83 ms later at
1.00, 1.15 or 1.22 units forward. There is one lift per cue. The shoe
reaches 20, 26 or 11.5 percent of standing height at frame 1. On the
first two blows trace the free wrist and upper arm through recovery.
After the follow-through the hand returns once to the thigh. On the third
blow the weight goes into the step and both hands grip the shaft. Check
the open fingers and bending elbow as the lower hand leaves, here and on R.
Compare the three outlines at the same time and scale. The zone can be displaced by terrain.
The first visible climb needs to follow the same 83 ms clock in the wight
renderer. There is no advance notice of a new scar. A live cast before its
beat has priority. The instant exchange already changes the location before
the gesture plays. E crouches and pushes up at the rendered root. To
show both ends in a match, the swap effect must keep a separate origin.

The browser stage and the live renderer on a PC remain unseen. Review
the first visible wight, E at both endpoints, the plate, team and skin
tints, cloth during interrupted gestures, the two releases with full and
reduced effects, and the result beside the lineup before release.

## The village

The portrait's reaching foreground corpse is the reference. Keep the low stance,
about four skulls high, at the existing instance scales (1.08 for the small dead,
1.74 across and 1.62 tall for the Mourner). At 59 degrees, separate the pale
crown, shoulder blades and hooked hands with tarred blue-black cloth. Silt
collects at the joints. Grave-glass is the accent, coloured by side. The
Mourner has a second shard and a carved headstone fused to its right arm.

The two rigid meshes share a painted atlas (512 square at most), the same
matrix table and the same draw. Budgets include the clods and the headstone,
1600 triangles full and 600 light. The table stays at 24 Hz.

| Clip | Frames | Action |
| --- | ---: | --- |
| climb | 13 | Hand first, skull next, haul out by 0.5 s |
| idle | 24 | Sway and chatter on a loop |
| walk | 18 | Alternating plants, 1.7 m per cycle at plain scale |
| strike | 14 | Lift, drive down at frame 6.5 on the given windup, recover |
| crumble | 32 | Break apart, settle and sink, light fades from 30 to 85 percent |

Rebuild with Blender 4.2 from the repository root.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/build_siltwights.py -- public/models/creatures/siltwight.glb
pnpm vitest run --maxWorkers=2 tests/siltwights.test.ts tests/body_packing.test.ts
```

The two indexed meshes cost 1,593 and 600 triangles, with 2,030 and 949
vertices. The old file was 342,340 bytes. This one is 268,592 bytes
(120,662 gzip at level 6), including the 47,009 byte JPEG. The animation
texture has 69 columns by 101 rows, three columns per rigid part. Every
triangle names one part. The socket and shard islands store the intensity
of the light. The instance supplies the hue.

At the first idle frame a plain body stands 1.35 m to the crown. The hands
clear it by 3.2 and 6.5 pixels in the front-facing lift at the 1080p match
camera. Check this in projection. A raised hand pointing at the camera
can still disappear against the head. Through each nine-frame plant the
exported sole is at zero and the drift is under 0.2 mm at plain scale.
The renderer counts stride distance at each instance's width, including
the Mourner's. On crumble frame 22 every piece rests within 0.016 source
metres of the floor on either mesh. Keep the rear hem on the light mesh
as it sets the height of the rag bundle when the pieces settle.

Review the eight facings in Blender with camera offset (0, 40, 24),
zoom 0.85 and vertical field of view 50 degrees. In a match on PC recheck
the team light, the halo on snow, a crowded melee and the transition
between the 24 nearest light bodies and the distant cards.

## The drowned village

[Watch the film](../public/films/sabran-drowned-village.mp4), 443 frames at 24 fps with the
body people play. The scripts below make the cut before it, with the first body.

That cut runs for 461 frames at 24 fps. Each shot has its own packed Blender
scene and starts at frame zero. `scripts/sabran_cuts.py` sets the lengths,
board frames and cue boundaries. The shoot uses the shipped champion and
spell GLBs, including `sabran_shots.glb`, and the source dead in
`../siltwight-out/siltwight.glb`. Keep that folder beside the film folder.

Run from the worktree with Blender 4.2.23, Python 3.11 or later, NumPy,
OpenCV with EXR support, Pillow, DejaVu fonts and FFmpeg with libx264.

```sh
export SABRAN_FILM="$PWD/../sabran-cinema"
mkdir -p "$SABRAN_FILM"
export TMPDIR="$SABRAN_FILM" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=4
export PATH="/opt/blender/blender-4.2.23-linux-x64:$PATH"
shoot_sabran() {
  nice -n 10 taskset -c 4-7 blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/sabran_cinema.py -- "$@"
}
shoot_sabran build
shoot_sabran final --resume
nice -n 10 taskset -c 4-7 python3 scripts/sabran_edit.py final
```

Resume only unchanged shots. After a camera change, for example, run
`shoot_sabran build 12` and `shoot_sabran final 12`, then repeat the edit.
Cycles writes linear colour with mist depth in alpha. The edit adds fog,
glow and the name, mixes the stereo score from local cues and writes
`sabran.mp4`, `poster.png` and `board-final.jpg`.
