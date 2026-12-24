---
name: champion-body
description: Make or rework a champion's 3D body end to end, from a generated mesh (Tripo) to a rigged, animated GLB the game plays, with the weapon it holds, its clothes, its spells' shapes and the pictures that present it. Use when a champion gets a new body, when its clips, its grip on a weapon or its cloth look wrong, when a spell needs a gesture or a shape, or before reviewing someone else's body.
---

# Making a champion's body

A body is how a champion looks, never how it plays: nothing here touches `src/sim/`. The
work goes through the stages below in order. Each stage ends on a gate: something you
look at or measure before the next stage starts. A defect is cheapest at the stage that
made it, so a body that fails a gate goes back, it is not carried forward and patched
later in the manifest.

The exact commands, functions and manifest fields are in `reference.md`. What already
went wrong once, and the rule that came out of it, is in `pitfalls.md`: read it before
the stage it concerns.

## The standard a body is held to

- It stands beside the best bodies of the roster (Sylra, Elowen, Ashvyn) in the same
  picture without looking like a placeholder: no facets, no flat colour, no primitive.
- Its silhouette reads at the match camera and at a phone's size: head, hands, weapon.
- It stands at its size: in the lineup at the match camera it is as tall among the
  others as its design says, never the size of the body it replaces.
- Its feet plant: at the champion's move speed nothing slides, nothing floats, nothing
  sinks under the floor.
- Every clip has a beginning, a beat and an end: anticipation, the release on the sim's
  timing, follow-through, and a return that blends into the idle.
- Every gesture is the whole body's: the hips, the spine and the head act with the arms.
- What a key launches leaves from the weapon, on the tick the game spawns it.
- It is judged as the game plays it: through the game's mixer, at the game's timings,
  while the champion dashes, is ordered to move, or turns.
- What it holds sits in the hand the right way up, in every clip, and never crosses the
  face or the body.
- Its cloth moves with it and never tears, stretches across a joint or drags on the floor.
- A repair leaves it the same champion: its outline at the match camera, standing and
  on the move, is the one it had, unless the brief asked for a new shape.
- Its two sides read alike: no arm or leg thinner, shorter or pinched beside its twin,
  standing or moving.
- It is reproducible: the shipped files come out of scripts from kept sources. Nothing is
  edited by hand that a script cannot make again.

## 1. The brief

Before any generation, write down in `docs/<id>-model.md` what the kit needs from the body:

- What makes it read: a silhouette of its own at the match camera's size, proportions
  counted in heads, three colours in unequal shares (one that dominates, one that
  seconds, one accent), and a reason for every prop it carries.
- Its stature: where it stands among the roster (small, middling, tall), written as a
  height at the made bodies' scale (`reference.md`) and as the two champions it stands
  between, with their heights. A body that stays small says why. A word the design
  uses for its size (the tallest, a colossus, slight) is held against every body of
  the roster, the old ones included.
- What it holds, in which hand, and whether the weapon bends, is drawn or is two-handed.
- One gesture per key (Q, W, E, R), the basic attack, and where each one releases. For
  each: what the body does with its whole weight (a step, a lean, a crouch, a turn),
  what the game does to the champion meanwhile (it stands, it dashes, it is rooted),
  and where whatever it launches leaves from.
- What must move on its own: a cape, a skirt, sleeves, hair, a tail.
- What must be a separate mesh: the part that takes the team colour, the weapon, anything
  that glows.
- The budgets (`reference.md`): triangles, texture size, file size, the light rung.

