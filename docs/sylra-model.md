# Sylra's model

Sylra, Thornweaver, is the first roster champion with a body of her own:
`public/models/champions/sylra.glb` replaces the KayKit mage she borrowed
until now. The file carries her eight-piece mesh, her thorn staff and the
nine clips the renderer plays, and `src/render/champions/manifest.ts`
names them the way every other rigged champion is named.

## What ships

| In the file | What it is |
|---|---|
| `SylraRig` | The armature: eight bend helpers plus the 75 deform bones of a Rigify rig (spine, limbs, fingers, sixteen robe bones fanned round the hips, four hair locks). Control and mechanism bones stay in the source. |
| `Sylra_Hat`, `Sylra_Head`, `Sylra_Torso`, `Sylra_Skirt`, `Sylra_ArmLeft`, `Sylra_ArmRight`, `Sylra_LegLeft`, `Sylra_LegRight` | The body, skinned, one material (`Sylra_Body`, a 1024 base colour). |
| `Sylra_Staff` | The staff, a free node under the rig with its own material and texture. Every clip animates it: in the right hand for seven of them, dropped beside her in the death. |

| Clip | Length | Plays when |
|---|---|---|
| `Idle` | 4.0 s, loops | Standing: breath, a weight shift, the free hand and the cloth. |
| `Walk` | 0.83 s, loops, in place | Moving: the cane walk, authored at 1.33 s a cycle with short steps; the export lengthens the stride 1.75x and ships the cycle at 1.6x the pace, so at her height the feet plant at her move speed. |
| `Attack` | 1.54 s | An auto: a seed leaves the staff at 0.35 s into the swing. |
| `Cast_Q` | 2.0 s | Thorn Bolt: the staff thrusts forward, the bolt leaves its tip. |
| `Cast_W` | 2.0 s | Bramble Field: the staff plants, the free hand reaches the ground. |
| `Cast_E` | 2.0 s | Verdant Shell: the free hand raises the shell. |
| `Cast_R` | 3.33 s | Overgrowth: a long two-handed call. |
| `Hit` | 0.375 s | Recoil at frame two, then settle back into the stance. |
| `Death` | 3.0 s | The fall: knees, hips, shoulder, head, the staff released after frame 10. |

Sylra's `authoredTiming` manifest entry keeps spell gestures at their source
duration. Her attack scales with the simulation's windup so the seed releases
at the authored 0.35-second beat. Movement blends combat recovery back into
the walk. Other champions retain their existing timing windows.

The staff's animated `Sylra_Staff` node supplies the projectile origin, using
the local tip at `[0, 0.96, 0]`, instead of a fixed estimated muzzle.

## Attack and W effects

`public/models/effects/sylra_attack_seed.glb` contains the original thorn seed.
`sylra_bramble.glb` contains the 24 branching brambles, leaves, seeds, roots,
boundary, pollen and petal morph poses from Blender. Stems with the same
growth beat share five mesh groups to limit draw calls. `sylra_fx.ts` animates
growth at 24 fps and adds the game pulses and team-colored boundary.

The game activates W immediately, as before; the visible brambles grow with
the gesture. Simulation damage, targeting and duration are unchanged. Blender
compositor glow, ground mist and procedural bark shading are not reproduced
exactly by glTF materials.

## Q, E and R effects

The same export writes the other three spells, each from its own scene of
the source, and `sylra_fx.ts` plays them on the source's frame numbers:

- `sylra_thorn_bolt.glb`: the thorn projectile (the renderer lays it down
  the flight axis, like the seed) and the impact burst, twenty morph poses
  expanding from source frame 19 at chest height. The chain hop is the
  sim's second bolt and wears the same thorn.
- `sylra_verdant_shell.glb`: the shell at full formation (membrane, veins,
  leaves), its shard burst (poses from frame 72) and one burst thorn the
  runtime instances fourteen times. The shell is a shield body: the
  catalog's `shield` hooks build it when the cast lands, the renderer
  hangs it on whoever took the shield (`src/render/shield_holder.ts`
  reads the freshest shield status in reach), ticks it with the time left
  and ends it with the burst the frame the status leaves.
- `sylra_overgrowth.glb`: the telegraph (warning ring, the sap converging
  on the primal seed over the fuse) as the zone, then the eruption on the
  detonation: sixteen giant roots joined into three beats, nine poses each,
  the torn roots and glowing cracks, the pollen burst and the falling
  spores, sinking back from frame 80. It lives on `VfxSystem.timed`
  (`src/render/vfx/timed.ts`), the seam for authored geometry with a fixed
  life. The membrane's fresnel mix becomes an additive dome; trails and
  lights become the pooled rings, sparks and light pulses.

