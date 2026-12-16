# The planet: the battle royale map

The battle royale is played on a small planet: a true sphere of radius 80 m,
walkable all around, split into six regions that are the six faces of a cube
projected on the sphere (the dice layout). Fifty solo champions drop on it
for a ten minute match while the lit cap shrinks and the night falls outside
it. This page says how the planet is made, how to rebuild it, and the
conventions the sim, the generator and the model share.

## What ships

| File | What it is |
|---|---|
| `public/map/planet/layout.json` | The gameplay record: regions and their hearts, the poles, the crossroads, pads, caches, camps, creature arenas, bushes, sight blockers, the water level, the navigation header. |
| `public/map/planet/navigation.bin` | The walkability grid: 6 x 320 x 320 cells, little-endian int16 ground height in millimeters per cell in index order, -32768 for a blocked cell (1.2 MB). |
| `public/map/planet/planet.glb` | The model: terrain with a baked ground texture per face, water, every prop, GPU-instanced, WebP and meshopt (about 5.46 MB). |
| `public/map/planet/planet-light.glb` | The same scene with textures capped at 384 px, for phones (about 4.27 MB). |
| `art_src/planet/scene.json` | What Blender dresses: every prop, wall, mass, cliff rim, ramp, bridge, gate, shrine, pad, cache, camp, arena and bush, plus the terrain heights and the ground paint. `art_src/` is gitignored: the generator rewrites it, byte for byte, on every run. |

The sim reads `layout.json` and `navigation.bin` only:

- `src/sim/sphere_nav.ts`: the grid (`SphereNavGrid`), its decoder
  (`decodeSphereNav`) and the path search (`findSpherePath`).
- `src/sim/content/planet.ts`: the typed record and `assemblePlanet()`, a
  pure assembler from the parsed JSON (no I/O) that puts every point back on
  the sphere exactly.

