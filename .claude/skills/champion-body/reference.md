# Reference: commands, budgets, the manifest, the tests

Paths are from the repository root. Raw sources live under `art_src/`, which is not in
git: builds read their raw input from there and never call a generator themselves.

## Budgets

| What | Budget |
|---|---|
| A made body, full | 16,000 to 26,000 triangles, one skinned mesh or a few named ones |
| Its base colour | one 1024 JPEG; a weapon's, 512 |
| Its file | over 1 MB and under 6 MB |
| Its light rung | at most 8,000 triangles and half the full body, under 600,000 bytes, no images, no animations |
| A held prop | at most 2,500 triangles, at most 5 primitives, under 1 MB, every node at identity |
| A painted roster body | under 8,000 triangles, 100 KB to 1 MB |
| Bones per vertex | 4 |
| Clip rate | 24 frames a second, whole frames |
| Tracks | none at rest, none for a bone no clip moves (`tests/body_packing.test.ts`) |
| Pictures in the file | only what the game draws, each once; sized to the largest view |

In Blender a body faces -Y, which is +Z in the game, and stands with its feet at 0.

Stature. The made bodies stand at about 4.2 world units for a source metre: a grown
champion near 4, the tallest a little over. The roster's heights are in the manifest;
read them before writing a new one. A body borrowed from a pack stood near 2: that
number says nothing about the body that replaces it.

## Stage by stage

### Generation

- The first step of the textured workflow is in `docs/design/own-bodies.md`: a rigged
  biped is asked from `public/portraits/<id>.webp`, redrawn first as a full body in a T
  pose. A body that is not a biped is asked without a rig and rigged in Blender.
- A raw generated biped: one mesh of about 1.5 million faces, three 2048 textures, a
  41-bone rig facing +X that ends at the wrist, clips named `<preset>_Armature`.
- The generator's interface as the game itself uses it: `server/generation/tripo.ts`.
  The cost of each step: `docs/design/generation-costs.md`.
- Ashvyn's route (`docs/ashvyn/model.md`): a three-view turnaround, the body generated
  from the three views, each weapon from one picture, the downloads kept as
  `art_src/ashvyn/ashvyn-tripo.glb`, `bow-tripo.glb`, `arrow-tripo.glb`.

### What the generator documents (read on 2026-12-20, recheck before relying on it)

- A rig check is free and says whether a mesh can be rigged and as what kind of body.
- Rig versions: the first one is the default and rigs bipeds only; a later one is for
  creatures; the newest is the one recommended for bipeds and can name its bones in
  several standard conventions. A preset clip needs the rig version it was made for.
- Animation is the retargeting of preset clips onto a rig the generator made, up to five
  a request, with an in-place switch. There is no upload of a motion of your own, and a
  rig edited in Blender has to be sent back before it can take a preset.
- Nothing lets you place a joint, edit a weight, add a bone of your own (a socket, a
  cloth chain) or cap the bones per vertex: all of that is Blender work.
- The export's facing is a setting whose default is +X, and setting it before texturing
  or rigging can return a wrongly turned file with the task marked done. Size is not
  in metres unless asked.
- Outputs expire after a few days: download at once.

### What the format fixes

- glTF: +Y up, the front faces +Z, lengths in metres, triangles only.
- One set of four bones per vertex is all the game's loader reads: a fifth is dropped.
- Every joint of a skin shares one ancestor: one root.
- Blender exports each NLA track as one clip, and only deforming bones when asked:
  helper and control bones stay out of the shipped file.

### Blender

Run headless: `blender -b --factory-startup --python <script> -- <args>`. A script that
must fail the command on an error adds `--python-exit-code 1`.

A body on the generator's rig, `scripts/build_<id>_body.py` over `scripts/own_body.py`:

```
blender -b --factory-startup --python scripts/build_dain_body.py -- <raw.glb> public/models/champions/dain.glb [--blend art_src/dain/dain.blend]
```

The shared steps of `scripts/own_body.py`:

