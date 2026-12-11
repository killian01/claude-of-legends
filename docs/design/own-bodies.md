# Every champion on a body of its own

Status: open since 2026-12-12. Slice 1 (Ysmer) landed that day.

## What it is

Five champions stand on bodies made for the game: Korrath and Vesk (generated and
rigged elsewhere), Sylra, Elowen (finished in Blender by hand) and, from slice 1, Ysmer.
The other eight still wear bodies from free packs, small, chunky and in another style:

| Champion | Body today |
|---|---|
| Dain | `barbarian.glb` (KayKit) |
| Fenn | `rogue_hooded.glb` (KayKit) |
| Ashvyn | `skeleton_rogue.glb` (KayKit) |
| Maera | `glubevolved.glb` (Quaternius) |
| Torv | `demonalt.glb` (Quaternius) |
| Rhoka | `velociraptor.glb` (Quaternius) |
| Nisk | `goblin.glb` (Quaternius) |
| Ostrand | `knight.glb` (KayKit) |

The body a person steers is on screen for the whole match. This project gives each of
them a body of its own, generated from the champion's portrait and finished by a
committed Blender script, one champion a slice.

## How a slice plays out

1. Ask the harness for a rigged biped from `public/portraits/<id>.webp` (a body that is not
   a biped, such as Rhoka, is asked without a rig and rigged in Blender). The clips fit the
   kit: a punch combo for a brawler, a shot for a marksman, the fall for the death.
2. Look at the reference first. A wrong reference is asked again, not finished.
3. Finish it with `scripts/build_<id>_body.py`, the shape of `scripts/build_ysmer_body.py`:
   one body mesh of about 26,000 triangles, a 1024 base colour, facing -Y, the clips
   trimmed to their beat and named as the manifest plays them, the run in place, and a
   real fall for the death.
4. Stills beside the best body in Blender, then the dev gallery (`/dev_champions.html`) in
   the lineup and at the match camera (`?focus=<id>&cam=game`) on a desktop and a phone
   size. What does not hold beside Sylra and Elowen does not ship.
5. Manifest entry, weapon props on the new hand bone (the Armory's weapons carry over),
   `CREDITS.md`, `docs/<id>-model.md`, the id added to `OWN_BODIES` in
   `tests/champion_visuals.test.ts`, News.

Bots and the sim are untouched: a body is how a champion looks, never how it plays.

## Order

The champions a newcomer meets first come first (the free picks of the week, then the
roster's fighters and marksmen): Dain is slice 2. One body a night at most, by the
week's generation credits.

## Slices

1. Ysmer (2026-12-12): the generator's rig and clips, trimmed; a fall added to the death.
2. Dain, asked 2026-12-12.
3. to 9. Fenn, Ashvyn, Ostrand, Nisk, Torv, Maera, Rhoka, as the credits allow.