## Where it comes from

The source is `art_src/models_raw/forest_witch_cleanup/`, gitignored like
every raw generation: a Tripo model of the witch and a second one of her
staff, worked in Blender 5.2. The Blender file that matters is
`forest_witch_animations_completes.blend`; the ones beside it are the
stages that led to it (regrouped, rigged, first walk, first spell), kept
for going back.

Inside it the witch is regrouped from 116 Tripo fragments into eight
meshes, fitted with a Rigify rig, and animated action by action on the
control bones. Each spell and each lifecycle clip lives in its own scene
on its own copy of the rig, beside the studio lights, the camera and the
effect geometry of the reference renders (the `sylra_*.mp4` previews next to
the file). Scene names, actions, markers, asset labels, README notes and
current video captions are in English. The previous source is preserved in
`forest_witch_before_english_names.blend`. Technical Rigify bone identifiers
remain stable in the editable source.

## Exporting

```bash
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b \
  art_src/models_raw/forest_witch_cleanup/forest_witch_animations_completes.blend \
  --python scripts/export_sylra.py -- public/models/champions/sylra.glb
```

`scripts/export_sylra.py` does the whole assembly and refuses to finish
when a check fails:

- One export scene around the original rig, its meshes and its staff.
  Objects, meshes, materials, images and the deform bones take the English
  names above (`robe_avant` becomes `robe_front`, `meche` becomes `lock`).
- Each clip's action is pushed onto an NLA track, after the rig has taken
  the Rigify switches and the unkeyed control poses of the scene that
  authored it, so the exporter samples the clip the way its scene played
  it. The transfer check then plays every clip on both rigs and compares
  five joints on every frame; the export stops on any transfer gap.
- The walk's stride is lengthened before anything is sampled: the IK foot
  controls' forward travel is scaled 1.75x and their lift 1.25x, and the
  torso drops 3 cm so the unstretched legs still reach the ground at the
  extremes. Sylra stands 4.35 world units in the match, where the
  authored 0.19-unit steps read as a scramble.
