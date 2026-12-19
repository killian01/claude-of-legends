# Dain's model

Dain, Emberfist, has a body of his own: `public/models/champions/dain.glb`
replaces the KayKit `barbarian.glb` he borrowed since his release. He is a bald,
bare-chested brawler with a long braided beard, ember cracks running through the
skin of his chest and arms, his forearms wrapped and his fists burning, a worked
belt and loincloth over dark trousers and plated boots. He holds nothing: his
fists are his weapons.

## What ships

| In the file | What it is |
|---|---|
| `DainRig` | The 41 bones of the generator's biped rig (`Root`, `Hip`, spine, neck, head, limbs with twist bones, `R_Hand` and `L_Hand`), the same names as Ysmer's and Elowen's, and four finger bones the build adds (`R_Hand_Finger1`, `R_Hand_Finger2` and the left pair) that close his fists. |
| `Dain_Body` | The body, one skinned mesh of 26,000 triangles, one material (`Dain_Body`, a 1024 base colour as JPEG). |

He faces -Y in Blender (+Z once in glTF), stands 0.975 source metre to the
crown of his head with his feet on 0, and the file weighs about 1.7 MB.

| Clip | Length | Plays when |
|---|---|---|
| `Idle` | 15.3 s, repeats | Standing in his guard: the right fist forward at the chest, the left up by the chin, the chest leaning in and the chin tucked; he breathes, rolls his shoulders and looks about over it. |
| `Walk` | 0.96 s, repeats, in place | Moving: one cycle of a heavy, purposeful stride, his arms held near the guard, the fists higher than a free swing. |
| `Attack` | 1.42 s | An auto: a jab from the guard, then a cross; the jab is at full reach 0.42 s in (`authoredTiming`), and the renderer scales the clip so that beat meets the windup. |
| `Cast` | 1.67 s | Every spell: the fists drawn back, then both driven forward and held. |
| `Death` | 2.5 s | Struck, he reels, his knees go, and he falls on his side. |

## Where it comes from

The harness generated the raw file from his portrait (`public/portraits/dain.webp`),
redrawn as the whole character standing in a T pose: one mesh of about 1.5 million
faces, three 2048 textures (colour, normal, ORM), the rig facing +X, and five clips
named `<preset>_Armature` (idle, run, box_01, cast_a_spell, fall). The raw files
stay outside the repository, like every raw generation.

## Building it

```bash
blender -b --factory-startup --python scripts/build_dain_body.py -- \
  <raw dain.glb> public/models/champions/dain.glb [--blend art_src/dain/dain.blend]
```

The steps live in `scripts/own_body.py`, shared with the bodies after his. The
script builds the shipped file from the raw one and nothing else:

- keeps the rig and the body under their shipped names and drops the importer's
  helper shapes;
- collapses the body to 26,000 triangles ahead of the armature, so the weights carry over;
- turns rig and mesh a quarter turn to face -Y, applied to the rest pose;
- keeps the base colour only, at 1024, as JPEG at quality 82;
- trims each clip to its gesture, starts it at frame 0 on a whole number of frames,
  and names it as the manifest does;
- starts the attack and the cast where the idle stands: the raw cast begins a stride
  forward and aside, so its hips are shifted horizontally to the idle's (their height kept);
