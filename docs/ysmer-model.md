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
| Hung Lantern | Sink, then step in and hang the lantern high at arm's length, the free hand low over the ground it lights | Instant pool up to 3 away, frame 2 of 20. A recast returns her within 5 |
| Changeling Spark | Turn over the lead boot and carry the crook out ahead, the staff's foot swung in | Instant spark at 20, frame 2 of 17. Trade on champion impact |
| In My Stead | Crouch over the staff on the trade, then step up with both arms thrown high | Instant trade within 11, frame 2 of 22 |
| Idle | Breathe behind the upright staff, the lantern swaying 5 degrees | 2 second loop |
| Walk | The staff is set down with the left boot, stays put for as long as it stands, then swings ahead 0.15 off the ground. The free arm swings the other way | 20 frames at 3.65 units per second |
| Hit | Recoil away from the blow | 0.35 |
| Death | The knees give by 0.2, the chest folds over them, then she goes down flat, one arm along her, the staff and the lantern on the floor | 0.55 |

Keys are sampled at 24 fps. Each instant gesture reaches its pose within
0.083 seconds. The pool, return and trade keep their world positions.

## In My Stead

`scripts/build_ysmer_stead.py` builds `public/models/effects/ysmer_stead.glb` (about 20,400
triangles, 2.1 MB, six meshes, three painted pictures) from nothing.
`src/render/vfx/ysmer_stead.ts` plays it when the trade is told, once at each end:

- the gather: six wrung bars of iron tear up out of the ground still hot and lean together
  under a brass crown, shut within 170 ms;
- the release: a lamp flame stands through the lantern, blue at its foot and gold above,
  while two ribbons cross between the spots, the warm one her way, the cool one theirs;
- the hit: the lantern falls open like a flower and throws its glass. Hers and a friend's
  open at once. A foe's burns cold, its flame over the captive's head so the body inside
  is seen, and stays shut while the root holds, so a root cut
  short opens it early, and so does its death or a push off the spot;
- what is left: the iron sinks back into the ground, the light of its six windows on the paving, for 3.8 s, and motes out of it.

The cage stands 1.9 out and 7.4 up round a body of 3.9. The fire is drawn with `coverFire`,
its picture sliding up through it. A foe's fire is the same shapes with the red and the blue
of their paint changed over. `tests/ysmer_stead.test.ts` holds the file, the beats and the
hold to the sim's. Until the file is in, the plain thread of a trade is drawn. The stage
gives the spell the foe or the friend it needs:

    node scripts/present_champion.mjs ysmer <dir> --keys R --with R=foe,5.2,-6.5,near,1 \
        --near -0.4,2.6,8.6,1.4 --size 1280x720 --keep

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

## The lantern

The lantern and its chain are cut off the staff (`scripts/ysmer_held.py`, `hang`) and
ride a bone of their own, `Lamp`, at the crook's hook. `swing` gives it its motion in
every clip: a damped pendulum driven by where the hook goes, under 20 degrees from
hanging straight, closed on the walk's loop and back at rest at the end of each gesture.
Once she is down it lies over on the floor, away from her. The manifest mounts it as a
second prop on the node `Lantern`. Measured by `tests/ysmer_motion.test.ts` (it hangs,
its hook never leaves the crook, the staff's foot stays put on the walk) and by
`scripts/check_ranged_grips.py` (it never touches her).

The waist was open between the belt, the satchel and the coat: `ysmer_coat.line` closes
it with a dark lining. The torn flaps over the thighs lie on them (`press`), and the lower
half of the front panels falls straighter than it was modelled (`PLUMB`).

## The coat, the feet and the hands

The coat hangs on fourteen bones of its own (`scripts/ysmer_coat.py`): six chains of two
links round the belt. Each frame a chain swings out just enough for the legs behind
it, trails the hips, and lies on the floor when she is down. Its weights come from
place alone, so pieces that touch never part. Never give it back to the shins.

Each foot has its own beats (`FEET`): the left one steps into every gesture, and the
lowest point of each sole takes the floor. The staff hand is raised whenever the
staff's foot would enter the ground. The gloves, the cuffs and the hood's edge are
painted pale leather by the builder (`accent`) so that the gestures read from afar.
`tests/ysmer_look.test.ts` holds a measure of each.

`ysmer.glb` carries the staff itself, as the node `Staff` on `R_Hand`
(`scripts/ysmer_held.py`). The game takes that node as the manifest's prop (`node`)
and does not fetch `ysmer_lantern.glb`, which stays the Armory's build that the body is
made with: rebuild the body after the staff. A seventh chain (`CoatF1`, `CoatF2`)
carries the tab between the legs, the top of the skirt is tucked under the belt, and
the satchel and the jacket's hem follow the hips.

The idle palm pitches -2 degrees and banks 3, with the crook turned
-2.0 radians around the shaft before those turns. The manifest's mount and
the triangle checker carry the same three numbers. After changing a palm,
also run the triangle check on both bodies and the mirrored grip and launch
tests.

```bash
blender -b --factory-startup --python-exit-code 1 -P scripts/check_ranged_grips.py
```
