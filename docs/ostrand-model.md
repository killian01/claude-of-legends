# Ostrand, the Pledgeblade

A knight in steel plate with bronze edges and a crimson tabard. His
long lance-sword rides the closed right gauntlet. At 4.0 he stands
between Ysmer (3.9) and Dain (4.1). The crown and mantle belong to
the silhouette. The ring and standard stay where they were planted.

| Gesture | Motion and clock at 24 fps |
| --- | --- |
| Idle | Breathe behind a low point for 48 frames |
| Walk | Keep the point forward over a 16 frame step cycle at 3.7, faster near the Sworn |
| Attack | Draw up and cut down over the lead boot. Frame 8 of 18 meets the windup at 0.35 seconds, 2.7 from centre |
| Lance Drive | Drive the right shoulder and thrust. Frame 2 of 16, instant shot from the point at 40 for 4.5 |
| Standard | Sink and punch the empty hand down. Frame 2 of 18, immediate radius 3.5 at his feet for 4 seconds |
| Gauntlet Throw | Turn the other shoulder through and cast from the left fist. Frame 2 of 16, instant shot at 24 for 7 |
| Pursuit | On E again within 3 seconds, spring forward behind the blade and land against the Sworn. Speed 18, reach 7.5 less both radii, frame 8 of 16 at full travel against a 0.8 radius target |
| Oathfield | Sweep the point high and open the left arm. Frame 2 of 22, stone rises at radius 5 around him for 4 to 5 seconds |
| Hit | Recoil behind a raised guard over 0.35 seconds |
| Death | Drop to the knees and bow over the lowered blade over 0.55 seconds |

## Build and checks

Run `node scripts/build_roster.mjs ostrand` with the library rig installed.
The builder fits the painted shells in the library idle, binds the mantle
at the collar, then bakes `ostrand_motion.mjs` with `painted_motion.mjs`.
The armory supplies the existing blade. Its guard is transverse to the
cut, its point 1.969 from the palm. Capture the grip in Idle at zero,
in actor space. Preserve the arm directions when changing the cut.
The quillons and pommel need clearance from the forearm on both sides
of the strike. Armour and cloth total under 8,000 triangles, below
the split threshold. The same file serves both distances.

Read back with Blender in background mode using `scripts/check_painted.py`.
Each plate is rigid. The section check follows the owning triangles,
including both leg links, through every half frame. The blade may touch
the right glove and wrist only. The throw and the leap share a key.
The snapshot carries the second cast flag and visible travel so a
blocked leap hands the body back on landing.

## Low carry

The resting blade points 20 degrees below level, turned 12 degrees
outward. The walk carries it 20 to 26 degrees below level. This shortens
the projected blade deliberately. The wrist folds down too, keeping the
pommel off the forearm. Use the same idle rotation in the manifest and
the painted body checker. The point still reaches 2.7334 on contact and
sweeps to 2.8894 at its widest. The bar at 5.37 clears the worst of eight
headings by 2.0 px in idle and 1.3 px on the move at 900 px.
