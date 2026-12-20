# Torv, Stonehorn

The 4.25 stone colossus carries the crown on the head and the copper wings
on the chest. The fingers and the stone cuffs move with the fists.

| Action | Weight and contact | Clock in seconds |
| --- | --- | --- |
| Attack | Coil right, turn the shoulder in and put the right knuckles on the target edge at 2.52 | 0.35 at base cadence, scaled with the windup, 0.75 total |
| Horn Charge | Crouch and tip both horns forward, drive through the moving charge, plant in the two unit landing burst | 0.25 windup, up to 6 / 13 in travel, one second total |
| Challenge | Draw the fists in, rise and throw the arms wide with the three unit taunt | 0.25 windup, 0.75 total |
| Tremor Stomp | Load the right leg, lift the left and stamp into the 3.2 unit ring | 0.30 windup, 0.75 total |
| Faultline | Drop the shoulders and hammer both fists down the aim line | Instant ground wave at speed 18, hands down by 0.083, recover by 0.75. The echo follows after 1.5 |

A breath takes two seconds. A stride takes two thirds of a second. Brace
loops during a held cast. Hit rocks back over 0.35. Death settles in 0.55.
The sim moves the body through the charge.

## Rebuild and checks

Run `node scripts/build_roster.mjs torv` on Node 22. It reads the shipped
`demonalt.glb` skeleton, builds the painted plates and calls
`scripts/torv_motion.mjs` before export. The Torv branch replaces the
library motions including the fall. There is no separate light mesh.
BodyPaint and Mantle are both skinned and the same pair plays on both
settings. Repeating the build gives identical bytes.

The boots are children of Root. Solve the knee towards each boot and
keep the greave cap inside its collar. Five ground contacts carry the full
charge. At 3.7 units per second each walking boot plants for eight frames.
Bind the two copper wings explicitly to Torso. The previous loop carried
the first thumb binding into the second wing. Keep the crown on Head.
Each stone face belongs to one rigid joint. The section check in
`tests/torv_motion.test.ts` measures the area scale of each plate across
all keys. Run it with `tests/colossus_scale.test.ts` after rebuilding.

The punch reaches 2.516. Its farthest vertex through the swing is 2.521
from the origin in plan. Standing sole clearance is 0.008. The charge
adds 0.65 to the head's lead at takeoff and 0.77 at landing. On short
charges the mixer fits the boot and leg tracks of this actor alone to
the distance between takeoff and landing. Check the five plants at a
quarter, half, three quarters and full reach after changing those keys.
