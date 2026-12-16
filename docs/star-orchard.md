# Star Orchard: the map

The Star Orchard is the game's map (ADR 0021): a Blender scene of two
platforms, three lanes, two forests with their camps and a central plaza,
exported with its collisions and gameplay points. Every match is played on
it, practice and ranked, lobbies and the bots' Arena, replays and the
headless environment. It shipped first as a test mode beside the launch
map; the launch map is the tests' fixture now, and nothing draws it.

## What ships

`public/map/star-orchard/` holds one revision, the latest:

| File | What it is |
|---|---|
| `manifest.json` | The export's landmarks (spawns, camps, center), the navigation grid parameters and the visual report. |
| `gameplay.json` | The lanes, bases and 22 towers traced on the same Blender source (three a lane per team, two guardians a base). |
| `navigation.bin` | The walkability grid: 480 x 480 cells of 40 cm, a ground height per cell in millimeters, blocked cells for cliffs, water and forest off the paths. |
| `map.glb` | The model, rewritten for the browser by `scripts/import_map.mjs` (about 44 MB). |
| `map-light.glb` | The same scene with every texture capped at 384 pixels, by `scripts/light_map.mjs` (about 14 MB): what a phone or a tablet downloads (`src/game/map_quality.ts`). |

The raw Blender exports, one folder per revision plus the HD variants,
live in `art_src/map_exports/`, gitignored: 180 to 600 MB each, nothing a
repository or a first load should carry. On the dev server they are served
under `/map-exports/` for the exploration pages that compare revisions.

## How it is wired

- `src/sim/content/star_orchard.ts` assembles the exported records into
  the same `GameMap` shape the launch map is, and refuses a gameplay record
  traced on another Blender source than the model. The spawn terrace is a
  band around the Sanctum, and the seats at its ends stand eleven meters
  from the middle: the map lists a fountain pad around every seat
  (`FountainSpot.pads`, read by `src/sim/fountain.ts`), so the whole terrace
  heals and sells, to a champion and a bot alike, from the first second.
  The burn on enemies stays on the fountain's own pad.
- At assembly, `src/sim/content/orchard_courts.ts` expands both courts to
  17.8 m in radius, moves the four guardians to 12.54 m from their Sanctum
  and updates the decoded navigation cells facing the lanes. The renderer
  uses the same radius and tower positions. These adjustments apply before
  computing the replay fingerprint. Ship the client and server together.
- `src/sim/terrain_nav.ts` is the walkability grid: the exported cells in
  sim orientation, exact cell traversal for movement, the ground height for
  the presentation. `Sim` takes it with the map (`SimOptions`) and, with
  strict navigation on, keeps every step, spawn and respawn on a walkable
  cell.
