# Ysmer's model

Ysmer, the Turnlamp, has a body of her own: `public/models/champions/ysmer.glb`
replaces the KayKit `mage.glb` she borrowed since her release. She is a hooded
lamplighter in a tattered violet coat, belts and a satchel across it, her face
under the hood. The Armory's lamp pole (`ysmer_lantern.glb`,
`scripts/build_armory.py`) rides her right hand as before.

## What ships

| In the file | What it is |
|---|---|
| `YsmerRig` | The 41 bones of the generator's biped rig (`Root`, `Hip`, spine, neck, head, limbs with twist bones, `R_Hand` and `L_Hand`), the same names as Elowen's rig. |
| `Ysmer_Body` | The body, one skinned mesh of 26,000 triangles, one material (`Ysmer_Body`, a 1024 base colour as JPEG). |

She faces -Y in Blender (+Z once in glTF), stands 1.0 source metre to the top
of her hood with her feet on 0, and the file weighs about 1.8 MB.

| Clip | Length | Plays when |
|---|---|---|
| `Idle` | 15.3 s, repeats | Standing: she breathes and shifts her weight, looks aside. |
| `Run` | 0.67 s, repeats, in place | Moving: one stride of a long run, the coat swinging; the hips keep their bob and sway, the travel is taken out. |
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
wherever the swing holds it. The run's stride covers 2.45 source metres a second, 9.5
world units at her height, so the renderer plays it at its slowest pace and the feet
glide a little at her move speed. The lamp pole was drawn for the pack body; it is
built half as large again since (`LANTERN_SCALE` in `scripts/build_armory.py`), 3.19
world units, so it stands over her shoulder.

`tests/champion_visuals.test.ts` holds her and the other made bodies (Korrath, Vesk,
Sylra, Elowen) on files of their own at a body's weight, with every clip the manifest
plays.