Gate: every clip in the list has a sim beat next to it (the attack windup, a spell's
`windup`, a dash's travel time, a `detonateDelay`). A gesture with no number to land on
is not ready to be animated.

## 2. The reference pictures

The generator copies what it is shown, defects included.

- The whole body, head to feet, standing straight, in a T pose or an A pose, arms clear
  of the torso, legs apart, fingers apart, hands empty.
- A front view at least. Front, side and back of the same character give a better back
  and better proportions than one view.
- A plain light background, flat even light, no cast shadow, no scenery, no text.
- Nothing bridging what must move apart: a cloak pulled back off the elbows and knees, a
  beard off the chest, long hair off the shoulders.
- The weapon is not in the picture. Each weapon gets a picture of its own, alone, seen
  flat from the side, its full length in frame.
- Decide here what is generated apart: whatever must move, be swapped or be shaped on
  its own (the weapon, hair, a cloak, a layered garment, the head when the face
  matters). Each part gets its own picture.
- An extra view only where it shows what the front does not: a side at exactly 90
  degrees, a back at exactly 180, never a three-quarter view.

Gate: look at the reference first. A wrong reference is asked again, not finished:
every defect fixed in the picture is a generation not paid for twice.

## 3. Generation

- The body from its views, each weapon from its own picture, each part decided in
  stage 2 from its own. One generation of the whole character fuses hair to the head,
  cloth to the legs and the weapon to the hand.
- Geometry first, texture once the mesh is accepted. Ask more than once and keep the
  cleanest mesh, not the prettiest render.
- Read the generator's settings for facing and size before trusting a file
  (`reference.md`): it can come back turned, or not in metres, with the task marked done.
- Keep the exact downloads under `art_src/<id>/` (never in git): skin weights and pivots
  are made against those meshes, and a regenerated mesh has other vertices.
- Read the raw mesh before doing anything with it: fused fingers, an arm fused to the
  torso, cloth fused to a leg, a weapon baked into the hand, a face that does not match
  the portrait, a texture with painted-in light or shadow.

Gate: if the mesh fuses parts that must move apart, or the face is wrong, generate again
from a better reference. A bad generation costs less to redo than to repair.

## 4. The mesh

- Orientation and scale first: facing -Y in Blender (+Z in the game), feet at 0. Apply
  it to the rest pose so later keys stay valid.
- Parts generated apart are assembled over the reference picture, feet on its ground
  line. What is symmetric is mirrored. Geometry hidden under another part is cut away:
  a body is never kept under its clothes.
- Effort follows the camera. At the match camera a hand is a few dozen pixels: spend
  the triangles on the silhouette, the head and what is held.
- Reduce to the budget before the armature modifier, so the weights carry over. Keep
  edge loops around shoulders, elbows, wrists, hips, knees and ankles: a joint with no
  loops folds like paper.
- Cut the mesh where the skin must separate (cloth bridging an elbow or a knee).
- Split what needs its own treatment into named meshes: the part that takes the team
  colour (`Mantle`), a hood, an arm that must draw apart from the body.
- One base colour texture, no normal or roughness maps: the game redraws every material
  as Lambert. Repaint visible seams and any light baked into the colour. Detail too
  fine for the budget is painted into the colour (occlusion may be, a highlight or a
  cast shadow never).
- Measure every paired limb against its twin, its girth at several stations, taken at
  the same place on the body (the same distance from its centre line) and not at the
  same fraction of a bone: joints placed unevenly make equal limbs measure unequal.
  Leave overlapping layers (a skirt panel, a hip plate) out of a limb's section. On a
  body of open parts (bare bones, wraps, separate shells) say which outline of the cut
  is being paired before reading a difference as a defect. Even out in the build what
  really differs.

Gate: a still of the bare mesh beside the roster's best body, front and three quarters,
at the manifest's height. Check the triangle count and the texture size against the
budget, and the paired limbs against each other: a few percent apart at most.
For a repaint, compare the decoded atlas under the vertex colours on both rungs.
At match size in the game's light, check the head, shoulders, hands and weapon on
dark and pale ground. Check both team colours and the earned skin.
For cloth, check the final shader for additive light on interior folds.
Project the posed triangles across the split on both meshes during the
deepest bend. Check the overlap against both legs through recovery.

## 5. The skeleton

Two routes, chosen from the brief:

- The generator's biped rig, when the body is a plain biped with nothing of its own to
  move. It ends at the wrist: add finger bones (`own_body.fists`) or the hands stay open
  in every clip.
- A rig of its own, when the body has cloth chains, a bow, a tail, or proportions the
  automatic rig does not fit (`scripts/ashvyn_rig.py` is the model).

Either way: one non-deforming `Root` on the floor between the feet, a pelvis, a spine of
at least two bones, a head, clavicles, three bones per limb, hands with fingers, feet.
A limb that rolls about its own length (upper arm, forearm, thigh) carries twist bones
along it, and joints sit alike on both sides. Cloth and hair get their own chains. A
rigid link that carries two parts which must move apart (a hand on a straight arm, a
foot on a shin) gets its joint before any gesture is made, and each palm, sole and cuff
has a named owner. On a creature, name the limbs that carry its weight, the limbs that
strike and the parts that carry it through the air: each gets the independence its
gestures need, and what it casts from sits on the part that makes the gesture. Names
are stable and sided (`.L`, `.R` or `L_`, `R_`): tests and the manifest look bones up by
name, and the loader strips dots.

Gate: the rig imports, has exactly the bones the brief needs, and the rest pose is the
generation's own pose. Each joint sits on the centre of the limb's section at that
place, and paired bones are as long on one side as on the other: a pivot off the centre
caves the skin in as soon as the joint bends, on that side only.

## 6. The skin

- At most four bones per vertex (the format's limit; more is dropped at export),
  normalised after any pruning.
- Automatic weights are a start, never the result. Expect the armpit to bleed into the
  chest and loose cloth to follow the wrong leg. A rigid part (a pauldron, a horn, a
  buckle) follows one bone at full weight: every face of it, proven, before its
  section is measured. A part repeated on both sides (a wing, a plate, a horn) is bound
  by name, each one: check the owner of the second as well as the first.
- Armour over a hinge is measured twice: the plates alone, then the hinge with the
  faces that cross it.
- Pose the body through the extremes and look: arms overhead, arms crossed, a deep
  squat, a wide lunge, the spine twisted, the head turned.
- Shoulders, hips, elbows and knees keep their volume. Cloth follows the limb it hangs
  from and no other. Nothing stretches into a spike.
- Twist bones own the limb's skin in order along its length, the same way on both sides.
- Influences repeated on one joint are combined before export, and the exported file is
  read back into Blender: its longest deformed edges are checked as well as its sections.
- A cut through a sleeve, a satchel or a hanging panel says which faces it includes:
  repeat it without the garment before a loss is put down to the limb.
- On a body of rigid shells, each shell is cut at fixed planes in its rest frame, every
  triangle has one owner, and a moving shell is checked against its neighbours away
  from where it attaches.

Gate: the extreme poses render clean from front and side, and measure: cut each limb
across at several stations in each pose, a section keeps the area it has at rest, to
within a tenth. When one collapses, find which motion does it before touching anything:
pose the bend alone, then the roll alone. Fix the pivot or the weights here, not in the
clips: no clip is authored on a skin that has not passed.

## 7. The clips

The clips the manifest plays: `Idle`, the run, the attack, one cast per key, `Hit`,
`Death`, and a windup when the kit charges.

- Each clip is written down in numbers before it is keyed: its length, loop or
  one-shot, the time of its beat, its feel in a line.
- A generated clip is a draft. A motion library is a reference for weight and timing.
  The shipped clip is authored on this rig: pose to pose, with inverse kinematics for
  the limbs, the way `scripts/ashvyn_motion.py` does.
- Every action: anticipation, the beat, follow-through, recovery. The release frame is
  written down and lands on the sim's number; the manifest's `authoredTiming` says where.
  The pose is measured on that frame, not at the clip's peak: how far the hand or the
  weapon has come when the sim acts. A gesture that arrives after its shot is late.
  Block the contacts, the impact and the recovery first, and add what trails (cloth,
  head, a tail) after. Reading at the match camera and a quick recovery matter more
  than a long anticipation.
- The game moves and turns a champion; a clip does neither. A turn or a step authored
  into a clip is applied on top of the game's own.
- A gesture is the whole body's. Between the anticipation and the beat the hips shift or
  drop, the spine leans or turns, the head follows and the feet take the weight. A clip
  in which only the arms move reads as a post. Measure it: per clip, how far the pelvis
  travels and how far the chest leans and turns away from the idle. A measure of
  motion carries its sign: for a dash, the head's lead over the pelvis along the travel,
  less the idle's, at takeoff, halfway and landing. A body that leans back fails. A
  small body's gestures are measured on screen, in pixels at the match camera, beside
  another body of its size, from the ready pose: drawing a weapon does not stand in
  for the gesture, and what is small in the world is made larger in proportion. The
  hands and the weapon are left out of that travel on every body: it is the pelvis,
  the chest, the shoulders and the head that are measured, on the release frame and,
  where the body recovers during a travel, at its strongest pose as well. The bodies
  the roster is measured against take the same gate.
- A clip plays under what the game does meanwhile. A dash carries the body across the
  ground while its clip plays: the body leans into the travel, and the clip lasts the
  travel. A spell the sim fires at once has its release inside the first two ticks. A
  move order, a new facing or a hit arriving mid-clip must not leave the body standing
  in its idle.
- The idle's first frame is the stance and the rest pose of everything held: change it
  and every grip moves.
- Read a walk from the front, the side and the back, eight frames to a stride.
  Take the angle of each upper arm to the downward vertical in the front view,
  shoulder to elbow, least and greatest. Take each wrist's travel fore and aft
  in body space as a fraction of standing height. A free hand swings a sixth to
  a quarter of the height, against the leg on its side. A hand bearing weight
  has its own travel. Follow its elbow too. It must come down beside the ribs.
  Watch the heel take the weight and the toe give it up. Measure the drift of
  the point bearing the weight through the roll, between keys as well.
- Trace the free wrist fore and aft through a blow and its return. Count the
  turns of that path and of the upper arm. One counter-swing comes back once.
  A second change of direction needs a second impulse on the sheet.
- On a step into a blow and on the way out, take the lower of the two soles
  between keys on every rung. Unless the body jumps, one touches the floor
  and stays put while the other travels. A planted weapon can hide two
  floating boots.
- At a reach look under the shoulder from behind. The sleeve meets the shoulder
  and the shoulder meets the collar all the way up. At a fall take the frames
  on which the hips, the back and the head land. Follow each hand to rest and
  what it lets go of to its own landing.
- Measure the two widths from the neck to the outside of the shoulder pieces
  through the idle and the stride. On a matched pair they agree within a
  twentieth. Look at the textured join too. A closed joint can still show
  a ball of plain lining where there ought to be a sleeve.
- On a two-handed lift take the distance from each palm to the shaft, from
  before the first rising frame until that hand lets go. Read the face between
  keys as the shaft turns. For a short blow include the frame before contact
  on the sheet. Eight frames spread over a clip can miss the whole lift.
- Sight along a fallen body from the feet. Compare the height of the cloth
  with the thickness of the chest and follow both lips of a split hem down.
- Loops close with no seam (`close_cycle`) and last a whole number of frames.
- Locomotion is in place horizontally and keeps its vertical bob and sway. Measure the
  speed at which the feet plant (`plant_speed`): that number is the manifest's
  `runSpeed`, and it must sit near the champion's move speed.
- A gesture starts where the idle stands (`start_over_idle`), or the crossfade slides
  the body.
- A roll about a limb's own length is spread along its twist bones. A shoulder and a
  wrist turn; an elbow and a knee are hinges and carry none. A roll left whole on one
  joint wrings the skin there and the limb reads thin.
- A strike reaches where the sim hits. At the strike frame the weapon or the fist is
  at the target's edge (the sim's range, edge to edge), and no part of the swing
  sweeps far beyond it: the picture does not lie about reach. Two numbers: at contact,
  how far the striking surface is from the aimed point, across the aim line as well as
  along it; and the widest radius of the whole swing. What the renderer adds on top (a
  lunge, a lean) is counted with the clip.
- A charge is measured at its full travel, at three quarters, at half and at a quarter:
  a shorter one shortens each planted step as well as the time it lasts.
- A gesture made in a stride runs on two clocks. The planted foot is followed through
  the gesture's first frame, its release and the return to travel: the trigger never
  restarts the step.
- A second press of a key can be a gesture of its own. Follow it from the sim's event
  through the snapshot to the mixer, and play both presses while the first one's
  effect is still showing.
- Every gesture is in the file. A loader that rewrites a clip's rotations at run time
  makes a gesture no checker can read.
- A melee contact is measured on the posed striking surface at the sim's windup,
  standing and in a stride, at the base cadence and at the fastest the kit reaches,
  the empowered strike included, on both rungs. Reach is found in the step, the hips
  and the shoulder before any limb is lengthened.
- No foot passes under the floor, on the plant or on its way back. The sole is measured
  between the keys as well as on them: where the foot rolls onto the toe, interpolated
  rotations can carry it under the floor while both keys clear it. Sample the skinned
  soles through the whole stride on every rung, several times a frame; write down the
  lowest point, its foot and its frame, and check the plant again after the repair.
- A flyer gives its clearance above the ground through both loops and through its
  fall: its lift, its wings and whatever carries it return together, and it ends on
  the floor like any other body. A body that jumps gives its signed lead at takeoff,
  halfway and on landing.
- The fall ends on the floor, inside the body's own footprint, with no cloth or limb
  under it.

Gate: the exported file read back into an empty scene (bones, clip names and lengths as
authored), a contact sheet of every clip beside the same beats of the roster's best body, and
a checker that samples every frame (`scripts/check_ashvyn.py` is the model): loop seams,
ground clearance, foot drift while planted, limbs through the body, the grip, the
release, and each limb's sections against the same sections at rest. Then each gesture
played through the game's own mixer at the sim's timing (standing, under a move order,
through its dash, through a turn and a hit): the poses a player gets are the poses of
the contact sheet, and the same signed measures hold there.

## 8. What it holds

A weapon is its own mesh, a few thousand triangles, authored with its long axis up and
its grip at the origin. Two routes:

- Embedded in the body's file and animated with it. Use it for anything two-handed,
  drawn or bending (a bow, its string, its arrows): the grip follows the palm on every
  frame and the weapon's own motion is keyed.
- A manifest prop on a hand bone, for a one-handed weapon that only follows the hand.
  Anchor it on its authored origin, put the grip at the palm (hand bones sit at the
  wrist), and give it a stowed mount if it leaves the hand out of combat. A weapon that
  changes mounts travels between them: follow its two ends on every drawn frame
  through the draw and the return, under move, fire, move at the fastest cadence and
  through a hit after a long idle. It is seated by the release and stays seated
  between shots.

Whatever a key launches leaves from the weapon. The manifest names the node it leaves
from and the estimate used when no rig is at hand, and both are measured again whenever
the body's size or stance changes. On the tick the game spawns it, the first drawn
position of an arrow, a bullet or a bolt is at that exit, to within a hand's width, for
the attack and for every key, whichever way the champion faces. The exit is read off
the posed weapon on that first draw, after the turn, the pose and the effects, once: a
launched thing does not follow the caster afterwards. One shaft at the handoff: the one
on the string gives way to the one in flight.

Every ranged attack, every skillshot and every launch an effect draws is listed, key by
key: it names its exit, or it is written down as rising from the ground or as an area,
with its reason. The tolerance is the width of the posed hand or weapon at the body's
size, not one number for the roster.

A weapon grows where it is built: when its body changes size, its file is rebuilt at
the new size, never stretched by the manifest.

A grip is read with the whole parent transform removed first, and looked at in the
match scene, which is mirrored, and in a presentation scene, which is not. It is proven
by contact, not by an offset: on every keyed frame and on both rungs, the held thing's
triangles touch the parts named for it (each palm, the shoulder for a stock) and clear
the parts named for it (the face, the belt, the legs). The hand that makes a gesture is
the hand the shot leaves. Both ends of a long weapon are checked against the body
through the stroke, and a thing held to the mouth is measured at the mouth: a right exit
does not prove a right grip. The rest grip is taken once the body is attached to the
scene that will draw it. For a fast two-handed strike, measure the supporting palm
between keys through the fastest part of the arc, including the drop into contact.

Whichever route: the weapon is checked in every clip, not in the idle alone. Which way is
up, which way is forward, which hand, where the second hand is, and that it never crosses
the face. A test pins its orientation (`tests/champion_grips.test.ts`).

Look at the full length of what it carries from straight in front and from the side
through every loop. A staff that bears weight swings fore and aft. From the front it
stands beside the shoulder, its foot no farther out than the elbow. Clear the head
by where the hand takes it. For each loop write down the allowed sideways lean.
Read both ends in the body's frame, take the angle from upright in the front view
and pin the worst value in a test. Sample between keys, across the seam and through
the game's fades into and out of a gesture on the move. Check the plant in world
space. A hand that keeps its grip says nothing about where the other end goes.

Gate: stills of idle, run, attack, each cast and the stowed pose from the match camera
and from the side, the orientation test green, and in the game's renderer the first frame
of each launched thing measured against the weapon's exit: four facings, standing, on
the move, after a turn on the last tick, on raised ground.

## 9. Clothes

- Cloth that only follows the body stays in the body's mesh and is weighted to the limb
  under it.
- Cloth that must swing (a cape, a skirt, sleeves, hair) gets its own bone chain,
  weighted by distance along the cloth, and is keyed with a delay behind the limb.
- A cape that only has to follow rides the spine. For sway, three chains: left, centre,
  right. Nothing is simulated while the game runs: chains are keyed in the clips.
- Look along the top of a cape as the far hand reaches across. Measure the
  two corners against the back in chest space. A sewn edge stays within a
  fiftieth of standing height. Measure the bend of the last link against
  the one above it on each step. Try the reach over every phase of the walk.
- Weld the splits in the paint before counting loose pieces on both rungs.
  Cut the cloth and the leg at the same heights above and below the knee.
  Judge the space between the surfaces where the cut crosses their edges.
- On a split skirt, compare the width and depth of the same panel at the knee,
  halfway down and near the hem in the deepest bend. Look from the front for
  the slit and from the side for the fall of the cloth. A clear leg can still
  carry the skirt back under the knee.
- The part that shows the team wears its own mesh, named in the manifest's `teamMeshes`.
- Recheck every cut joint after any pose change, and the hem against the floor on every
  frame of the fall.
- Intersections are counted on the free panel, apart from the seam it hangs by: say
  where the line was drawn, the worst frame of each pair, and keep a close picture of
  what remains.
- A panel is never cleared of a limb by moving it away from the limb. It follows the
  limb it hangs from more closely, or the intersection stays and is written down. A
  knee inside a panel is seen by nobody; a robe that stands out like a bell is seen by
  everybody.

Gate: the run and the fall from the side and from behind: no stretch across a joint, no
cloth through a leg, nothing under the floor. And the shape: plain captures at the match
camera before and after, standing and on the move, at eight facings. The outline's area
and width stay within a twentieth, and the limbs show in the frames where they showed.
When the brief asks for a new carry, the outline is measured twice, with the held thing
and without it: the part that is meant to change is named, and the rest holds. A gesture
given to the whole body changes the outline at its release and gives it back: show the
release and the return beside the shipped gesture, and the standing and travelling
outlines keep their gate. A robe follows the hips through its own chains, with its delay.

## 10. Export, the light rung, the manifest, the tests

- Export from the script. Clips take the names the manifest plays. Sizes stay inside the
  budget.
- Packing is the last step of every build (`scripts/pack_body.py`,
  `docs/body-packing.md`), never a pass run by hand afterwards. A channel at rest
  carries no keys; a pose held away from rest keeps its first and last key; a moving
  channel keeps every sample; removing a channel never shortens a clip. The file
  carries only the pictures the game draws, each stored once: an opaque painted
  surface is a JPEG, a mask keeps its alpha, and a picture is as large as the largest
  view the game gives the body needs, measured in pixels, never guessed.
  `tests/body_packing.test.ts` holds every shipped body, prop and creature to it.
- A packed file is compared with the unpacked export before it ships: every joint's
  world matrix at 60 samples a second and on each clip's last frame, and across the
  fades the game plays (standing to moving, moving to the attack, the attack back to
  standing), within 0.00001 at the largest scale the body is drawn at. A picture that
  changed its encoding or its size is compared at eight facings at the match camera
  and from the closest view the game gives: mean difference per channel under 1 of
  255, under 2 from close, no seam, banding or shift of colour.
- The weight is written down at every export, before and after packing: raw bytes,
  gzipped bytes (what a far player waits for), tracks, the JSON chunk, each picture's
  size. A body is downloaded by every visitor before their first match, and each of
  its tracks is evaluated on every frame for every copy on screen.
- A body of one skinned mesh gets a light rung (`scripts/build_body_rungs.py`). It is
  another mesh: its sections are measured again, and what touches the floor in the fall
  is kept through the reduction.
- The manifest entry: clips, `spellClips`, `authoredTiming`, `runSpeed`, `muzzle`,
  `teamMeshes`, `props`, `portrait`, `lite`. `spellClips` gives each key a clip of its
  own: a body whose keys all play its attack is not finished.
- `height` is the stature the brief wrote, at the made bodies' scale. It is never copied
  from the body this one replaces. What hangs on it moves with it: the bar, the muzzle,
  the speed at which the feet plant, the size of what it holds, and the framing of the
  pick stage and of the portrait: project the posed silhouette into both cameras and
  name any crop that is meant. At a new size, compare the footprint and the swing with
  the sim's radius and range again, and look at the body from close: a body drawn
  larger than it was made shows its facets. Whether a body holds at a size is found by
  drawing it at that size, never guessed.
- The bar sits just above the silhouette the body holds standing and on the move, at
  the match camera, as far above it on screen as the roster's other bars are above
  theirs. What always stands above the head (a wing, a crown, a weapon carried upright)
  counts as the body. What a strike raises for a moment may cross the bar: a bar lifted
  clear of every swing floats far from its champion.
- The bar's gap is measured at eight facings, never at one. A part that reaches up the
  screen only as the body turns (a tail, a wing tip, a weapon held level) crosses the
  bar at those facings, and that is written down with them. The bar is set so that the
  gap is the roster's margin at most facings: raised clear of such a part at its worst
  facing, it floats over the body at every other.
- At each crossing, draw the game's own plate over the posed body and say which part it
  hides. A held thing that crosses is carried closer before the bar is raised, and its
  other end is checked against the floor and the returning foot. Sample the whole
  return step against the lower edge of the strip at desktop and phone heights.
  At the centered camera each vertex reaches its highest screen position when its
  horizontal offset points directly away from the camera.
- A body longer than it is tall gives its length, its standing head height and the
  span of its planted feet beside its height, and its place in the lineup is written
  with those.
- The tests that pin a body are extended in the same change (`reference.md` lists what
  each one needs): the body joins `OWN_BODIES`, its stance, its grips and its timings
  are pinned against the shipped file and the sim's numbers. Before a body is handed
  over, every test file that names the champion or one of its files is run, not only
  the ones the change touched.

Gate: `pnpm check`, `pnpm lint` and the body's test files pass, and the lineup is
measured: its standing height at the match camera against the roster's, where the brief
put it.

## 11. The spells

- Describe the effect in layers before building it: what it is for, its shape, its
  colour, what it is attached to, its timing, its strength.
- A spell's shape is built in Blender in world units at the sim's own numbers (its
  radius, its reach, its speed), facing -Y, and grows through shape-key poses.
- Material names say how the game draws each part; every node says what it is.
- The file is preloaded with the models, and a test ties its numbers to the sim's.
- The gesture and the shape are made together: the shape leaves the hand on the release
  frame, from where the hand is. What is held follows the hand; what is released stays
  where the world put it.
- A cast that is cancelled leaves no effect waiting to play.
- A flash, the first segment of a trail and the length of a tracer start at the exit:
  no tail lies over ground the shot has not crossed yet.
- A contact's flash, dust or gravel starts at the posed striking surface. An area keeps
  the centre the sim gives it. The two points are checked apart.
- A wave or a wall gives the height of its lowest point above the terrain on its first
  draw, in the match and in the pick preview, on raised ground too.
- A light held on the weapon through a charge follows the weapon and does not move the
  release: the held thing and the launched thing are checked apart.
- An effect never hides the body it belongs to. After the effect's tick the body's
  meshes and their parents are still drawn, with effects full and reduced. A copy left
  behind stays behind.
- It reads by its outline, its value against the ground, its timing and its place
  before it reads by its glow.

Gate: the cast on the presentation stage, frame by frame: the hand, the shape and the
sim's effect start together. Then the same view with the effect off and on, at the match
camera's zoom.

## 12. Looking at it

Nothing is done until it has been seen where players see it. A generation that
succeeded, or a handsome render, is not a body in the game.

- Blender stills beside the best body of its family (`scripts/body_stills.py`).
- The dev gallery, the champion alone and in the lineup, at the match camera, at a
  desktop size and at a phone's size.
- The presentation stage for the standing picture, the stride and each key
  (`scripts/present_champion.mjs`).
- The match's own ground and light, near and from the match camera, standing, striking
  and casting: `scripts/body_in_game.mjs <id> <out.jpg>`. Look for a body lost on dark
  paving, cloth that shines like metal or turns to glass, a spell's light that washes
  its colours out. Blender shows none of these.

Look for: a face that reads, hands that hold, feet that plant, a weapon the right way
up, cloth that falls, a release that lands with the effect, and nothing that reads as
unfinished beside the rest of the roster.

Then play it as a player does, in the game's renderer, at the match camera and at real
speed, and answer each line with a picture or a number:

- In the lineup, does it stand where its design puts it among the others?
- The attack and each key, cast standing, on the move and mid-turn: does the whole body
  act, and at once?
- Each thing launched: is its first frame on the weapon?
- Each effect: does it start on the gesture's beat, from the hand or the weapon?

Replay it in the game's own order: the snapshot, the cast, the pose, the effect, the
draw. Keep the first draw and the ones after it. Replay an attack on the very tick a
spell fires, apart from a turn at the attack's windup, in the match and in the pick
preview. A held gesture starts on the cast in the preview as it does in the match, and
where a body lands, the body, the effect and the destination agree. A dash is played
through the online mirror as well as the local sim: its first visible step, the end of
its flight, a journey that fits inside one snapshot. What the snapshot says of a unit
in flight never tells where it will land. A dash that begins and ends inside one
snapshot gives its landing cue once. Beside the match-camera sheet, keep one close
picture of the contact that matters, both measured points marked, with their distance:
the contact is measured against the painted surface, apart from the named exit.

Gate: every line answered. A line that cannot be answered on this machine, a thing with
no anchor to measure, a case that was not played: each is written down as not seen,
apart from what failed, never assumed.

Then someone who did not make the body looks at the same pictures, told nothing of what
was tried or why, with the roster's best body beside it under the same light: every clip
from the front, the side and the back, and the sheet of the match's light. Whoever made a
body has looked at it too long to see it. What they notice at once goes back to the stage
that made it, and they look again; the body ships when they notice nothing.

## 13. What ships with it

`CREDITS.md`, `docs/<id>-model.md` (sources, the numbers measured, what to recheck after
a change), `docs/design/own-bodies.md`, and a News entry with a real picture of the body.

## When a defect gets through

A defect someone sees in the game means no gate measured it. The repair is three things
in one change:

- the defect, fixed at the stage that made it;
- the measurement that would have caught it, added to the body's checker and pinned by a
  test on the shipped file;
- this skill, given the rule: the stage's gate, and a line in `pitfalls.md` once the
  cause is proven, not guessed.

Then the new measurement is run over every other body of the roster: a defect found on
one is looked for on all, and what it finds is listed with a picture. That holds for a
gate too: one written for a later body is run back over the earlier ones, the roster's
best included.

A repair is looked at beside the shipped body, same frames, same camera, before its
numbers are believed. A measure that passes while the body looks worse is the wrong
measure: say so, and measure what the eye saw.
