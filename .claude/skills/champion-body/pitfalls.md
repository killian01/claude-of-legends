# What went wrong once, and the rule that came out of it

Each line is a defect that shipped or nearly did. Read the part for the stage you are on.

## Generation and the mesh

- The generator's rig faces +X and the game expects +Z: check the facing and the run's
  first key before anything else.
- The glTF exporter follows a rig's children whether the scene holds them or not: delete
  the raw generated object outright, do not hide it.
- Wood and other dark colours authored as display values come out pale: colours on a
  prop are linear values.
- Sabran's oak almost disappeared when the game multiplied its grain by a second
  dark colour on the vertices. Check the product on the actual mesh. Bright flecks
  on every cloth ridge also vanish at match size, leaving the coat dark.
- An opaque skirt looked transparent because the toon and spell rims lit every
  crease. Test the final shaders as well as the exported material. A separate
  opening survived only on the light mesh where reduction removed the overlap.
- A staff of 9,492 triangles in nine materials was rebuilt at 2,046 in four: a held
  thing stays a prop's weight.

## The skeleton and the skin

- One arm read thinner than the other in a guard and lost a third of its section at
  the elbow. The roll was blamed first. Posing the bend alone, then the roll alone,
  showed the bend did it: the elbow's pivot sat off the centre of the arm and the skin
  was shared unevenly across the joint. Isolate each motion before fixing anything.
- The same two arms, cut at the same fraction of their bones, differed by a tenth in
  girth; cut at the same distance from the body's centre they were the same. The
  joints were placed unevenly, not the flesh.
- A skirt panel and a hip plate over the thighs made two equal legs measure unequal:
  leave overlapping layers out of a limb's section.
- Twist bones keyed at rest in every clip leave a limb's whole roll on one joint. Share
  it along the limb, and keep it off the elbows and the knees.
- The light rung lost the vertices the fall rested on, and its joints moved with the
  reduction: it is measured again like a body of its own.
- A generated rig ends at the wrist, so the hands stand open whatever the arm does: add
  fingers and key their curl in every clip.
- The importer guesses a leaf bone's direction: read the hand's axis from the mesh.
- A flyer's fins were bound to its wing roots and the pearl it casts from followed its
  neck: neither could make a gesture.
- Two robes were cleared of the legs by pushing every panel away from them. The count
  of intersections went to zero; the outline grew by a quarter standing and about
  doubled on the move, and the stride could no longer be seen. The numbers passed and
  the bodies were worse.
- A limb's section fell to a tenth of its rest area in one clip of a body that had
  shipped for weeks: it was made before the gate existed and never taken through it.
- On a painted body the hands belonged to straight arm links and the feet turned with
  the shins: bringing a tube to the mouth drove a sleeve through the jaw.
- A body built in a loop over its parts gave a second wing and a chest plate the
  binding of the part built just before them, a thumb.
- Armour weighted across a knee let a thigh fall to six tenths of its section on the
  bend alone, and a heel shared its weight with the shin.
- A cloak generated across an elbow or a knee needs the mesh cut there, and that joint
  rechecked by eye after any pose change.

- A sleeve still met the vest through a reach but the back of the old cut showed
  behind it. Sight through the shoulder from the front as well as across the back.
- Both legs cleared a split robe in a crouch. Its front had been pulled across
  the knees and its hem followed the shins. Compare the width of each panel
  above and below the bend and the depth of its hanging edge.

- A cape cleared the legs in the walk and the blow separately. Together a
  thigh went through it. The upper seam turns with the chest and the loose
  end over the legs travels with the stride. Check both clocks together.
- A hanging strip kept every weight and had no edge left joining it to the
  coat after the cut. Count the pieces again after each reduction.

## The clips

- A planted staff passed its own measure with the elbow above the chest and
  the other hand travelling a fiftieth of the height. Measure both upper arms
  from the front and both wrists from the side through the whole stride.
- Cutting a cuff left pieces of the strap on the trunk. Check the owners of
  the faces left by the cut with the arm down as well as stretched out.
- A sleeve touched the collar at the front while daylight showed through
  the back of the vest. Sight across the seam from the side in the high reach.
