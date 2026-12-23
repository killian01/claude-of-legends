# Sabran, the Graveknock

## Brief

A narrow, bowed column of tar under a broad hood, about seven heads tall.
Aim for 4.5 units standing, between Sylra (4.35) and Korrath (4.7).
Soot covers about 70%, silt brown and worn iron 25%, cold blue 5%.
Read the pale clay mask inside the hood, one eye and one lantern above it.
The right fist keeps the rigid Sounding Rod. The left joins for Q and R.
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
| Attack | 22 | 8, scaled to 0.35 s | Turn and pitch forward, sling the clod from the glass, range 5 |
| Knock, Knock_2, Knock_3 | 16 each | 2, on rise every 2 or 5 s | Upper body over uninterrupted feet, drop, stamp or twist the shoe 1.5 ahead |
| Cast_Q | 20 | 6 (0.25 s) | Fold over both hands, shoe starts a 7 unit crack that opens in 0.25 s |
| Cast_W | 18 | 2 | Rotate over the lead foot, level the glass, bolt travels 9 |
| Cast_E | 24 | 2 | Sink by the shoe, emerge from the exchanged wight's ground within 12 |
| Cast_R | 41.2 | 13.2 (0.55 s) | Gather from idle, hold overhead, drive down into a crouch and recover over 28 frames |
| Hit | 10 | 2 | Recoil at damage, catch weight on rod |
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
source paint. The new legs, shoulder gussets and articulated gloves use a
strip at the foot of the same atlas. Only the clear side supplies each
mirrored pair. The rest stance faces Blender -Y and glTF +Z.

Set `OUT` to an external build folder and `ART` to
`$OUT/art_src/sabran`. Put `sabran.webp`, `sabran_reference.png`,
`sabran_static.glb` and `sabran.glb` there. Blender 4.2 LTS runs the
geometry scripts. Host Python uses NumPy and Pillow. Use Node 22 for the tests.

```sh
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/sabran_source.py -- "$ART"
python3 scripts/sabran_parts.py "$ART"
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/build_sabran_body.py -- "$OUT" mesh
```

Look at the bare body with `scripts/body_stills.py`. Repeat the last command
with each of `rig`, `skin`, `motion`, `rod`, `cloth`, `export` in order,
reviewing the result of each. The actions live on separate muted NLA tracks.
R uses four IK samples per frame on the lift, eight on the plunge and
two as the knees straighten during recovery. W and E have
twelve steps in the first frame to keep the glass on its arc and start
the shoe at rest. The exporter restores the authored timestamps for these
samples, including the fractional frame on R. Use the GLB to review time.
The checker reads the exported file back. Each export retains the pre-pack
file in `$OUT/dense`. Use the same Blender flags for the following checks.

```sh
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT"
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" views
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" cloth
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" rod
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" cloth
python3 scripts/sabran_outline.py "$OUT" rod cloth 7.30
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/sabran_shots.py -- "$OUT"
```

Copy the two body files into `public/models/champions` and the shots into
`public/models/effects` after review. Run
`BODY_BASELINE="$OUT/dense" pnpm vitest run tests/body_packing.test.ts -t sabran`
against these copies. The gallery, real-time match and presentation page
need a PC. No browser map on the shared machine.

## What to check on a rebuild

* The shell has 20,770 triangles. Including eye, clasp and 4,950 triangles
  of rod, tags and glass gives 25,828. One 1024 square opaque JPEG uses
  556,438 bytes. The staff shares a separate 512 square JPEG of 114,675
  bytes between the oak, iron and glass. Both images survive packing intact.
  Vertex paint separates the cool right sleeve from the warm left sleeve
  on the shared UVs. The plates and torn hems catch scattered ochre.
  The light geometry has 7,930 triangles. It replaces only Sexton. Give the
  cape and long coat points enough edges to follow the bent knee, and keep
  the heel on the full mesh's support surface as the foot rolls in Death.
* There are 61 bones, 26 mirrored pairs, up to four normalized weights.
  The 120 stress sections span 97.90 to 100.12 percent of bind area.
  Across 393 poses per mesh, 9,432 cuts span 92.31 to 100.34 percent
  on full and 92.41 to 100.82 percent on light. The narrowest is the
  right forearm at 48 percent on the third Knock at frame 1.