The renderer loads the full or light model through `loadPlanetTerrain` in
`src/render/planet_terrain.ts`. On the local Vite server, open
`/planet.html?royale=1&drop=0&at=0,0,80&seed=3` for the demo on the lake
island. Use `&light=1` for the phone model or `&dusk=near` for the Dusk.
The demo uses the game renderer and HUD with a simulated world.
The [fixed-camera comparison](design/star-orchard/index.html#orbit)
also works without a running game server.

## Conventions (a contract between the sim and the generator)

- A sim position is a 3D point on the sphere, `|p| = 80`. Axes are the
  three.js world axes, y up. Heights are presentation only: the renderer
  lifts a unit by its cell's height; the sim never leaves the sphere.
- Face f has an outward normal N and tangent axes U, V with U x V = N:

  | Face | Region | N | U | V |
  |---|---|---|---|---|
  | 0 | Ruins | +X | (0, 0, -1) | (0, 1, 0) |
  | 1 | Cypress groves | -X | (0, 0, 1) | (0, 1, 0) |
  | 2 | Sanctuary | +Y | (1, 0, 0) | (0, 0, -1) |
  | 3 | Open ground | -Y | (1, 0, 0) | (0, 0, 1) |
  | 4 | Lakes | +Z | (1, 0, 0) | (0, 1, 0) |
  | 5 | Cliffs | -Z | (-1, 0, 0) | (0, 1, 0) |

- Gnomonic cells, n = 320 per face edge. Cell (f, i, j) has i along U and j
  along V, `u = (2i + 1) / n - 1`, center `normalize(N + u U + v V) * 80`,
  index `f n^2 + j n + i`. Cells are about 0.5 m at a face center and
  0.24 m at a cube corner.
- Lookup: the face is the axis of the largest component with its sign, ties
  broken x, then y, then z; `u = p.U / p.N`, `v = p.V / p.N`,
  `i = clamp(floor((u + 1) n / 2), 0, n - 1)`, same for j.
- Along every cube edge the two faces' rows line up one to one, so a cell's
  neighbor across an edge is found by stepping one cell past the edge on the
  face's plane and looking the point up. A cube corner cell has 7 neighbors.
- Only +, -, *, /, sqrt in `src/sim` (ADR 0019). Distances are chord lengths.
- The north pole holds the Sanctuary's spire and the south pole the Open
  ground's monolith, both impassable discs of 4 m: the sim's tangent frame
  is singular at the poles and nothing may stand there.

## The six regions

- **Sanctuary (+Y)**, the hot drop: the spire, a paved plaza with six golden
  caches, the Warden's arena 19 m from the spire, a colonnade, four shrines,
  a ring road, hedges, cypress alleys and woods toward the corners. Richest
  loot (about 80 of the 250 caches).
- **Open ground (-Y)**: rolling relief, the monolith in a ring of menhirs,
  scattered schist massifs, boulders, lone trees, tall grass. Sparse cover.
- **Ruins (+X)**: the Pyrefang's arena in a ring of broken pillars, a grid of
  streets every 22 m, standing halls with the Star Orchard's painted
  facades, houses with doors, courtyards, towers, rubble heaps.
- **Cypress groves (-X)**: a labyrinth of winding trails through deep woods
  (carved: solid wherever the ground is more than a noisy margin from a
  trail), clearings, many bushes, the elder cypress at the heart.
- **Lakes (+Z)**: an island heart inside a ring lake reached by two bridges
  and two isthmuses, outer lakes crossed by bridges or squeezed into
  isthmuses, ponds, reeds and lilies.
- **Cliffs (-Z)**: the Voidmaul's arena on a central mesa with three ramps,
  four plateaus (3.2 to 4 m) with ramps toward the roads, crag walls carved
  between the roads.

The cube edges are the borders: open along most of their length, marked by
two low rock ridges each and crossed by the heart-to-heart roads under gate
arches. The eight cube corners are crossroads: a paved plaza, a glowing
beacon and a launch pad.

## The generator

`scripts/planet/generate.mjs` is the single source of the layout. It is
deterministic: one fixed seed, its own PRNG (`random.mjs`, the same
mulberry32 as `src/sim/rng.ts`), no `Math.random`. Run it from the repo
root (Node 22):

```sh
node scripts/planet/generate.mjs                       # writes the three records
node scripts/planet/generate.mjs --debug /tmp/planet   # plus planet-map.png, the six faces in the dice layout
```

It runs in about 8 seconds and prints a report (walkable share per region,
why cells are blocked, counts, timings). It exits non-zero when a gameplay
check fails. The modules:

| Module | Role |
|---|---|
| `sphere.mjs` | The cube-sphere conventions, vector helpers, the neighbor table. |
| `random.mjs` | The seeded stream and 3D gradient noise. |
| `terrain.mjs` | The ground as one field: relief per region, lakes, plateaus, ramps, flattened plazas, the lift of solid masses. |
| `world.mjs` | Placement state and the fit rules: two solid footprints touch or leave 2.9 m between them; nothing solid on a path, a plaza or the water's edge. |
| `network.mjs` | Hearts, crossroads, beacons, the road network, gate arches, border ridges, pads. |
| `regions.mjs` | The six region designs (`ground`, `afterPaths`, `dress`). |
| `scatter.mjs` | Shared passes: masses, solids, bushes, dressing, carved fields. |
| `raster.mjs` | Cells from placements: heights, water, cliffs (steeper than 1:1), footprints, masses, bridge decks; the ground paint. |
| `analysis.mjs` | Distance fields, the opening that removes passages under 2.5 m, connected components with the sim's moves. |
| `gameplay.mjs` | Bushes kept, caches placed (Poisson, 6 m apart, density by region and heart), validation, sight blockers. |
| `output.mjs` | The binary grid, base64 packing, the debug PNG. |

The navigation grid is derived from the same placements `scene.json` lists:
a solid prop, wall or mass in the scene is a blocked footprint in the grid,
never the other way round. After rasterizing, the generator removes every
walkable sliver narrower than 2.5 m (a morphological opening), keeps the
largest connected component (with the sim's no-corner-cutting moves) and
checks that every pad landing is 3 m clear, every camp 7 m clear, every
arena open, and every cache on open ground.

Shipped numbers: 75 percent of the surface walkable (cells: 74.6 percent;
per region from 64 percent in the groves to 87 percent in the ruins), one
component, 10 pads, 250 caches (16 golden), 20 camps, 174 bushes, 2442 sight
blockers.

## The model

Run `scripts/planet/build_planet.py` with Blender 4.2 LTS in background mode.

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/planet/build_planet.py -- --bake-size 2048 --save-scene
```

The build reads `scene.json` and `navigation.bin` and runs the following steps.

1. Build one cube-sphere with 160 quads along each face edge and weld
   the six faces by cube coordinates.
2. Bake one ground texture per face from region colors, limestone, slate,
   moss and schist textures from the shipped Star Orchard `map.glb`, and
   the generator's paths, paving, shore, bare rock, forest and camp floors.
3. Refine steep quads at the walkable cell centres. The added vertices
   stay inside each quad. The original edges still match their neighbours.
4. Clear decorative plants and pebbles from foundations, add water and
   link repeated props to shared meshes. The layout retains all blocking
   trees and playable bushes.
5. Export the two models into `public/map/planet/` with `gltf-transform`.
   They use GPU instancing, WebP textures and meshopt compression.
   The light model caps textures at 384 pixels.

Use `--previews /tmp/planet-work/previews` for four views of the globe and
five play camera views in Cycles. The camera sits 18 m above the ground at
a 55 degree pitch with a 50 degree field of view. Select a subset with
`--views globe`, `--views views` or `--views <name>`. Previews default to
12 samples at 960 x 540 on three threads. Use `--samples N` to change the
sample count and `--no-export` to skip the GLBs.

The build caches the texture crops and baked ground in `$PLANET_WORK`
(default `/tmp/planet-work`). A full build takes about one minute without
previews. Pass `--save-scene` to pack the six ground images into
`art_src/planet/Wanderseed.blend`. Set `PLANET_OUT` to a staging directory
to inspect a new pair of exports before installing them.

### Relief, bridges and surface detail

`scripts/planet/relief.py` casts a ray through every walkable cell centre
except cells on a bridge deck, where the terrain is the lake bed. Each
outlying quad is split into five panels and checked again. For the shipped
seed this refines 1,104 of the original 153,600 quads. At the 457,163
tested points the compressed terrain differs from the grid by 3.1 mm on
average and 6.6 cm at most. The navigation and gameplay records stay fixed.

`stonework.py` draws four arched bridges and eleven ramp balustrades in
the local radial frame. The build checks both ends of each upper rail and
each sill against their posts, 408 contacts in all. It also checks closed
stonework for open edges and zero-area faces. `botany.py` builds the
linked crowns, trunks and water lilies.

The web renderer uses the terrain's vertex colors as masks. Red carries
paving. Green encodes sand above the midpoint and trails below it. Blue
carries cover and contact shade. On water, red gives signed depth, with
0.25 at the shore. In `src/render/planet_surfaces.ts`, the shared planetary
coordinates keep slab joints, inlays and ripples in place as the chart
rotates. The Blender scene shows the base materials. The final paving,
reflections, Dusk and fog are visible in the game.

### Moving caches

The two pieces share their meshes across all drops, with a different
instance tint for each kind. The lid pivots at the rear edge when a cache
opens. The static plinth remains on the terrain. To rebuild both pieces
and save the editable scene, run the following from the repository root.

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/planet/build_cache.py -- --save-scene
pnpm exec biome format --write src/render/planet_cache.json
```

The two objects are saved in `art_src/planet/Cache.blend`. The client loads
the local triangle data from `src/render/planet_cache.json` in millimetres.
Blender is Z up. A simulation point (x, y, z) becomes (x, -z, y) in Blender.
The glTF and cache exporters restore the Y-up simulation axes.

## The path search

`findSpherePath` is A* over the grid (8 neighbors, no corner cutting, chord
costs) with a great-circle lower bound as the heuristic, computed with
square roots only (`arcLowerBound`), weighted by 1.2, then greedy
line-of-walk smoothing. `lineOfWalk` is an exact cell traversal: a
great-circle arc is a straight line on every gnomonic face, so the walk is a
grid DDA per face and never skips a cell.

The weight matters. With the plain heuristic a 250 m search expanded about
95 000 cells (70 ms median); weighted, it expands about 3 600 (1.5 to 2 ms
median, 10 to 13 ms at worst on the build box), and the smoothed paths come
out within a fraction of a percent of the plain search's. A 50 m search
takes about 0.2 ms. `tests/sphere_nav.test.ts` measures it on the shipped
planet.

## Tests

- `tests/sphere_nav.test.ts`: lookup and center round trips on every cell,
  the index convention, ties at edges and corners, neighbor symmetry across
  edges and corners, the traversal against dense sampling, blockers and
  snapshots, heights, decoding, paths across faces and around both poles,
  determinism, and the search budget on the shipped planet.
- `tests/planet_layout.test.ts`: the shipped layout against the shipped
  grid: points on the sphere, counts, one connected walkable surface, the
  poles blocked, pads landing 50 m away on open ground, caches 6 m apart on
  open ground with golden ones at the hearts, camps 7 m open and away from
  pads, creature arenas open in their regions, bushes off pads and caches,
  gentle walkable heights.

## Rebuilding after a change

1. Edit the design in `scripts/planet/` (a region is one object in
   `regions.mjs`).
2. `node scripts/planet/generate.mjs --debug /tmp/planet` and look at the map.
3. `pnpm vitest run tests/planet_layout.test.ts tests/sphere_nav.test.ts`.
4. Rebuild the model with Blender (above), look at the previews.
