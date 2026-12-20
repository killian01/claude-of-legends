# Ashvyn, Nightbow and Eclipse

Watch [Ashvyn under the eclipse](../../public/films/ashvyn-eclipse.mp4) in News. Selection and matches load the [playable model](../../public/models/champions/ashvyn.glb). The bow, its flex, the two string segments and three nocked arrows share the rig's animation clock.

Blender 5.2 animation study at 24 fps. [Full draw](nightbow-render.png) shows the final spectral arrow. The original champion portrait in `public/portraits/ashvyn.webp` is the reference for its colour and scrollwork.

## Local files

Open `art_src/ashvyn/ashvyn.blend` at frame 18. The timeline markers show the actions and releases. `Ashvyn-course.mp4` compares the prior and current runs under the same cameras. Play `Ashvyn-movement.mp4` for three walks, four runs and the full fall against a moving ground reference. Play `Ashvyn-actions.mp4` for the complete reel or `Nightbow.mp4` for the attack. The combined preview `ashvyn-nightbow.glb` includes all ten clips with the bow, animated string and projectiles. The standalone `eclipse-spectral.glb` uses the nock as its pivot and points along glTF +Y (Blender +Z). The glow in the movies comes from the Blender compositor. Enable bloom in other viewers for a similar halo.

| Action | Frames | Release | Motion |
| --- | --- | --- | --- |
| Nightbow | 1-33 | 20 | Draw, shoot, recover |
| Idle | 34-82 | | Breathing loop |
| Walk | 83-115 | | In-place walk loop |
| Run | 116-136 | | In-place run loop |
| Hit | 137-149 | | Flinch and recover |
| Cast_Q | 150-172 | 160 | Three projectiles in a fan |
| Cast_W | 173-189 | | In-place evasive step |
| Cast_E | 190-216 | 204 | Low, extended shot |
| Cast_R | 217-257 | 242 | Aim up and fire |
| Death | 258-316 | 266 (bow) | Stagger, collapse to knees, fall forward and settle |

## Motion reference

[Frames from the movement reel](movement.jpg) show the support, flight, release and landing poses. Walk starts at 0 s, run at 4 s and death at 7.33 s. The clip repeats are for review only.

The Blender build samples four local FBX files under `art_src/mixamo/extracted`. The three Pro Magic clips live in `magic/`. The upper body reference `sword and shield run.fbx` comes from the Lite Sword and Shield pack at the root of `extracted/`. It imports each into a temporary scene at 30 fps and uses the following data at 24 fps.

- `Standing Walk Forward.fbx` and `Standing Run Forward.fbx` supply the hip height and foot paths. Mirroring one step removes the casting stance. The walk assumes 1.42 units/s and the run uses Ashvyn's 3.7 units/s.
- `sword and shield run.fbx` supplies the spine, chest, head, shoulder line and left arm timing during the run. The upper body is phased against the left leg before sampling. The free arm, bow carry and cascade of cape bends are authored for Ashvyn. Forward points down the Blender -Y axis. A positive X rotation brings the ribs forward.
- `Standing React Death Forward.fbx` supplies the stagger, loss of support and two impacts. The bow releases after eight frames. Knees buckle around frame 276, the chest lands around 293 and the body settles by 308. The neck, lower legs, hands and cloth have custom landing poses.

The editable fall takes 58/24 s. The game fits the fall inside the 0.6 s corpse window, with the final pose held until the renderer hides the champion.

## Sources and rebuild

The built-in image generator supplied the [turnaround](turnaround.png) ([prompt](prompt.txt)), [bow](nightbow.png) ([prompt](nightbow-prompt.txt)) and [initial physical arrow](arrow.png) ([prompt](arrow-prompt.txt)). Tripo H3.1 generated the body from three views and each weapon from one image. Blender reshapes the arrow, replaces its opaque surface with a translucent violet shell and adds an emissive core, spiral strands and a curled point.

Keep the exact Tripo downloads `ashvyn-tripo.glb`, `bow-tripo.glb` and `arrow-tripo.glb` in `art_src/ashvyn`. Git ignores this local directory. The skin weights and pivots depend on those meshes. Save hand edits separately before rebuilding. The scripts replace the generated files locally without contacting Tripo.

~~~sh
blender -b --factory-startup --python-exit-code 1 -P scripts/build_ashvyn_body.py
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/check_ashvyn.py
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/render_ashvyn.py
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/render_ashvyn.py -- --movement
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/render_ashvyn.py -- --shot
~~~

For supported NVIDIA GPUs, append `-- --optix` to the reel command or `--optix` after `--shot`.

## Rig and checks

A two-link solver bakes joint rotations. Each thumb moves separately. The other digits share two bending segments per hand. The grip follows the left palm, and the right hand sets the draw point. The bow transform and Draw shape key have separate owners so both survive NLA export. Tracks with matching names form one glTF clip. Keep constant scale keys for the projectiles outside their visible frames.

The checker samples all 316 frames, including loop seams, wrist angles, the grip and release, string endpoints and ground clearance. During Run it checks that the spine leans forward and the shoulder line alternates in height and depth. It checks intersections between the weapon and skin outside the grip and between the free forearm or hand and trunk in the master. It checks horizontal drift of the toe pivot during support with the travel reapplied, the dropped bow and the final hold. It reimports the combined GLB to compare joint positions, fingertips, projectile tips and body and bow bounds. Check the cloak around the right elbow and knee visually when changing the poses. The mesh required cuts at these joints.

## Match export

The game and the server build need only the committed GLB. To regenerate it from the local master, run the following from the repository root with Blender 5.2.