- The staff is baked per frame into a free node (from the hand for seven
  clips, from the death scene's falling staff for the eighth) and rides
  the same track names, so the glTF exporter merges it into each clip.
- Textures are scaled to 1024 and written as JPEG. The report beside the
  GLB (`sylra.export.json`, not committed) records the planted walk speed
  and the staff tip at the Q release, which the manifest's `runSpeed` and
  `muzzle` are taken from.

`tests/champion_visuals.test.ts` reads the shipped file and fails when a
clip, a mesh or a bone the manifest names is not in it.

Export the effects against the same Blender source with
`--python scripts/export_sylra_effects.py`. Rebuild English preview videos
from the existing rendered frames with `scripts/translate_sylra_previews.py`.

`tests/sylra_integration.test.ts` loads the real shipped assets in Three.js:
Attack and W pose samples, attack release timing, distinct W action, moving
staff tip, recovery blending and growing effect morphs. Pose comparison allows
3 mm on the roughly one-metre source: decomposing Rigify's sheared matrices
into glTF translation/rotation/scale alone produces about 2.6 mm at W's feet.
The Blender rig-to-rig action transfer has zero joint error.

`node scripts/present_champion.mjs sylra <outDir>` casts the basic attack and
the four spells on the Star Orchard through `present.html` (the Vite client
running, the dev-server skill) and writes each at its fullest frame, a sheet
of every beat, and the kit as an animated WebP.


## Reproducing the shipped corrections

The Blender master was unavailable for this pass. From the repository
root, set `OUT` to an external output directory and use Python with NumPy.

```sh
git show 6e74d71c:public/models/champions/sylra.glb > "$OUT/sylra-source.glb"
python3 scripts/finish_casters.py "$OUT/sylra-source.glb" public/models/champions/sylra.glb
```

The script checks its input because the original indices and sampling
are part of the repair. A new Blender export needs the following changes
ported into the master before it replaces the shipped file.

Keep the cane at the right fingers. The attack tips it forward at 0.35 s.
The instant Q thrust, W plant and E shell lift reach their first poses at
frame two. R opens on that same beat and commits both hands at the zone's
1.25 s detonation. The attack and Q share the local staff tip and use
different loading estimates. Preserve the 4.57 unit reference stride
measured on the loaded toes, the fall's trailing legs and released cane,
the clearance under the brim and the original robe and hair curves.

The arm meshes include their sleeves. There is no separate bare arm
underneath. Retain the sleeve ownership correction and the eight bend
helpers at the elbows, wrists, knees and ankles. In quarter cuts through
the same material over every keyed frame the smallest remaining section
is 0.918 of bind area. The knee cuts on the leg meshes alone retain 0.924
and 0.926. Including the same side of the skirt increases bind girth from
1.76 to 3.13 on the left and from 1.75 to 2.72 on the right.

Keep one combined weight per joint at each sleeve vertex. Blender can
replace the first of two slots for the same bone with the smaller one,
leaving long spikes on the fallen arms.

### Cloth review

Retain the original panel motion. The leg triangles below bind height
0.45 meet the skirt in every clip, including the walk where the right
knee is visible through the opening. The overlap is hard to distinguish
at match pitch. On crossing skirt triangles the deepest sampled vertex
inside the leg is 0.150 world units in idle, 0.215 in walk and 0.227 in
the revised fall. These are local nearest surface depths, measured on
keyed frames. The fallen hem still reaches 0.937 below the floor at
frame 27. The floor hides the tip and shortens the visible train.

In the master, fold the falling hem along the ground and review local
panel weights at the knees. Keep the slit and exposed stride. Avoid
widening the skirt. The shaft previously crossed the skirt in the attack,
Q and fall. Its grip now follows the breathing hand, pivots back in the
Q recovery and falls clear of the brim and skirt.

Run `tests/caster_outline.test.ts`, `tests/caster_motion.test.ts`, `tests/caster_skin.test.ts`,
`tests/champion_launch.test.ts` and `tests/colossus_scale.test.ts`.

### The light body

On the dial's shadowless rungs she is drawn on `sylra_lite.glb`: eight skinned parts
collapsed one by one by `scripts/build_body_rungs.py`, the vertices two parts
share held in place, then joined into one mesh on the same skeleton, 20,213
triangles down to 7,595 and eight draws down to one (593 KB). They wear one
material, so the largest part draws the whole and the others step off the
camera's layer. The staff is
no part of the skin and stays as it is. The arms keep a larger share: with
less, an elbow fell under nine tenths of its section in the fall.
`tests/body_rungs.test.ts` holds the file to its body, and
`tests/caster_skin.test.ts` takes its joints and its ground through every clip:

```
blender -b --factory-startup --python scripts/build_body_rungs.py -- --only sylra --render
```

Rebuild it after any change to `sylra.glb`.

### Weight in the casts

The export flattens the rig. The arm roots, fingers, hair and staff are
siblings of the spine. Carry their original motion in the turned torso
frame. Solve both knees back to the original boots. The robe roots take
the hip displacement, with 28 percent of the lower link's displacement
one frame behind. Retain the panels' own rotations. Idle and Walk keep
the shipped shape at all eight headings.

| Gesture | Beat in seconds | Weight | Hip travel | Lean and turn in degrees | Travel in pixels |
| --- | ---: | --- | ---: | ---: | ---: |
| Attack | 0.35 | Draw back, then load the staff side | 0.204 | +6.8, +9.1 | 5.69 |
| Thorn Bolt | 0.083 | Drive the right shoulder and sink behind the thrust | 0.242 | +9.2, +11.2 | 7.00 |
| Bramble Field | 0.083 | Set the cane and fold over the support while the left hand opens | 0.171 | +6.1, -12.6 | 4.90 |
| Verdant Shell | 0.083 | Rock away from the cane under the raised palm | 0.170 | -5.9, -9.7 | 5.17 |
| Overgrowth | 1.25 | Open on frame two, gather and bow into the detonation | 0.285 | +11.7, -13.0 | 8.31 |

Positive lean is forward. Positive turn brings the staff shoulder forward.
Pixels are the median over eight headings at 900 px of the root mean
square travel of pelvis, head and both upper arm roots from ready.
The short calls continue to take weight after frame two. Keep the
staff tip estimates in the manifest in step with Attack and Thorn Bolt.
The staff stays at the fingers and clears the skirt and brim. The existing
knee overlap remains. The deepest sampled panel point in the five calls
is 0.169 units inside the left leg at Bramble Field frame 10.

Run `tests/sylra_weight.test.ts` too. The hand and head samples for
Attack and W in `tests/fixtures/sylra_clip_poses.json` come from
the revised file read back into Blender. Keep the original foot reference
and the 3 mm integration tolerance.
