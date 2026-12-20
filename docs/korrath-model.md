# Korrath, the Bulwark

A 4.70 tall wall of iron and masonry. The closed right fist carries the maul,
the left carries a tower shield. The game supplies translation and facing.

| Action | Weight and contact | Clock in seconds |
| --- | --- | --- |
| Attack | Sit back, lift the head of the maul, drive down over both boots to the target edge at 2.55, rebound | 0.35 at base cadence, scaled to the current windup, 0.875 total |
| Shield Slam | Wind behind the shield, turn the left shoulder forward, shove the rim into the five unit cone | Held for 0.30, recover by 0.75 |
| Iron Wall | Sink on the right, stamp the maul down beside the boot, rise with the wall across the aim | Instant terrain, contact by 0.083, 0.625 total |
| Earthgrip | Pitch forward, cut the stone ahead and haul the haft back to the hip | Instant fissure at speed 20, contact by 0.083, 0.75 total |
| Earthbreak | Compress, drive up behind the shield, tuck both boots and land low at the centre of the three unit shock | 0.40 to takeoff, up to 0.50 in flight, recover by 1.375 |

Idle breathes over two seconds. A stride lasts one second. A brace loops
during a held windup. A hit rocks the head back and settles within 0.35.
Death folds the knees and rests the armor on the floor within 0.55.

## Rebuild and checks

There is no Blender master here. The inputs are the shipped Meshy rig and its
existing reduced geometry. From the project root, run in order with NumPy
and Blender 4.2 available.

```
python3 scripts/build_korrath_body.py
python3 scripts/check_korrath.py
blender -b --factory-startup --python-exit-code 1 -P scripts/check_korrath_grips.py
```

The builder also accepts input and output directories. It replaces the tracks
and preserves the mesh, texture and inverse binds. It marks the weight repair
so a second run leaves identical bytes. To start from the original weights,
use both GLBs from e3dca239. Keep the paired light file. A fresh decimation
is a different mesh and requires new section, sole and collision checks.

The 24 joint skeleton has closed sculpted fists and rigid plates, without
finger or twist chains. The shoulder pairs differ in length by 0.03 units.
A bend without roll reduced a thigh section to 61 percent. The joint weights
on the armor were too soft. The boot heel also shared almost half its weight
with the shin. Keep the bevel on the foot. The checker cuts the limb plates
at quarters and repeats the loss check including faces across the hinges.
Exclude overlapping breastplate triangles from the upper arm.

At 3.65 units per second each boot plants for twelve frames. The maul lands
on the aim line at 2.55. The mirror of the match scene must cancel before
the wrist rotation is extracted. Check both the reflected match and the
unreflected card after changing a grip. Iron Wall's dust follows the corner
that touches ground. Earthgrip remains a ground fissure. The preview and
match both start the two held gestures on the cast note and shorten only
the airborne part of Earthbreak for a closer destination.

At contact the maul reaches 2.548 and its largest radius through the
attack is 2.602. The plate sections retain 97.8 to 108.7 percent of rest
area on the full mesh and 93.4 to 101.9 percent on the reduced mesh.
The floor clearance of the resting boots is 0.005 on both.

## Carry and fall

Keep the kneeling finish. The Bulwark folds behind his upright shield.
The knees and boot edges take the weight within the stance, with the
head down at 1.96 and the hips at 0.94. The right hand settles with
the hammer at frame 11. Its lower edge finishes 0.007 above ground.
The shield stays braced in the left hand.

The walking wrist now dips the head of the maul out of the plate at
45 degrees. Ease the pitch as the right boot swings forward. A constant
dip caught the boot at frames 7 and 8. At bar height 7.28 the gap at
45 degrees is 0.6 px at 900 px. The intentional outline change is
limited to the arm and maul during travel and the end of the fall.
