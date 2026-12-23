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
| Cast_R | 30 | 2 | Heave high with both hands, drive down into a crouch, ring centred on caster for the six rises |
| Hit | 10 | 2 | Recoil at damage, catch weight on rod |
| Death | 32 | 32 | Knees give way on death, settle on the back, rod to the right |

Full including staff 16000 to 26000 triangles, 1024 JPEG, 1 to 6 MB.
Rod up to 2500 triangles and five primitives, 512 maximum texture.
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
The checker reads the exported file back. Each export retains the pre-pack
file in `$OUT/dense`. Use the same Blender flags for the following checks.

```sh
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT"
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" views
blender -b -t 3 --factory-startup -P scripts/sabran_sheet.py -- "$OUT" cloth
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" rod
blender -b -t 3 --factory-startup -P scripts/sabran_outline.py -- "$OUT" cloth
python3 scripts/sabran_outline.py "$OUT" rod cloth 6.72
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/sabran_shots.py -- "$OUT"
```

Copy the two body files into `public/models/champions` and the shots into
`public/models/effects` after review. Run
`BODY_BASELINE="$OUT/dense" pnpm vitest run tests/body_packing.test.ts -t sabran`
against these copies. The gallery, real-time match and presentation page
need a PC. No browser map on the shared machine.

## What to check on a rebuild

* The shell has 22,450 triangles. Including eye, clasp and 2,212 triangles
  of rod, tags and glass gives 24,770. One 1024 square opaque JPEG uses
  317,465 bytes. The atlas is identical before and after the packing step.
  The light geometry has 7,930 triangles. It replaces only Sexton. Give the
  cape and long coat points enough edges to follow the bent knee, and keep
  the heel on the full mesh's support surface as the foot rolls in Death.
* There are 61 bones, 26 mirrored pairs, up to four normalized weights.
  The 120 stress sections span 97.92 to 100.07 percent of bind area.
  Across 312 poses per mesh, 7,488 cuts span 92.62 to 100.13 percent
  on full and 92.74 to 100.83 percent on light. The narrowest is the
  right forearm at 48 percent on Death frame 25.
* The free panel test includes triangles with all three dominant owners
  among Coat, Pleat and Rags on a side, or among the three Drape and
  Fringe chains. It excludes attachment seams with mixed ownership.
  Both legs are tested against each panel, with no triangle pairs touching.
  Test each Knock against all 24 phases of Walk as well. The light cape
  originally crossed at Walk frame 7 on the third Knock. All 1,224
  independent cape and leg combinations now clear on each mesh.
* A before and after outline compares the same rig and carry with and
  without delayed cloth. Maximum area and width changes across eight
  facings are 1.71 and 3.50 percent at rest, 2.00 and 4.64 percent in
  stride. Whole poses and crossfades still need visual review on a PC.
* At height 4.65 the fitted scale is 4.64753. Idle hood height is 4.503,
  staff top 5.007. With a 900 pixel viewport at the centered match camera,
  the skinned silhouette is about 67 pixels against Sylra's 65 and
  Korrath's 75. The whole carry spans 73. The planted ankles are 0.818
  apart against the simulation diameter of 1.2. The staff reaches 3.251
  horizontally in Attack against range 5. It is the clod that hits.
* Both rungs give a planted speed of 3.65 within 0.003. At six samples
  per frame, worst foot drift is 0.00106 world units and the lowest
  soles are above zero at frames 11.5 and 23.5. The shoe plants through
  frame 7 of the 24 frame stride. Longitudinal slip is 0.0071 or less.
  Sample the actual iron between keys. A small arc in the return used to
  go through the floor. Attack now clears by at least 0.0199 units.
* The shaft is a rigid child of the right palm, 1.096 source units long.
  Right palm, fingers and tips contact on 312 frames. The left joins on 27
  fully braced frames of Q and R. The end of the cage is above the glass.
  Measure the exit independently at Rod local (0, 0.345, 0). GraveGlass
  has its own origin there. W and Attack first draws agree with that point
  within 0.000001 over four facings, moving, turning, on a hill and on a
  simultaneous note. Test the glass again after changing the grip.

## Weight and presentation

| Export | Bytes | Gzip | JSON | Tracks | JPEG bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense | 2833368 | 1263661 | 514888 | 2196 | 317465 |
| Packed | 2052676 | 1064414 | 190368 | 751 | 317465 |
| Light, both | 516404 | 192988 | 15560 | 0 | 0 |

Maximum scaled matrix difference was 0.000000865 at 60 Hz including last
keys and the three fades. The shot file adds 34,564 bytes when enabled.
The portrait at zoom 0.75 occupies x 38 to 204 and y 21 to 386 in 300 by
400. The raised pick camera puts the top of the cage 29 pixels inside a
600 square preview at the high key of R. The plate at 6.72 can obscure
the cage turning away. In a centered projection at 900 pixels high,
the bottom of the main strip crosses by up to 0.15 pixels in Idle and
6.52 in mid Walk. At 390 high those figures are 1.96 and 4.72.
Keeping the bar close when the rod points toward the viewer leaves this
tradeoff. Check these crossings on the PC with the real materials.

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