- A closed sleeve showed its plain lining all the way to the shoulder plate.
  The two meshes touched, but the plate had followed the elbow off the shoulder.
  Watch the textured join on the way up as well as at the top.
- A fallen skirt cleared the legs and still stood open at the feet. Check the
  height of its front edges separately from the train already on the ground.
- Raw keys sit between frames and the exporter samples whole frames: stretch every clip
  to a whole number of frames.
- The exporter names a clip after the track that holds it: name the track as the
  manifest plays it. When an object and its shape keys both carry a clip, give them
  separate owners or the exporter samples the wrong one.
- A generated run is a sprint: played at a walking champion's pace it slides even at the
  slowest rate. Make it a stride and measure where the feet plant.
- Pinning the hips at runtime froze them on all three axes and the swings read
  weightless: remove horizontal travel in Blender and keep the vertical motion.
- A generated cast starts with a step forward and aside, and the crossfade into it slides
  the whole body: start every gesture where the idle stands.
- A one-shot left clamped at full weight bends every later pose: one-shots fade out when
  they end, and every transition fades something in, or the body shows its bind pose.
- A punch that folded the body at the waist hid the face behind the arm: keep the chest
  up and the head aimed so the face reads behind the fist.

## What it holds

- Hand bones sit at the wrist. A grip placed on the bone put a maul through the forearm:
  place the grip at the palm, measured from the hand's own vertices.
- A prop centred on its bounding box cannot be aligned by moving it in Blender, only by
  chasing offsets in the manifest: author the grip at the file's origin and anchor on it.
- A two-handed weapon that takes the hand's rotation tilts with the raising arm and
  points at the sky mid-aim: fix its pose, or better, embed it and key it with the body.
- The rest of every prop is the idle's first frame. Captured off a clock it drew the
  weapon somewhere new each session; and changing that frame moves every grip.
- Never parent a prop to a bone: these rigs carry scale in their bones.
- A fist that held only its direction let the staff lean with the arm: hold its roll too.
- Steering a bow by the wrist alone sent its lower limb through the knees: let the palm
  turn about the handle.
- A prop left unposed at the file's origin sits half under the floor when the loader
  measures the body: pose props at their first key in the idle.
- A hidden projectile still counts in the body's bounds: park it where it was released.
- A weapon is judged in every clip. A turn that looks right standing can be wrong
  running or aiming, and nothing but a test of its orientation will say so.
- A rifle changed mounts in one frame: its muzzle jumped four units between two draws.
- A lantern, a blade and a muzzle were carried out where the plate is drawn, and the
  plate hid them at two or three facings. Each was cleared by the carry, not the bar.
- A cage cleared the anchor but crossed the bottom of the health strip as the
  shoe came back. A wider plate on a short screen hid more of it.
- Both palms held a staff at the top and bottom of a one-frame plunge. In between,
  the supporting palm left the shaft. Extra poses solved both wrists together.
- A lowered wrist cleared the bar and put the hammer in the path of the returning boot.
- A blade grew with its body through the manifest's size alone. The test that holds a
  weapon to the size it was built at sat in a file nobody had run.
- A caster made its gesture with the free hand while the shot left the other, and its
  staff slid a third of a unit through the palm: the grip had been judged by an offset.
- A weapon's turn was read from two world matrices of the mirrored match scene, each
  taken apart alone: part of the wrist's turn came out reversed, and a clamp on the
  weapon's head had been added to hide it. Remove the parent's transform, then read.

## Spells

- A dash's effect drew a frozen copy of the body over the body for the whole dash: the
  gesture played and nobody could see it. A test even required the body hidden. Judge a
  gesture with its effect on.
- The same dash leaned the body backwards. It had been checked for motion, not for
  direction.
- An arrow was in the game before the cast had turned and posed the archer: its first
  frame came from an estimate at the old facing, with no sideways part, and the
  easing toward the true flight had begun before anything was drawn.
- The weapon was read when the snapshot came in, before the next pose, the turn and the
  cast: on five more champions the shot began a unit or more from the weapon. One
  shared path now reads the exit on the first draw.
- On raised ground the terrain's height was counted twice in the first frame.
- A tracer was drawn at its full length at birth and ran back through the rifle.
- A wave was born more than a unit above the ground it rolls over.
- An effect that was not preloaded with the models appeared only on the second cast.
- A shape built at a size of its own drifts from the sim: build it at the sim's numbers
  and tie them together in a test.

