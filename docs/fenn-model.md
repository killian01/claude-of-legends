# Fenn's model: the brief

Fenn, the Quickblade, still stands on `fenn.glb`: painted pieces over the KayKit rig,
2.15 units tall, one library clip for the attack and one for all four keys. This page is what the body
made for him has to be (stage 1 of the `champion-body` skill), written before it is
generated. The numbers measured on the finished body replace it.

## What makes him read

- A pointed hood, a cloak cut short behind, two curved blades held low and apart: a
  narrow upright wedge with two hooks. Nobody else in the roster holds a blade in each hand.
- A grown, lean figure of seven and a half heads, long in the leg. The portrait shows an
  adult; the shipped figure has the proportions of a toy.
- Three colours: deep green for the cloak and the hood (it dominates), near-black leather
  for the arms, belt and boots, violet for the eyes and the edge of the blades.
- Stature: 3.75, slight among the grown champions. He stands under Ysmer (3.9) and well over
  Rhoka (2.45). He bends his knees in the idle, so his standing outline is lower still.

## What he holds

One curved dagger a hand, the same model twice, each a manifest prop on its hand bone
with the grip on the origin. They are built again by `scripts/build_armory.py` at the new
size. The body is generated with empty hands.

## The beats

The attack windup is 0.35 s at the base cadence of 0.7, and shortens as he attacks faster
(`attackWindupSeconds`).

| Clip | What the whole body does | What the game does | Release |
|---|---|---|---|
| `Attack` | A step in on the lead boot, hips turning, one blade across | He stands or walks; range 1.8 plus both radii | The attack windup |
| `Cast_Q` Lunge | Chest over the lead knee, both blades back, then driven forward on landing | Dash of 7 at 18 a second: 0.389 s at full travel, less when it is short | The landing |
| `Cast_W` Twin Fangs | A low crouch, both arms crossed and flung open from the shoulders | Instant shot at 26 a second | Frame 2, from the hands |
| `Cast_E` Smoke Veil | He drops, one palm to the ground, the cloak closing round him | Instant, hidden for 2.5 s | Frame 2 |
| `Cast_R` Shadow Flurry | A coil held through the windup, then the blur, blades wide | Windup 0.35 s, dash of 6.5 at 14 a second: 0.464 s | The end of the windup |
| `Cast_R` second press | Upright out of the blink, one blade turned in the hand | Instant return to where he committed | Frame 2 |
| `Idle`, `Walk`, `Hit`, `Death` | Knees bent and blades low; a stride planted at 3.85 a second; a recoil; a fall onto the side, clear of the cloak | | |

W, Q and R each need an entry in the launch, dash and recast tests, as Vesk's and
Ostrand's have.

## What must move, and what must be apart

- The cloak hangs from the shoulders on three chains (left, centre, right). It has to be
  clear of the elbows and the knees in the generated mesh, or it is cut there.
- `Mantle`: the cloak takes the team colour, as it does today, and is a mesh of its own.
- Fingers: the generated rig ends at the wrist, so the build adds them and closes both
  fists on the grips.

## Budgets

16,000 to 26,000 triangles, one 1024 base colour, between 1 and 6 MB, a light rung of
at most 8,000 triangles. A dagger stays under 1,500.

## Before the mesh is accepted

Look at the reference first: the face under the hood matches the portrait, both hands
are empty with the fingers apart, the cloak hangs behind the arms, and the legs stand
apart. A reference that fails one of these is asked again.
