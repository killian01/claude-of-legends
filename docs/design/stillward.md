# The Stillward

A fifth sigil: a dome of still air, hard as glass, that walks with its holder and stops the shots
that come from outside it.

## What it is and why it is fun

The four sigils the game opened with move, hurry, heal and burn. None answers what the enemy does at
the moment it does it. This one is a matter of timing: the arrow is in the air, one key, and it breaks
on the glass in front of everyone. It turns a hopeless walk home into a walk under cover, it opens the
way to a line of shooters for a champion who fights up close, and it covers whoever stands with you.

Its answer is as plain as its rule: **step inside**. An archer who walks up to a dome shoots freely in
it, two meters from the champion that raised it.

## Rules

- One press, no aim: for **2 s** a dome of **3 m** stands over its holder and walks with it.
  120 s of cooldown.
- **It stops** every shot of an enemy champion or minion that comes from outside, at its edge: a
  spell's bolt, a ranged attack, a snowball. Whoever it was meant for: allies inside are covered, and
  a line that would have crossed the dome goes no further.
- **It does not stop** what is no shot (a zone, a cone, a burst, a wall, a dash, a blade), nor the
  shots of a tower, a creature or a camp.
- **A shooter inside it shoots freely.** What counts is where the shooter stands as the shot meets the
  dome, so a bolt sent from outside by someone who then steps in goes through.
- It is a sigil like the others: a stun forbids it, it ends a recall and a hiding, it costs a decision.

The numbers are in `src/sim/content/stillward.ts`, the rule in `src/sim/stillward.ts`. No wire message
is added: the dome is a status everyone sees, and a mirror draws the break where a shot ends at a
dome's edge.

## How it plays

- **A person** presses it as the shot leaves. On a phone it is a tap on the sigil, with nothing to aim.
  Best on champions who close in, and beside an ally who is hunted from afar. Worth little against five
  who fight with blades: Riftstep and Mend stay the safe pair.
- **A bot** raises it when it is under 60 percent of its health and a spell's bolt on course is less
  than 0.7 s away, or under 30 percent with a ranged attack coming, and no enemy champion stands inside
  already. It is a reflex of the engine (`src/sim/playbook/stillward.ts`), so an account's own bot has it
  too; on the planet a bot sees the shot as often as its skill dodges one.
- **A bot facing one** holds the spells that fly as a bolt while its target is under a dome it stands
  outside of, and keeps fighting with the rest.

## The picture

`src/render/stillward_dome.ts`: one surface, one program, linked before the match with the others. Clear
in the middle, bright at the rim, veined like a leaf, with a band on the ground at the sim's own radius:
that is where to step in. Green for the viewer's side, ember red for the other. It snaps up from the
feet in a fifth of a second; a stopped shot flashes at the edge, throws its pieces back and sends a
ripple of light through the veins; it thins over its last moments.

`node scripts/photo_shoot.mjs <dir> stillward` takes its picture.

## Slices

1. (landed 2026-12-24) The rule, the bots, the wire, the dome and the texts, behind
   `released: false` on the sigil (`src/sim/content/sigils.ts`): in no list, refused by every host.
2. The release. The painting at `public/icons/sigils/stillward.webp` and in `SIGIL_ICON_IMAGES`; the
   switch removed; its name in the Academy's sigil choices (`src/ui/playbook_text.ts`) and in the
   coach's list (`server/playbook_suggest.ts`), as `src/sim/playbook/validate.ts` takes it from the same
   table; the Range and both pick screens looked at with five sigils, on a phone too; the house bots
   that carry it (a champion who fights up close, in the 5v5 too, where the pair is one for all
   today); the royale's bots draw from five, which moves the pins of `tests/royale_golden.test.ts`;
   `CONTEXT.md` (Sigil) and `docs/design/game-definition.md` say five; a News entry with its picture.

## What it borrows until the artists make its own

The bank's ward as it rises and its shatter as a shot breaks. It would like a low hum while it stands
and a clear glass knock, and a gesture: an open hand raised.