| Function | What it does |
|---|---|
| `import_raw` | One armature and one skinned mesh, everything else deleted, both renamed |
| `decimate` | Collapse to a triangle target, ahead of the armature so the weights carry over |
| `face_minus_y` | Turns +X to -Y and applies it to the rest pose |
| `material` | Keeps the base colour alone at the texture size |
| `trim`, `retime` | Cut a clip to its beat, on whole frames |
| `cycle_end`, `close_cycle` | Find where a run closes and spread the seam over the cycle |
| `in_place` | Removes straight-line travel, keeps height, bob and sway |
| `start_over_idle` | Stands a gesture's first frame where the idle stands |
| `stride` | Turns a sprint into a stride at a chosen swing and tempo |
| `plant_speed` | The speed at which the feet plant, and the stance share |
| `gesture` | Authors a clip from the base pose by aiming bones at world directions |
| `settle` | Sets a stance on the idle and keeps its breathing |
| `carry` | Holds bones near the idle's pose through another clip |
| `fists` | Adds finger bones to a rig that ends at the wrist and returns their curl |
| `key_turns` | Keys a constant turn through a clip |
| `share_roll` | Splits the roll of a joint about its limb over the twist bones, none left on a hinge |
| `name_clip` | Names the action and its track as the manifest plays it |
| `export`, `save_summary` | The GLB, and the measured numbers into `art_src/<id>/<id>.export.json` |

A body on a rig of its own (Ashvyn is the model):

```
blender -b --factory-startup --python-exit-code 1 -P scripts/build_ashvyn_body.py
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/check_ashvyn.py
blender -b --factory-startup art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/export_ashvyn.py
```

- `scripts/ashvyn_rig.py`: `skeleton()`, `skin()`, `archery()`.
- `scripts/ashvyn_motion.py`: the clip table, the release frame of each shot, a two-link
  inverse kinematics solve, world-space pose solves, the bow following the palm on every
  frame, the string keyed between the limb tips and the nock, the bow's flex as a shape key.
- `scripts/check_ashvyn.py`: every frame of every clip: loop seams, wrist angles, the
  grip, the release, the string's ends, ground clearance, skin against weapon, forearm
  against trunk, the toe's drift while the foot supports, then the exported file read
  back and compared.
- `scripts/export_ashvyn.py`: reduction, the texture atlas, the split into named meshes,
  the bow's light version, and `match_tracks`, which retimes each clip so the authored
  release frame lands on the game's beat.

A checker for a body on the generator's rig, the exported file read back and every frame
sampled (ground, stride, limbs through the body, each limb's sections against rest, on
the full body and the light rung):

```
blender -b --factory-startup --python-exit-code 1 -P scripts/check_dain.py
```

Stills, a body beside the best of its family:

```
blender -b --factory-startup --python scripts/body_stills.py -- out.png <glb>:<clip>:<frame>:<height> [...] [--yaw 30] [--size 1024] [--close]
```

The light rung: add the id to `LITE_TRIS` in `scripts/build_body_rungs.py`, then

```
blender -b --factory-startup --python scripts/build_body_rungs.py -- [--render] [--only <id>]
```

Held props: `scripts/build_armory.py`. Spell shapes: `scripts/build_dain_effects.py`
and `scripts/build_dain_jab.py` are the models.

## The manifest entry

`src/render/champions/manifest.ts`, one entry per champion:

| Field | Meaning |
|---|---|
| `url`, `lite` | The body and its light rung |
| `height`, `barY` | World height the body is scaled to, at the made bodies' scale and from its design, and the bar above it |
| `clips` | `idle`, `run`, `attack`, `cast`, `windup`, `death`, `hit` |
| `spellClips` | One clip per key |
| `authoredTiming` | `attackRelease` and `spellRelease` per key, in seconds: the clip is then scaled so its release lands on the sim's beat. Without it a one-shot is squeezed to a fixed length |
| `runSpeed` | The ground speed at which the run's feet plant. The run is played at move speed over `runSpeed`, held between 0.55 and 1.9 |
| `muzzle`, `embeddedMuzzle` | Where a projectile leaves: an estimate, or a node of the file |
| `teamMeshes`, `accentGlowMeshes` | Mesh names that take the team colour, or glow in the accent |
| `inPlaceClips`, `stripRootRotation`, `yawOffset`, `yOffset` | Repairs for a file that cannot be re-exported. A made body needs none of them |
| `portrait` | The clip, the moment and the angle of its card |
| `props` | What it holds, below |

A prop (`ChampionPropDef`):

