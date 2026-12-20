# Nisk, the Hushdart

A brush goblin with a long reed. The smallest silhouette stays at 1.55.
The black seam below the nose marks the lip. The flared end meets it
for each dart and the other hand cups the reed from below.

| Gesture | Motion and clock at 24 fps |
| --- | --- |
| Idle | Breathe low under the fronds for 36 frames with the reed off the right thigh |
| Run | Scurry on alternating toes at 3.7 over eight frames |
| Attack | Lift, brace and spit forward at 0.35 seconds. The windup shortens with attack speed. Range 5.6 from the edge |
| Pepper Dart | Drop forward and snap the reed to the lip by frame 2. Instant dart from the rim, speed 24 for 8.5 |
| Hightail | Pitch forward and sweep the free arm back into the sprint on frame 2. Immediate speed bonus for two seconds |
| Bittertip | Turn across the waist and dip the reed into the green spray on frame 2. Darts carry venom for five seconds |
| Sourpods | Squat and pitch the free hand forward on frame 2. The pod appears at the chosen spot within 6 and arms after one second |
| Hit | Recoil away from the tube and settle over nine frames |
| Death | Roll back off the toes and let the tube settle beside the shoulder over 13 frames |

## Rebuild

Run `node scripts/build_roster.mjs nisk` with the library goblin installed.
Keep the root correction when sampling the source idle. The builder
splits the painted arm at the cuff and assigns the palms and toes to
their end bones. On the original straight link the sleeve crossed
the jaw at the shot and the toes followed the shin under the floor.
The independent leg roots keep the same step across cast and shot
releases. The shoulder opens at the brace. Measure the mouthpiece
at local Y -0.22, the support under the wrap and the rim at 1.13.
The spray starts on E and the flash meets the dipped rim two frames in.

Check with Blender in background mode using `scripts/check_painted.py`.
Both distances draw the same two painted meshes. The armature object
turns the evaluated mesh a quarter turn relative to its bind vertices.
Apply that transform before checking the floor and the reed.
