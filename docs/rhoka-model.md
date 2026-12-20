# Rhoka, Wildclaw

A low russet hunter with a dark tail and ivory claws. At 2.45 to the
crest she stands above Vesk (2.2) and below Ysmer (3.9), but measures 5.77
from snout to tail in bind. This puts a skirmisher's long body beside
the grown fighters without lifting the jaw above their shoulders.
The hind feet carry the weight. The front pair strike.

| Clip | Weight and beat at 24 frames per second |
| --- | --- |
| Idle | Shift over planted toes with a delayed tail, 40 frames. |
| Run | Drive alternate hind feet through 14 frames at 3.8. |
| Attack | Coil left then snap the right talon across the centre line. Frame 8 of 18 meets the 0.35 second windup at 2.46. |
| Pounce | Stretch the neck and tuck the legs. Leap up to 6 at 18, plant on frame 8 of 18 for the radius 2 hit. Shorter leaps shorten flight. |
| Savage Sweep | Load the far shoulder then sweep both claws around the body. Frame 7 of 19 ends the 0.30 second windup for the radius 3 burst. |
| Primal Howl | Lift the jaw and flare the forearms. Frame 2 of 16 for the instant radius 3.6 slow. |
| Apex Frenzy | Hunch into a low guard, whip the tail out. Frame 2 of 18 for the instant five second buff. |
| Hit | Check the head, recoil onto the rear foot, 9 frames. |
| Death | Fold the haunches and lay the jaw down, 13 frames. |

## Rebuild

Run `node scripts/build_roster.mjs rhoka` over the library velociraptor.
The builder mounts Talon at the tip of the middle claw and paints the
hinged shells before baking `rhoka_motion.mjs` with `painted_motion.mjs`.
Both distances use the same file. Run `scripts/check_creatures.py` in
Blender for sections and contacts. Check the stride and landing through
the mixer with `tests/rhoka_motion.test.ts`.

The old swing reached 1.51 forward at contact including the body shove.
The new claw reaches 2.46 with the hips driving it. The two hind feet
span about 1.06 at rest inside the 1.32 diameter. The long tail is
outside that circle. The bar at 5.72 clears the projected silhouette
by 6 to 15 pixels at 900p in idle and run.