| Field | Meaning |
|---|---|
| `url`, `size` | The file, and the length its longest side is scaled to |
| `bone` | The hand bone it follows |
| `anchor: 'origin'` | The file's own origin sits on the bone. Without it the centre of its bounding box does |
| `rot`, `pos` | Its turn and offset inside the anchor |
| `fixedPose` | It follows the hand's position and ignores its rotation |
| `grip` | A further constraint for a staff, a shield, a maul |
| `stowed` | Where it rides out of combat, with its own turn and offset |
| `muzzleY` | The barrel's exit along the prop's own long axis |

How a prop is drawn: it hangs under the champion's root, not under the bone. Each frame
it takes the bone's position, and the bone's rotation relative to the idle's first
frame, unless `fixedPose` is set. So a prop's `rot` is authored against the champion's
facing in the idle's first frame.

## The sim's beats a clip lands on

- The attack: the attack windup, from the champion's attack speed.
- A spell with a `windup`: it resolves at the windup's end, so the release sits there.
- A spell with none resolves at once: the gesture's release is in its first frames.
- A dash: its range over its speed. A delayed blast: its `detonateDelay`.

The numbers are in `src/sim/content/champions/<id>.ts`. A test ties the clip to them.

## The tests a body extends

| Test | What a new or reworked body adds |
|---|---|
| `tests/champion_visuals.test.ts` | Its id in `OWN_BODIES`; every clip, bone and mesh the manifest names exists in the file; `runSpeed` from the measured plant speed; a grown height, or its name and its reason among the champions small by design |
| `tests/body_stance.test.ts` | Its stance on the idle's first frame, its hands, its fingers keyed in every clip |
| `tests/body_rungs.test.ts` | Its id in `LIGHT_BODIES` when it has a light rung |
| `tests/champion_grips.test.ts` | Its prop above the floor through the run and an attack, and the way its weapon faces |
| `tests/visible_dash.test.ts` | A dash that is seen online: its tag, in `src/net/visible_dash.ts`, which the server reads and which imports nothing from the render layer |
| `tests/caster_outline.test.ts` | A repair to a robed body: its outline's area and width against the shipped file's, standing and moving, at eight facings |
| `tests/roster_motion.test.ts` | Every melee body's strike against the sim's range, one clip a key, the roster's shared measures |
| `tests/vesk_carry.test.ts` | A weapon that changes mounts: its path through the draw and the return, seated by the release |
| `tests/sylra_weight.test.ts` | A gesture given to the whole body: the pelvis, the chest and the head at the release, signed, with the feet planted |
| `tests/armory.test.ts` | A new held prop, or one whose body changed size: its size (the manifest's `size` is the file's own span), its weight, its materials, its credit |
| A motion test of its own | Its clips exist, one a key, and last what the sim times; the release of each gesture against the sim's number; the whole-body measures with their signs; the reach at the strike frame and the widest radius of the swing; the feet on the floor (`tests/korrath_motion.test.ts`, `tests/torv_motion.test.ts`, `tests/dain_motion.test.ts`, `tests/ashvyn_aim.test.ts` are the models) |
| `tests/champion_launch.test.ts` | Each thing it launches, key by key: the first drawn position at its named exit within its tolerance (four facings, standing, on the move, after a turn, on raised ground), or its entry among the launches that do not leave the body, with its reason |
| A skin test of its own | Each limb's sections through the stance and the deepest bends against rest, the twist bones driven, no roll on a hinge (`tests/dain_skin.test.ts` is the model) |
| `tests/champion_readiness.test.ts` | A new effect file is preloaded with the models |

## Looking at it

- The dev gallery: `/dev_champions.html`, `?focus=<id>` for one champion (the page still
  loads the whole roster), `&cam=game` for
  the match angle, `&cam=side` or `&cam=top` to line up a prop, `&yaw=<radians>`,
  `&bones=<names>` to mark bones.
- The presentation stage: `present.html?champion=<id>`, driven by
  `node scripts/present_champion.mjs <id> <outDir> [--size WxH] [--keys Q,R] [--alone ...] [--walk]`
  with the local client running (the `dev-server` skill). It writes the standing picture,
  the stride, the attack and one picture and one sheet per key.
- The match's own ground, light and spells, on one sheet:
  `node scripts/body_in_game.mjs <id> <out.jpg> [port]`. It starts its own Vite client and takes some four
  minutes. A spell that wants an ally is cast on one.
- A machine without a graphics card draws these on the processor: one headless browser
  at a time, one champion, never a whole match.
