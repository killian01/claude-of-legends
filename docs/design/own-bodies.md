# Every champion on a body of its own

Status: open since 2026-12-12. Slice 1 (Ysmer) landed that day, slice 2 (Dain) on 2026-12-13, slice 3 (Dain's Emberfall) on 2026-12-14, slice 4's first part (Dain's Blazing Jab) on 2026-12-15. On 2026-12-17 the made bodies of one mesh (Ysmer, Dain, Korrath, Vesk) gained a light rung, and Ysmer's staff was rebuilt at a prop's weight. On 2026-12-19 Dain took his guard, his fists closed.

Sabran has a [body of its own](../sabran-model.md).
One skinned mesh has a light rung. Both keep the same Sounding Rod, three
upper-body knocks and separate clips for all four keys. The roster switch
controls when players download the models and the two projectiles.
[The village](../sabran-model.md#the-village) shares one instanced body
and a baked table of rigid transforms across all the dead on both teams.

## What it is

Each roster champion now has a dedicated body. The six textured characters are
Korrath, Vesk, Sylra, Elowen, Ysmer and Dain. On 2026-12-18 seven local models
joined them. Their shapes and colours are authored in `scripts/build_roster.mjs`.
The original motion libraries remain available to reproduce these files.

| Champion | Source rig and motion |
|---|---|
| Fenn | `rogue_hooded.glb` (KayKit) |
| Ashvyn | `skeleton_rogue.glb` (KayKit) |
| Ostrand | `knight.glb` (KayKit) |
| Nisk | `goblin.glb` (Quaternius) |
| Torv | `demonalt.glb` (Quaternius) |
| Maera | `glubevolved.glb` (Quaternius) |
| Rhoka | `velociraptor.glb` (Quaternius) |

Run `node scripts/build_roster.mjs` from the repository root to regenerate the
seven GLBs, or pass champion ids to rebuild a subset. This uses the installed
Three.js version and local assets. The builder removes the library meshes,
adjusts biped limb lengths and motion tracks, binds the new pieces in idle
space and samples ground clearance during the fall. The two skinned draws
separate the painted geometry from the team or skin colour. Each body fits
within the 8,000 triangle budget of the light models.

The next visual review on a PC should check ground contact, spell timing,
silhouette and weapon clearance together on the actual terrain. The local
versions reuse existing clips. The higher-detail textured workflow below
remains available for future iterations.

## Textured model workflow

1. Ask the harness for a rigged biped from `public/portraits/<id>.webp` (a body that is not
   a biped, such as Rhoka, is asked without a rig and rigged in Blender). The clips fit the
   kit: a punch combo for a brawler, a shot for a marksman, the fall for the death.
2. Look at the reference first. A wrong reference is asked again, not finished.
3. Finish it with `scripts/build_<id>_body.py` over the shared steps of
   `scripts/own_body.py` (the shape of `scripts/build_dain_body.py`): one body mesh of
   about 26,000 triangles, a 1024 base colour, facing -Y, the clips trimmed to their beat
   and named as the manifest plays them, a real fall for the death, and a travel clip
   whose feet plant at the champion's move speed. A generated run is a sprint: it is put
   in place and made a stride (`own_body.stride`), and its planted speed, measured by
   `own_body.plant_speed`, is the manifest's `runSpeed`. The champion visuals test holds
   every made body's `runSpeed` within the renderer's pace range of its move speed.
4. Stills beside the best body in Blender, then the dev gallery (`/dev_champions.html`) in
   the lineup and at the match camera (`?focus=<id>&cam=game`) on a desktop and a phone
   size. What does not hold beside Sylra and Elowen does not ship.
5. Manifest entry, weapon props on the new hand bone (the Armory's weapons carry over),
   `CREDITS.md`, `docs/<id>-model.md`, the id added to `OWN_BODIES` in
   `tests/champion_visuals.test.ts`, News.
6. Its light rung (Sylra and Elowen took theirs on 2026-12-22, their parts joined into one
   mesh): the id added to `scripts/build_body_rungs.py`, which collapses the
   shipped body to half of its triangles or fewer on the same skeleton (`<id>_lite.glb`), the
   manifest's `lite`, and the id in `tests/body_rungs.test.ts`. A page drawing a match a
   few frames a second draws it once the quality dial has given up the shadows. A held
   thing stays a prop's weight: a few thousand triangles in a few materials, the small
   matters baked on one 512 picture (the lamplighter's staff: three draws, `scripts/armory_paint.py`).

Bots and the sim are untouched: a body is how a champion looks, never how it plays.

## Order

The champions a newcomer meets first come first (the free picks of the week, then the
roster's fighters and marksmen): Dain is slice 2. One body a night at most, by the
week's generation credits.

## Slices

A champion is finished as one thing, in this order: its body, the way it moves, what
it holds, a gesture for each spell, its spells built in Blender, and the pictures that
present it. A slice is a part of a champion, never a body alone, and the next body is
finished only once the champion before it has all six.

1. Ysmer (2026-12-12): body and gait. Her stance and what she holds (2026-12-15): the
   arms that stood out from the coat brought down, the right fist closed on a
   lamplighter's staff planted by her boot and carried upright on the stride, the staff
   rebuilt at her scale. The presentation stage now steps the bodies' clips with every
   tick (a body caught fading into its idle stood half in its bind pose) and shows the
   off-hand side to the lens. Still owed: a gesture and a shape per key.
2. Dain (2026-12-13): body and gait, the run made a stride that plants at his speed
   (3.76 against 3.75); a presentation stage (`present.html`,
   `scripts/present_champion.mjs`).
3. Dain's Emberfall (2026-12-14): its gesture (`Cast_R`) and its shapes built in Blender
   (`scripts/build_dain_effects.py`).
4. Dain's Blazing Jab (2026-12-15: `Cast_Q` and `scripts/build_dain_jab.py`), then
   Cinder Guard (2026-12-21: `Cast_W` and `scripts/build_dain_guard.py`, the landing's
   wall of flame, the ward of cinder slabs, its throw and its scorch) and Ember Flurry
   (2026-12-23: `Cast_E` and `scripts/build_dain_flurry.py`, the clash of the fists, the
   cinder worn on both hands, the blow that breaks it and its burnt star): a gesture and
   a shape each. Emberfall's shapes were remade in the
   same matter that night, so the whole kit is one fire. The presentation stage
   now shows a champion alone for its standing and stride pictures, its face toward
   the lens, with no team rings or numbers, and stands an ally by it for a spell that
   needs one. His stance (2026-12-19): the slack idle with open hands became a
   brawler's high guard carried on the stride, his fists closed by finger bones the
   build adds to the generated rig (`own_body.fists`, `own_body.settle`), pinned by
   `tests/body_stance.test.ts`. The stage's stride now crosses the pale stone toward
   the lens, and `--walk` writes the crossing frame by frame.
5. Ysmer's four keys, the ultimate first. Her four gestures are in her body's file. In My
   Stead (2026-12-25: `Cast_R` and `scripts/build_ysmer_stead.py`): a lantern of iron and
   brass round each of the two, opened at once for a friend and kept shut on a foe for as
   long as it is held. Still owed: the shapes of Wick Shot, Hung Lantern and Changeling Spark.
   Her carriage (2026-12-24): the free arm
   that stood out like a wing hangs and swings, the staff that leaned with its foot
   off the floor stands upright by her boot, the lantern hung outward, both elbows
   near the ribs in every gesture. The staff's cap, bowl and collar were rebuilt.
   Her lantern and her step (2026-12-26): the lantern hangs from a bone of its own at
   the crook and sways, upright however the staff leans; the staff is set down and
   passed with every other step; each gesture has its own outline (`docs/ysmer-model.md`).
6. Fenn, Ashvyn, Ostrand, Nisk, Torv, Maera and Rhoka (2026-12-18) now use local
   vertex-painted models. All but Fenn have a gesture per ability since 2026-12-20.
7. Fenn, on a textured body: the brief is `docs/fenn-model.md` (2026-12-22), the raw
   body is asked for. He is finished once the champions before him have their spells.