~~~powershell
blender -b --factory-startup art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/export_ashvyn.py
pnpm exec vitest run tests/champion_grips.test.ts tests/champion_visuals.test.ts tests/armory.test.ts
~~~

The export reduces the body to about 16,500 triangles and the bow to 3,200. It keeps two colour maps, a 1024 px body and a 512 px bow. Splitting the reduced mesh keeps the hood and arms separate for Hunter's Step. The mantle takes the team or skin colour. Avoid attaching an extra prop in the manifest.

The stance pivots into the aim line during the draw. The run stays on local +Z at 3.7 units/s. Nightbow releases at 0.30 s in the file, scaled to the actual attack windup by the mixer. Shadow Volley draws for its 0.25 s windup. Hunter's Step lasts 0.32 s. Pinning Arrow uses a short 0.08 s gesture because the simulation fires immediately. Eclipse Rain reaches its upward release at 0.43 s. The simulation owns the projectile paths and damage throughout. The arrows on the string disappear at release, including the outer pair on Shadow Volley.

## Spell showcase

Play the local `art_src/ashvyn/Ashvyn-sortileges.mp4` for the 29-second French showcase with stereo sound. The ten source actions appear in eleven chapters. A second Nightbow strip after Hunter's Step shows Twinshot. The film slows selected attacks for readability. Spell timing, lighting, camera cuts and effects are staged in Blender using the champion definition and game effects as references. They are local to the presentation and leave the master, GLB and game unchanged.

Run from the repository root with Blender 5.2. The first pass generates 696 PNG frames in `art_src/ashvyn/showcase`. The second adds labels and a soundtrack using the project's OGG samples.

~~~powershell
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/ashvyn_showcase.py -- --optix
blender -b --factory-startup --python-exit-code 1 -P scripts/ashvyn_edit.py
~~~

Omit `--optix` for CPU rendering. Use `--frames 221 292` after the separator to rerender only the volley, or `--test 260 314 461 564` for small previews. Use `--save` on the first pass to save the editable 3D scene as `art_src/ashvyn/Ashvyn-sortileges.blend` instead of rendering. The titles and audio are added separately in the second pass.

## Eclipse cinematic

[Watch the film](../../public/films/ashvyn-eclipse.mp4) or open the [full draw still](eclipse.png). This 419-frame cut at 24 fps uses the revised rig. The earlier labelled showcase and movement studies remain as comparisons. The new shot sequence includes the sprint, first arrow, evasive step, twin shot, volley, pin and overhead shot. The eclipse, crystal targets and crescent-lit forest are original staging for Ashvyn.

The pose reference was the twelve-photo sequence on [page 24 of Archery Australia's Advanced Shooting Technique](https://www.archeryguy.com/Resources/advanced-shooting-technique.pdf#page=24). Compare the rise of the draw elbow, the approach to the jaw and the direction of travel after release. The [World Archery recurve guide](https://extranet.worldarchery.sport/documents/index.php/Media/Information_Sheets/003_Guide_to_Recurve_Technique.pdf) informed the opposing arm actions and follow-through. The uphill shot uses the [field archery principle of inclining the torso](https://www.worldarchery.sport/news/150522/7-tips-winning-field-archery). The low step, crouch, rapid release timing, cape and spell trajectories are choreographed for this skeleton. These poses were authored with IK, with extra clearance around the hood.

The master is `art_src/ashvyn/ashvyn.blend`. Use frames 7-20 to inspect the hook and release, then frames 224-244 for the high shot. The bowstring uses two actual tip vertices and the right finger contact. At release the arrow leaves on its own path, the string springs back and the grip stays forward. The revised walking carry and weapon drop also move the bow clear of the body. The checker tests mesh intersection on all master frames, measures both arm angles at release and verifies the GLB round trip.

~~~powershell
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/ashvyn_cinema.py -- --optix --save
blender -b art_src/ashvyn/Ashvyn-eclipse.blend --python-exit-code 1 -P scripts/check_ashvyn.py -- --cinema
blender -b art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/ashvyn_cinema.py -- --optix
blender -b --factory-startup --python-exit-code 1 -P scripts/ashvyn_cuts.py
~~~

The first pass saves the editable performance and cameras to `Ashvyn-eclipse.blend` in source time. The second checks contact in the retimed shots. The third renders only the ranges listed in `scripts/ashvyn_cuts.py` to the local `cinema/` folder. Append `--frames 186 207` for one range or `--test 199 512` for stills. The last command creates the stereo soundtrack, the sequencer project `Ashvyn-montage.blend` and the final MP4 in cut order. Keep the image sequences and WAV alongside the sequencer project. The MP4 is standalone.

### Web release

The News card uses the [frame 199 still](eclipse.png) as its poster. The browser requests the H.264 film on playback. Regenerate the release assets from the project root with FFmpeg after reviewing the full edit.

~~~sh
ffmpeg -i art_src/ashvyn/Ashvyn-eclipse.mp4 -map 0:v:0 -map 0:a:0 -vf scale=1280:552:flags=lanczos,setsar=1 -c:v libx264 -preset slow -crf 22 -maxrate 3400k -bufsize 5100k -threads 5 -pix_fmt yuv420p -g 48 -c:a aac -b:a 160k -map_metadata -1 -movflags +faststart public/films/ashvyn-eclipse.mp4
ffmpeg -i docs/ashvyn/eclipse.png -vf scale=1280:552:flags=lanczos -frames:v 1 -c:v libwebp -q:v 91 src/ui/news_art/ashvyn-eclipse.webp
~~~
