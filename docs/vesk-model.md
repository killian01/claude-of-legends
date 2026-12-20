# Vesk, the Longshot

A 2.2 unit goblin with a 3.9 unit rifle. The stock rests over the
right shoulder. He keeps his cheek beside the scope, the right palm
on the trigger and the left under the fore-end. The muzzle is the
exit for every round. A sling carries the rifle out of combat.

| Beat | Body | Game |
| --- | --- | --- |
| Attack | Sit into the shoulder, press forward, catch the kick | Base windup 0.35 seconds, then the round to the target |
| Piercing Round | Drive over the front boot into a level sight line | 0.30 seconds, speed 30 along a line of 14 |
| Caltrops | Roll to the support side and dip the hip to scatter the patch | Instant zone within 8 for 3 seconds, pose at 2/24 |
| Backstep | Push off into the travel, tuck the boots and absorb the landing | Instant vault up to 3 at 16, 0.1875 seconds at full travel. Caltrops stay at takeoff for 1.5 seconds |
| Horizon Shot | Settle low on the back leg, twist into the stock and fire from the brace | 0.60 seconds, speed 40 along a line of 120 |
| Hit | Rock back and catch the weight | 0.35 seconds |
| Death | Fold over the stock and sink onto the boots | 0.55 seconds |

The shots hit on arrival. Deadstill and the two distance bonuses
do not delay a release.

## Motion and fit

Idle is a two second breathing loop with the sling. Aim holds the
sights for 32 frames. Carry and Stride share a 14 frame step cycle
at 24 fps and 3.55 units per second. During a moving attack the
legs keep their phase while the trigger follows the attack clock.
The airborne part of Backstep scales to actual travel. The shoulders
and the boots recover over the next nine frames.

The original blend reached halfway into the next joint at the sleeve
and breeches. Even bending alone cut the right upper arm to 55 percent
of its bind section. This skeleton has no twist chains. The elbow
and knee hinge in the plane of the reach. Fit the blend inside the
fold and preserve the hanging panels between the legs. The smallest
section across the clips is 95.3 percent on the full body and 93.4
percent on the light one. The lowest boot clears 0.36 at the tuck.
Check the shoulder, scope, magazine and support palm again after
moving the head. The eye is estimated from the head joint.

## Rebuild

The generated body has no Blender master here. Use the original
two exports and NumPy. Keep both files together. The light mesh
takes the full skeleton and its clips in the renderer. A generic
collapse across the elbows would replace the fitted folds.

```bash
mkdir -p "$OUT/source"
for f in vesk.glb vesk_lite.glb
do
  git show "e3700247:public/models/champions/$f" > "$OUT/source/$f"
done
python3 scripts/build_vesk_body.py "$OUT/source" public/models/champions
blender -b --factory-startup --python-exit-code 1 -P scripts/check_vesk.py
blender -b --factory-startup --python-exit-code 1 -P scripts/check_ranged_grips.py
```

The section cuts leave out the hip bag, central coat panel and
sleeve seam at the trunk. The contact check uses the complete
geometry. It expects both hands and the shoulder against the
rifle in every armed pose. Repeat the mixer and launch tests
after changing the grip or any beat.

The sim knows the full vault distance. The online mirror gets the
visible flight marker while airborne and takes the landing on its
disappearance. A vault completed within one snapshot uses the
displacement in that snapshot. A partly observed vault plays at
full pace until landing since the public marker has no destination.
The R charge follows the bore. Only release hands it to the flight.

## Carry and readability

At 45, 90 and 135 degrees the plate covered the muzzle. Shift the sling
towards the stock side and bank it farther across the back. The stock
still clears the boots. With the bar at 4.77 the smallest gaps at 900 px
are 0.5 px standing and 1.0 px moving. The change to the rifle outline is
intentional. The unarmed body, costume, step length and height stay the same.

The draw sweeps the rifle around the shoulder in visual-root space.
Allow up to 210 ms, shortened to fit the windup, and 240 ms back to
the sling. The hands take the rifle at the end of the draw. Keep it
seated through repeated shots. A projectile already in flight needs
the seated pose on that very draw. Check the muzzle between the mounts
as well as at both ends.

Read the shots from the hips, head and shoulders relative to armed idle.
At release the median over eight headings at 900 px is 5.56 px for
Attack, 7.18 for Q, 6.91 for W, 5.24 for E and 6.52 for R. Preserve the
deeper crouch, side step and recoil, including the wrist solves and
matching muzzle estimates. The sight, support grip and bore stay fixed
relative to the rifle.

Both travel clips sample the leg solve at quarter frames. The original
interpolation dipped the left boot 0.0014 below ground at 13.5. At
sixteenths of a frame the low point is now 0.0044 above it. Keep the
same duration and phase in Carry and Stride.