* The free panel test includes triangles with all three dominant owners
  among Coat, Pleat and Rags on a side, or among the three Drape and
  Fringe chains. It excludes attachment seams with mixed ownership.
  Both legs are tested against each panel, with no triangle pairs touching.
  Test each Knock against all 24 phases of Walk as well. The light cape
  originally crossed at Walk frame 7 on the third Knock. All 1,224
  independent cape and leg combinations now clear on each mesh.
* A before and after outline compares the same rig and carry with and
  without delayed cloth. Maximum area and width changes across eight
  facings are 1.66 and 3.48 percent at rest, 2.06 and 4.64 percent in
  stride. Whole poses and crossfades still need visual review on a PC.
* At height 4.65 the fitted scale is 4.64753. Idle hood height is 4.497,
  staff top 5.009. With a 900 pixel viewport at the centered match camera,
  the skinned silhouette is about 67 pixels against Sylra's 65 and
  Korrath's 75. The whole carry spans 74. The planted ankles are 0.818
  apart against the simulation diameter of 1.2. The staff reaches 3.285
  horizontally in Attack against range 5. It is the clod that hits.
* Both rungs give a planted speed of 3.65 within 0.003. At six samples
  per frame, worst foot drift is 0.00106 world units and the lowest
  soles are above zero at frames 11.5 and 23.5. The shoe plants through
  frame 7 of the 24 frame stride. Longitudinal slip is 0.0018 or less.
  Sample the actual iron between keys. A small arc in the return used to
  go through the floor. Attack now clears by at least 0.0199 units.
* The shaft is a rigid child of the right palm, 1.096 source units long.
  Right palm, fingers and tips contact on 393 samples. The left joins on 71
  fully braced samples of Q and R. The end of the cage is above the glass.
  Measure the exit independently at Rod local (0, 0.345, 0). GraveGlass
  has its own origin there. W and Attack first draws agree with that point
  within 0.000001 over four facings, moving, turning, on a hill and on a
  simultaneous note. Test the glass again after changing the grip.
* R uses the ordinary 0.08 s fade. The left hand closes on frame 3.
  The raised wrists reach 4.96 and 5.03 units. The shoe holds at 4.77
  from frame 8 to 10.2, then plants on frame 13.2. The hips fall 0.68
  units into the strike. The mantle flies back and the hems spread,
  peaking three frames after impact. At 576 Hz both soles stay above
  ground with ankle drift below 0.0007 world units. The first Knock lifts the shoe
  to 0.984 units. The tag ring swings about its own pin.
* The exposed oak is roughly 14 mm in radius in source coordinates.
  Between the iron bands at the grip it narrows to 11.5 mm. A chain of
  22 links circles the top. Seven chains of three to seven links carry
  the name tags. The grip, shoe tip and glass origin stay on axis.

## Weight and presentation

| Export | Bytes | Gzip | JSON | Tracks | JPEG bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense | 3622556 | 1753755 | 516328 | 2196 | 671113 |
| Packed | 2729556 | 1514239 | 192900 | 757 | 671113 |
| Light, both | 585692 | 197429 | 15720 | 0 | 0 |

Maximum scaled matrix difference was 0.00000402 at 60 Hz including last
keys and the three fades. The shot file adds 34,564 bytes when enabled.
The walking cage tips inward on the plant and forward on the return.
The plate anchor is 7.30. At the centered match camera, the lowest safe
anchor over the entire walking loop is 6.836 at 900 high and 7.154 at 390
high. Idle needs 6.854 and 7.172. The test samples the actual iron at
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
1.47 units forward, 0.20 to the side. The zone can be displaced by terrain.
The first visible climb needs to follow the same 83 ms clock in the wight
renderer. There is no advance notice of a new scar. A live cast before its
beat has priority. The instant exchange already changes the location before
the gesture plays. E sinks and surfaces relative to the rendered root. To
show both ends in a match, the swap effect must keep a separate origin.
Only the descent between frames 2 and 17 intentionally crosses the floor.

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
