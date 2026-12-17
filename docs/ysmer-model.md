# Ysmer's model

Ysmer, the Turnlamp, has a body of her own: `public/models/champions/ysmer.glb`
replaces the KayKit `mage.glb` she borrowed since her release. She is a hooded
lamplighter in a tattered violet coat, belts and a satchel across it, her face
under the hood. The Armory's lamplighter staff (`ysmer_lantern.glb`,
`scripts/build_armory.py`) stands in her right fist.

## What ships

| In the file | What it is |
|---|---|
| `YsmerRig` | The 41 bones of the generator's biped rig (`Root`, `Hip`, spine, neck, head, limbs with twist bones, `R_Hand` and `L_Hand`), the same names as Elowen's rig. |
| `Ysmer_Body` | The body, one skinned mesh of 26,000 triangles, one material (`Ysmer_Body`, a 1024 base colour as JPEG). |

She faces -Y in Blender (+Z once in glTF), stands 1.0 source metre to the top
of her hood with her feet on 0, and the file weighs about 1.8 MB.

| Clip | Length | Plays when |
|---|---|---|
| `Idle` | 15.3 s, repeats | Standing at ease: the free arm hangs against the coat, the right fist closed on the staff planted by her boot; she breathes and shifts her weight, looks aside. |
| `Walk` | 1.0 s, repeats, in place | Moving: one cycle of a quick stride, the coat swinging, the staff carried upright; made from the generated run (below). |
| `Attack` | 2.08 s | An auto: both arms rise overhead and bring the lantern down on the target; the bolt flies at the bottom of the swing, 1.25 s (`authoredTiming`), and the renderer scales the clip so that beat meets the windup. |
| `Cast` | 1.75 s | Every spell: the free hand gathers, then thrusts out and holds. |
| `Death` | 2.5 s | Struck, she staggers, then topples backward about her heels and lies still. |

## Where it comes from

The harness generated the raw file from her portrait (`public/portraits/ysmer.webp`),
redrawn as the whole character standing in a T pose: one mesh of about 1.5 million
faces, three 2048 textures (colour, normal, ORM), the rig facing +X, and five
clips named `<preset>_Armature` (idle, run, slash, cast_a_spell, defeat_02). The
raw files stay outside the repository, like every raw generation.

## Building it

```bash
blender -b --factory-startup --python scripts/build_ysmer_body.py -- \
  <raw ysmer.glb> public/models/champions/ysmer.glb [--blend art_src/ysmer/ysmer.blend]
```

The script builds the shipped file from the raw one and nothing else:

- keeps the rig and the body under their shipped names and drops the importer's
  helper shapes;
- collapses the body to 26,000 triangles with a decimate modifier applied ahead of
  the armature, so the bone weights carry over;
- turns rig and mesh a quarter turn to face -Y, applied to the rest pose, so every
  clip's bone-local keys stay valid;
- keeps the base colour only, scaled to 1024 and written as JPEG at quality 82, the
  look of the other made bodies;
- trims each clip to the frames of its gesture (the raw ones carry long rests), starts
  it at frame 0, stretches it a hair to a whole number of frames (the raw keys sit
  every 0.8 frame and the exporter samples whole ones) and names it as the manifest does;
- closes the run: the raw one holds almost two strides and does not end on its first
  pose, so the script cuts it at the frame nearest the first pose (one stride, 16
  frames) and spreads what is left over the cycle;
- puts the run in place: in the rig's space the hips lose the straight-line travel
  and their mean offset from the idle's hips, and keep their height, bob and sway;
- sets her stance on the idle: the raw idle holds both arms out from the coat, near the
  T pose the body was made in. At the idle's first frame each arm bone is aimed, parents
  first (`STANCE`): the left arm hangs close against the coat, the right upper arm
  down and a little out, the forearm and the fist forward at the elbow's height. Each
  bone's turn is then put before every key of the idle, so her breathing and weight
  shifts stay;
- carries the staff on the stride: the right shoulder and upper arm keep a fifth of the
  run's swing around the stance, and at every frame the forearm and fist are aimed as on
  the stance, so the staff stays upright while she leans and bobs over it;
- makes the run a stride, as Dain's (docs/dain-model.md, `scripts/own_body.py`): every
  bone drawn back toward her standing pose keeping 60% of its way, the cycle half as
  long again (24 frames), and its planted speed measured: 0.9 source metre a second;
- adds the fall to the death: the raw defeat is a stagger that stays standing, so from
  its 14th frame the root bone, which rests at the feet, tips her 84 degrees backward
  with an easing in like a fall over 20 frames, lifted 7 cm so the coat stays above
  the ground, and holds to frame 60;
- writes a summary under `art_src/ysmer/` (`ysmer.export.json`, gitignored): the clips and
  their lengths, the height on the idle's first frame, and the right hand on the
  attack's release frame.

## In the game

`src/render/champions/manifest.ts` gives her a height of 3.9 world units, beside Sylra
(her hat near 3.9) and Elowen (the halo at 4.2). The bolt flies from the `R_Hand` bone
wherever the swing holds it. The stride's planted speed is 3.5 world units a second at
her height (`runSpeed`), and she moves at 3.65, so the clip plays near its own pace and
her feet stay on their marks. (Until 2026-12-13 she travelled on the generated sprint,
2.45 source metres a second, and her feet glided at the renderer's slowest pace.) The staff is built at
her scale in world units (`STAFF_FOOT` and `STAFF_TOP` in `scripts/build_armory.py`, 4.53
world units long): its grip sits in her fist at the elbow's height on her stance, the
iron spike just above the ground, the crook and the caged lantern over her hood. The
manifest sets the grip in the middle of the fist (`pos`, from the build's summary at her
height: the hand bone marks the wrist) and turns the staff on its long axis (`rot`) so the
lantern hangs out at her side, clear of her face. The rest the game measures the staff's
turns from is the idle's first frame, her stance, so the staff stands upright there and
swings with her fist in the attack and the cast. It is built at a prop's weight: 2,046
triangles in four materials (the wood, iron, leather and cord one material whose colours
ride on the vertices, the bark's grain and the grip's cord painted there; the accent, the
glass and the flame each their own), where the first build drew 9,492 in nine.

`tests/champion_visuals.test.ts` holds her and the other made bodies (Korrath, Vesk,
Sylra, Elowen) on files of their own at a body's weight, with every clip the manifest
plays.

## The light rung

On a page drawing a match a few frames a second, once the quality dial has stepped down
to its shadowless rungs, the body is drawn on `ysmer_lite.glb`: the same mesh collapsed to
7,000 triangles by `scripts/build_body_rungs.py`, on the same skeleton, with no clip and
no image of its own (`src/render/champions/body_rung.ts` swaps only the geometry, so the
clips, the texture and the material stay this file's). `tests/body_rungs.test.ts` holds it
to the body: the same joints in the same order, the same attributes, the same bounds.
