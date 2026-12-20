# Maera, Tidecaller

A small winged spirit at 1.85 between Nisk (1.55) and Vesk (2.2).
The blue swell carries her weight. The white pearl on the front of her
chest releases the bolt. The wings and arms move separately.

| Clip | Weight and beat at 24 frames per second |
| --- | --- |
| Idle | Rise on two wingbeats over 36 frames. The curl stays above ground. |
| Fly | Tip into travel and paddle back, 18 frames at 3.65. |
| Attack | Draw the fins back then thrust the pearl out. Frame 8 of 18 meets the 0.35 second windup. Range 5.75. |
| Tide Surge | Dip and scoop both arms forward. Frame 2 of 16 calls a wave from her centre at speed 20 for 9. |
| Rising Spring | Lift and spread both palms. Frame 2 of 18 raises the radius 3 pool at the target, healing every half second for 4 seconds. |
| Undertow | Bank and rake one arm back. Frame 2 of 16 pulls a slowing wave out from her centre at 18 for 8. |
| Great Wave | Gather high then fold down and drive both wings through. Frame 12 of 26 ends the 0.5 second windup, sending a wall from her centre at 16 for 10. |
| Hit | Flinch sideways over 9 frames. |
| Death | Roll and fold the wings onto the sinking curl in 13 frames. |

## Rebuild

Run `node scripts/build_roster.mjs maera` over the library flyer.
The builder separates the fins from the wing roots, mounts Pearl on
the chest and bakes `maera_motion.mjs` after binding. The curl is
Body1 and the team panel rides Torso. The same rigid shells serve
both distances. Check them with Blender and `scripts/check_creatures.py`.
The curl clears the floor by 0.28 to 0.33 in both loops. The bar at
4.34 clears the projected wings by 5 to 13 pixels at 900p.