- The two rings the export traces (`objectiveSites`, one at the elbow of
  each side lane, 35 m from both teams' outer towers) become
  `GameMap.rings`; `src/sim/rings.ts` rises the Pyrefang and the Voidmaul on
  them (ADR 0022, `docs/plan-rings.md`), and once a creature's three aspects
  are spent, its Ascendant, the body a team fights for the Wrath. The whole
  platform is each creature's leash, the disc and its fan stairs down to their
  foot (`RingSite.leash`, read off the export's `stairCrossings`): a champion on
  the steps is still in the fight. A creature sits in the fog until a team has
  sight on its ring (ADR 0023). The launch map fixture has none.
- The Warden's pits (`GameMap.wardenPits`, ADR 0023): the plaza from the
  export's center landmark, where the first Warden rises, and four forest rooms
  authored in `src/sim/content/star_orchard.ts`, the widest ground the forest
  corridors open into away from the camps, measured on the grid; every later
  Warden rises at a pit drawn among them. A Blender revision with two authored
  clearings would let those fights breathe.
- The six camp landmarks become `GameMap.camps`, each of a kind
  (`src/sim/content/camps.ts`): from each team's fountain outward, the
  Spinecrest, the Brackenlings, the Barkmaw, so both junglers walk the same
  round and the buff camp is the far end of each forest.
- The playbooks read the match's map, not the launch map, so the house
  bots walk the Star Orchard's lanes (`SlotContext.map`) and contest its
  rings.
- `src/render/terrain_loader.ts` turns the model into the renderer's
  terrain: scenery batched by material, the painted towers kept
  as the attackable units, the authored Sanctum left standing on its own
  (the renderer's plinth and crystal used to be drawn through it), the
  minimap painted from the grid, and a ground height every unit and effect
  is lifted by.
- Every host hands the assembled export (`StarOrchard`: the map record, the
  decoded grid, the revision) to `buildMatchSim` in `src/net/replay.ts`,
  the one place a match's `Sim` is built. The server and the environment
  read the three records from disk once per process
  (`server/star_orchard.ts`); the browser fetches them once per page
  (`src/game/star_orchard_records.ts`), in the replay and sparring workers
  too, and downloads the model once (`src/game/star_orchard.ts`), parsed
  into a terrain per match behind the loading card. The content
  fingerprint hashes the map record and the grid, so a new revision refuses
  the replays recorded on the old one.

## Shipping a new revision

After a Blender export lands in `art_src/map_exports/star-orchard-<rev>/`
with its `gameplay.json`:

```
node scripts/import_map.mjs            # the highest light revision
node scripts/import_map.mjs 115        # or one by number
pnpm exec vitest run tests/star_orchard.test.ts tests/terrain_nav.test.ts
```

The import copies the three records as they are and rewrites the model:
unused vertex attributes pruned, textures capped at 2048 and re-encoded as
WebP, geometry quantized and meshopt-compressed. It runs gltf-transform
through `pnpm dlx`, fetched on first use. The test checks that the three
records and the model agree, that the model stays under 60 MB, and that a
match on the export runs its waves, camps and bots with every unit on open
ground.

## Known limits

- Fog of war by sight range only; the scenery does not occlude, and there
  is no brush yet. The fog sheet follows the terrain (`src/render/fog_sheet.ts`),
  so the ring discs and the terraces sit under it.
- Tower foundations are baked into the grid and stay blocked after a tower
  falls.
- The export names its objects in French inside the model file; nothing
  reads them, and they will turn English with the Blender source.
- Video memory: the full model's textures decode to about 1.5 GB on the GPU
  (one atlas per floor). A laptop holds that; a phone does not, and iOS and
  Android kill the tab the moment the terrain arrives, which the player saw
  as the loading card reaching 100% and the landing coming back. So a
  browser with a coarse primary pointer downloads `map-light.glb` instead,
  about 200 MB decoded; `?map=light` shows it on a laptop, `?map=full`
  forces the full one on a phone. A laptop on a slow line gets the light
  one too: when the full download's first 5 s project more than 30 s still
  to wait, it gives way to `map-light.glb` (`src/game/slow_line.ts`); an
  address that asks for a model keeps it. GPU-compressed textures (KTX2) remain the
  next step if the full model proves too much on laptops, and a middle size
  for tablets the one after.
- Memory beside the textures: the renderer uploads every terrain texture
  before the first frame and then closes its decoded bitmap, since the GPU
  keeps its own copy (`src/render/terrain_images.ts`; about 154 MB less on
  the light model, 1.2 GB on the full one). A lost WebGL context takes the
  GPU's copies with it, so the pictures are decoded again from the model's
  bytes, which the page keeps anyway, before anything is drawn, with a
  notice over the match meanwhile (`src/render/picture_watch.ts`). A coarse
  pointer also draws at 1.5 pixels per CSS pixel at most, into a 1024
  shadow map (`renderQualityFor` in `src/game/map_quality.ts`).
- Fill: the Star Orchard's ground shades at about two and a half times the
  planet's cost a pixel. A device that draws under three quarters of its
  screen's rate steps its pixel ratio down toward 0.75, then the ground's
  shadows, starting every match at its best, and two matches in a row of
  two minutes or more whose best drew under 0.6 of the screen's rate nine
  windows in ten make the next one drop the effects' pooled lights, then
  the antialiasing, giving a level back every five matches
  (`src/game/quality_ladder.ts`, `src/game/quality_memory.ts`). The light
  model buys no frames on that account (measured the same as the full
  one), so the ladder never reaches for it. `?quality=full` holds a match
  at the device's best, `?quality=low` at the floor.
