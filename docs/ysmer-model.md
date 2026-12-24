# Ysmer's model

Ysmer, the Turnlamp, has a body of her own: `public/models/champions/ysmer.glb`
replaces the KayKit `mage.glb` she borrowed since her release. She is a hooded
lamplighter in a tattered violet coat, belts and a satchel across it, her face
under the hood. The Armory's lamplighter staff (`ysmer_lantern.glb`,
`scripts/build_armory.py`) stands in her right fist: its bark, worn iron, waxed cord
and lit panes are baked on one 512 picture by `scripts/armory_paint.py`, and the panes are
drawn unlit so they glow whatever the light.

## Match beats

The right hand closes around the staff. All three shots leave that palm.
The game moves her through each trade. Neither trade has a travel interval.

| Clip | Weight and delivery | Seconds |
| --- | --- | --- |
| Attack | Draw the staff back, step into the right shoulder and thrust a bead at the target | Frame 8 of 18, scaled to 0.35 at base speed |
| Wick Shot | Bend forward and spear the wick down the aim line | Instant bolt at 22, frame 2 of 14 |
| Hung Lantern | Rise and open the left palm under the lantern | Instant pool up to 3 away, frame 2 of 20. A recast returns her within 5 |
| Changeling Spark | Turn across the lead boot, sweep the staff out and hook it back | Instant spark at 20, frame 2 of 17. Trade on champion impact |
| In My Stead | Raise the crook, fold the other hand to the chest and sink into the arrival | Instant trade within 11, frame 2 of 22 |
| Idle | Breathe behind the upright lantern | 2 second loop |
| Walk | Swing the free arm opposite the planted boot, the staff hand a shorter way against it | 20 frames at 3.65 units per second |
| Hit | Recoil away from the blow | 0.35 |
| Death | Sink onto the knees, lower the shaft and bow over it | 0.55 |

Keys are sampled at 24 fps. Each instant gesture reaches its pose within
0.083 seconds. The pool, return and trade keep their world positions.

## Body and rebuild

The 26,000 triangles, base colour and UVs come from the hooded biped
made from her portrait. The rest mesh faces -Y in Blender, +Z in the
game. The paired pivots sit down the sleeve and boot centres. The
cuffs used to blend across the elbow, the hanging cloth down the
middle across both legs. Keep the elbow blend inside the fold, leave
the centre strip with the coat and put the low hem on the boots.
Three added joints wrap the right fingers about the staff, and three more
let the free hand hang half closed. The
shaft centre is 60 mm along the palm, at the same place as the exit.
Read the hand relative to the visual root before extracting rotation.

Use Blender 4.2.23. Start with the uncurled export. The original
generation is off tree. The builder still accepts that high resolution
rig for a fresh reduction. To reproduce the shipped pair use the
following commands with an output directory in OUT.

```bash
git show e3700247:public/models/champions/ysmer.glb > "$OUT/ysmer-source.glb"
blender -b --factory-startup --python-exit-code 1 -P scripts/build_ysmer_body.py -- \
  "$OUT/ysmer-source.glb" public/models/champions/ysmer.glb
blender -b --factory-startup --python-exit-code 1 -P scripts/build_body_rungs.py -- --only ysmer
blender -b --factory-startup --python-exit-code 1 -P scripts/check_ysmer.py
```

The light mesh needs the folds protected during collapse and their
weights fitted again afterwards. The checker swaps only the mesh,
keeps the original skin order and cuts each link at three stations
on every keyed frame. The middle 32 mm of coat spanning both thighs
is excluded from their sections.

The minimum area across the clips is 93 percent on the full mesh and 92
percent on the light one. The lowest sole stays between 0.004 and 0.013
world units above ground. The hood stands at 3.9 and the bar at 5.94.

She stands with the staff planted by her boot, within 4 degrees of upright,
the lantern hung outward at her shoulder's height so it clears the hood
without the shaft leaning, and the crook stays under her health plate.
Both elbows stay near the ribs (`POLE`: the direction each one points).
On the walk the staff hand travels 11 percent of her height and the free
hand 19. The free sleeve's ragged cuff brushes the coat and the satchel, by
70 of its 1,447 triangles at most; the hand and the upper arm never do.
Do not clear that cuff by moving the arm out: it stood out like a wing.

The idle palm pitches -2 degrees and banks 3, with the crook turned
-2.0 radians around the shaft before those turns. The manifest's mount and
the triangle checker carry the same three numbers. After changing a palm,
also run the triangle check on both bodies and the mirrored grip and launch
tests.

```bash
blender -b --factory-startup --python-exit-code 1 -P scripts/check_ranged_grips.py
```