## Reach

- A maul swept five units for a reach of two and a half. The swing had never been
  compared with the sim's range, and drawing the body larger made it plain.
- Eight bodies played one clip for their four keys: the gestures had been judged clip
  by clip, never key by key against the manifest.
- A library sword slash swung a maul, and the renderer added a lunge on top of the
  clip's own travel: the reach was the sum, and nobody had added it up.
- An instant cast's gesture reached its pose half a second after the shot had left: the
  clip's peak was on the beat of nothing.
- A punch stopped half a unit short of its target on the body the others were measured
  against: the reach gate was written after it and never run back over it.
- One of the bodies the roster is measured against cast with its arms alone: its hips
  moved a twentieth of a unit and its torso a pixel on screen. Its numbers had been
  reported in a table and nobody had held them to the gate.
- A stance stood a sixth of a unit above the floor and its walk dipped as far under.
- Two good swings added together sent the free hand back and forth twice in
  the recovery of one tap. Plot the wrist in body space through the return.
  Count its turns as well as the distance between its extremes.
- Two arcing steps shared a clock and both boots left the ground. End the
  first arc before starting the second. Sample the lower sole between keys.
- A sole cleared the floor on every key and went under it between two of them, where
  the foot rolled onto the toe.
- A small body's gestures moved its hips and shoulders three pixels at the match
  camera: right in the world, invisible in the game.
- A flyer's fall ended a third of a unit above the floor it was meant to lie on.
- A pounce pulled the head back through its whole flight: the lead was never signed.
- A loader replaced a library attack's arm rotations at run time: the gesture was in
  no file, and no checker had ever seen it.
- The second press of a key played the first press's gesture online: the sim said it
  was a recast and the snapshot dropped the word.
- One running shot played for every action and the standing aim was rebuilt at load:
  the boots hung a tenth of a unit over the floor through every shot.
- A dash had its flight in the local sim and no word of it in the online snapshot: a
  player online saw the body slide where a player offline saw it leap.

## Pictures

- One frame for many ticks caught a body half in its bind pose, arms out: step the clips
  on every tick when taking a still.
- A side-on stride hid the face and one fist behind the other: the standing frame, alone,
  three quarters toward the lens.
- A dark costume on a dark floor does not read: stand it on pale ground, the hand that
  holds nothing toward the lens so the weapon never crosses the face.

## Size

- A made body took the place of a borrowed one and kept its height: it stood half as
  tall as its peers. Its stills were taken alone, never in the lineup.
- With the height, the old scale also stayed in the stride's speed, the bar, the muzzle
  estimate and the portrait's framing: a height is never changed alone.
- A grown man in armour was left at two thirds of his peers on the guess that his body
  would not hold larger. Drawn at a grown size, it held.
- The bar's gap was measured at one facing. Turned through eight, a long body's bar
  stood a unit over it in profile and its tail crossed it end on; a winged body's
  floated at half its facings; a robed body's sat in its head at every one.
- A bar set above the highest reach of every clip stood three units over a tall body's
  head, because one swing raises the weapon that far. The rule had been written that
  way here. The bar follows the body at rest, not the weapon at its peak.

## Files

- A node renamed by a re-export fails silently in the game: the contract test reads the
  shipped file, run it after every export.
- An exporter keys every bone on every frame of every clip. Bodies shipped at four
  megabytes, most of it bones standing still, and nothing in the look or the tests
  said so: only weighing the file's parts did. Packing runs inside the build, and the
  weight is read at every export.
- Files shipped pictures the game never samples, and one picture twice. What the
  renderer draws of a material is read in the loader (`toLambert` in
  `src/render/champions/assets.ts`) before a slot is filled.
- A picture four times the size of the largest view of its body costs sixteen times
  the memory for nothing seen. Measure the body's span in pixels at the closest view
  the game gives, then size the picture.
- A checker that assigns a sparse action directly in Blender leaves a bone in the pose
  of the action before it. The reader restores missing channels to rest before a pose
  is judged. A tiny local error is multiplied by the body's scene scale: a tolerance
  is set at the largest scale the body is drawn at.