- makes the stride. The raw run is a sprint whose planted foot travels 2.46 source
  metres a second, about ten world units at his height, close to three times his
  move speed: played at the renderer's slowest pace it would still slide. So the run
  is closed into one cycle and put in place (as Ysmer's), then every bone is drawn
  back toward his standing pose, keeping 60% of its way (the thighs swing less, the
  knees fold less, the arms pump less, the lean straightens, together), and the
  cycle is played half as long again (23 frames). The script then measures it:
  over one cycle, a foot counts as planted while it lies within 1.2 cm of its
  lowest, and its speed backward under the hips while planted is the speed the
  body must cross the ground at. It is 0.895 source metre a second.
- closes his fists. The generated rig ends at the wrist, so the hands stood open in
  every clip. Each hand's axis is read from the mesh (the importer guesses a leaf
  bone's direction), two finger bones are added along it, at the knuckles (4.5 cm from
  the wrist) and halfway down the fingers (7.2 cm), and the fingers' share of the
  hand's weights moves onto them, ramping in over a centimetre and a half so the
  skin bends smoothly. Each joint is curled into the palm (115 and 120 degrees;
  the palms face down in the generator's T pose) and keyed so in every clip;
- sets his stance on the idle (`own_body.settle`): the arms, the chest and the head
  are aimed into a brawler's high guard on the idle's first frame, and the turn
  each bone took there is put before every key of the bone, so the raw idle's
  breathing and looks about play on over the guard. On the stride the arms keep a
  quarter of what the damped run keeps of their swing around the guard (`own_body.carry`): he walks with his
  fists up. The legs are not touched, so the stride plants as before. The spell
  gestures start from the idle's first frame, so they open from the guard too;
- writes a summary under `art_src/dain/` (`dain.export.json`, gitignored): the clips
  and their lengths, the height, both hands on the attack's release frame, and the
  stride's planted speed.

## In the game

`src/render/champions/manifest.ts` gives him a height of 4.1 world units (about 4.2
units a source metre, the made bodies' scale), broader than Sylra and Elowen beside
him. The stride's planted speed at that height is 3.76 world units a second
(`runSpeed`), and he moves at 3.75: at his plain speed the clip plays at its own
pace, and the renderer's stretch (0.55 to 1.9 of it) covers him slowed and hasted.

The skins' body colours do not tint him and their accent no longer lights his fists
(the pack body's arms carried it; the made bodies keep their painted look);
the team ring at his feet still tells the sides apart.

`tests/champion_visuals.test.ts` holds him and the other made bodies on files of
their own at a body's weight, with every clip the manifest plays.

## Emberfall

His ultimate has a gesture and a shape of its own. `Cast_R` is authored on his rig by
`scripts/build_dain_body.py` (`own_body.gesture`, which aims bones at world directions
from the idle's first pose): both fists swept up to the sky as the comet is called,
held over the fuse, the right one driven down at 1.25 s as it lands at 1.3 s.
`scripts/build_dain_effects.py` builds `public/models/effects/dain_emberfall.glb` from
nothing, in world units at the sim's radius (6, the stunning heart 2.2): the comet
(a basalt boulder split by molten seams, with an additive fire teardrop along its
tail), and the eruption (a broken crater lip, two crowns of spikes rising through nine
poses inner first, a fire column through eleven, forty shards thrown through twenty).
`src/render/vfx/dain_fx.ts` plays them over the catalog's flash, waves, scorch and
shake; `tests/dain_effects.test.ts` holds the file to the runtime.

## Blazing Jab

`Cast_Q`, authored the same way: the right fist cocked by the head (frame 2) and thrown
straight out at shoulder height by frame 5 (0.21 s), held at full reach to frame 13
while the dash runs (at most 0.39 s: 7 at 18 a second) and as the bell bursts where he
stops, back to the guard by frame 21. The chest leans only a little into the blow and
the head is aimed up on its own, so the face reads behind the fist.
The rig has no finger bones, so the hand stays open; the fire round it hides that.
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

## The light rung

On a page drawing a match a few frames a second, once the quality dial has stepped down
to its shadowless rungs, the body is drawn on `dain_lite.glb`: the same mesh collapsed to
7,000 triangles by `scripts/build_body_rungs.py`, on the same skeleton, with no clip and
no image of its own (`src/render/champions/body_rung.ts` swaps only the geometry, so the
clips, the texture and the material stay this file's). `tests/body_rungs.test.ts` holds it
to the body: the same joints in the same order, the same attributes, the same bounds.

## What is still to come

W and E still share the one cast and the shapes the pack body cast; a gesture and a
shape built in Blender for each is next (docs/design/own-bodies.md).
