# Sabran, the Graveknock

A new champion (`CONTEXT.md`: Sabran, Siltwight, Mourner). A sexton who raises the dead: it keeps
back, strikes the ground with its staff, and the drowned dead of its village climb out of the
struck earth and do the fighting, a few at a time, again and again, lasting until they are killed.

Status: design agreed (2026-12-16), released on 2026-12-24: every slice below is built and Sabran is
dealt everywhere, the fourteenth champion. The numbers below are the first guess; the ones in play
are in `src/sim/content/wights.ts`, `src/sim/content/champions/sabran.ts` and, on the Wanderseed,
`src/sim/content/royale_tuning.ts`. Measured with the headless tools, a Siltwight came down to 100
to 340 health and a strike of 10 plus 6% of ability power.

## Who

**Sabran, the Graveknock** (Mage, mid; a support version can come later). The last sexton
of a village the sea took, at the Wanderseed's edge. A sexton's sounding rod is the staff
it pushes into the ground to find the graves; Sabran sounded every grave of that village
the night the water came, and the graves knocked back. Since then, wherever the rod's heel
strikes, the earth opens and someone of the village climbs out. Sabran does not fight. It
knocks, and the village walks ahead of it.

The risen are **the Siltwights**: drowned dead, bones under silt and rotten rags, river weed
in the ribs, a shard of grave-glass in the chest that glows cold blue. They climb out of a
crack, shamble forward, and break apart into wet earth and bone when struck. A wight that
has taken in another is a **Mourner**: two bodies grown together into one tall, heavy
shape, two shards in its chest.


## The look

A tall, thin figure in a long tarred coat stiff with dried silt, a wide sexton's hood, the
face a pale clay mask with one eye-hole lit cold blue. In its right hand the Sounding Rod,
a staff taller than Sabran: black water-logged oak, an iron shoe at its foot worn bright,
and at its head an iron cage around a lump of grave-glass that glows the same blue as the
dead. A ring of grave-tags (small iron plates, one name each) hangs under the cage and
clinks against the wood. Colours: soot black, mud brown, iron, cold blue light.

It walks slowly, leaning on the staff, the iron shoe set down every other step without a
mark. In a fight the rhythm changes: every 2 s the staff lifts and comes down hard, the
ground cracks, and a wight climbs out. So the pace of the crowd is visible on the body
itself, and a foe learns to count the knocks.

Siltwights: small (about two thirds of a minion's height), hunched, a skeleton under silt
and rags, weed hanging from the arms, the blue shard in the chest. One shared model, one
tint per team on the shard and the eye sockets. They rise in about half a second from the
struck ground: a crack of light, a hand, a skull, the rest pulling free with clods of earth
falling off. They die in a burst of wet earth and bone, the shard going dark on the ground.
A Mourner is the same body at 1.5x, broader, with two shards and a gravestone slab grown
into one arm as a club, so a foe sees at once which ones are worth an area spell.

Spells in its matter: cracked earth and silt thrown up, cold blue grave-light pouring out of
the cracks, iron and bone. Every strike leaves a star of cracks on the ground that glows and
fades over a few seconds, so where the dead came from stays readable after they have walked.

## How it plays, key by key

Numbers are a first guess, to be balanced with the headless tools.

- **Passive, Restless Ground.** In a fight (Sabran dealt or took damage, or a wight did, in
  the last 4 s), Sabran knocks the staff on the ground every 2 s and one Siltwight climbs
  out of the struck ground, about 1.5 m ahead of it. Out of a fight it knocks every 5 s,
  but only while fewer than 4 stand, so Sabran walks the map with a small escort and the
  crowd is built in the fight. Any unit dying within 7 m adds one more wight to the next
  knock (a champion: three); deaths speed the crowd, it never depends on them. The knock is
  an upper-body gesture: it does not stop Sabran walking, and if Sabran is mid-cast the
  knock waits for the cast to end (at most half a second).
- **Q, Wake the Village.** A hard two-handed strike: a crack runs along the ground from the
  staff's foot to the aim point (range 7, a line a foe sees open in a quarter second), and 3
  Siltwights climb out along it, the last at the aim point. Cooldown 6 s, low mana. This is
  how the crowd is put where the fight is, not only before Sabran.
- **Siltwights** (what every rise makes): 100 health at level 1, 340 at 18; a weak
  melee strike (about 12 + 8% of Sabran's ability power, every 1.2 s); move speed 3.6; no
  timer. A minion's wave clears one in two or three hits, a champion's auto in one to two.
  **At most 16 per Sabran.** A rise past 16 fuses into the oldest plain wight, which becomes
  a **Mourner** (double health, double strike, 1.5x size): the new body climbs out and walks
  into the old one. A rise past 16 when all are Mourners is lost. What a foe does: any area
  spell thins a pack, a burst wipes the plain ones; Mourners are few and slow to make.
- **W, Marked for Earth.** Sabran levels the staff and the grave-glass throws a short bolt of
  blue light (range 9) that marks an enemy. Every Siltwight attacks it and moves 30% faster
  toward it for 3 s. Without a mark they attack the nearest enemy in front of them,
  champions last. Cooldown 10 s. What a foe does: the bolt is a dodgeable skillshot; step
  out, put a wall or a minion wave between.
- **E, Hollow Step.** Sabran sets the staff down and sinks into the ground at its foot, and
  climbs out where its farthest Siltwight stood (range 12), the wight crumbling into the
  hole. Its only escape, and it costs a body. Cooldown 16 s. What a foe does: come from the
  side where no wight stands, or clear the far ones first.
- **R, Open the Barrow.** Sabran lifts the staff in both hands and drives it into the earth:
  the ground splits in a ring around it, 6 Siltwights climb out of the ring at once (fusing
  past the cap), and for 6 s every wight is a Mourner at least and attacks slow. At max
  rank, wights that die during it fall back into the ground and climb out once more for
  2 s, to strike once. Cooldown 110 s. The staff goes up for 0.55 s before the ground splits:
  the ring is telegraphed on the ground all that time, a stun breaks the cast (mana and cooldown
  spent), and a foe can step out. What a foe does: leave the ring while the staff is up, or step
  back for 6 s; the Mourners fall back to plain wights when it ends (those fused before stay
  Mourners).

Sabran itself: the lowest health on the roster, low armour. Its auto is a swing of the
staff that throws a clod of grave-earth (range 5) bursting a little in an area on what it
hits; the staff never touches the ground on an auto, so the knock stays the dead's sign.
Once a foe reaches it, it dies.

## What it puts on the map

- Up to 16 Siltwights per Sabran, lasting until killed. They fall back into the earth all
  at once when Sabran falls or recalls.
- **Where they rise.** Always from ground the staff struck: at the staff's foot for the
  passive, along the crack for Q, in the ring for R. Where the struck ground is a wall or
  water, the wight climbs out at the nearest open ground.
- **The leash.** A Siltwight never goes more than 14 m from Sabran: past that it turns back.
  A pack cannot push a lane alone, hold a tower alone, or be parked in a bush while Sabran
  is elsewhere. Where Sabran stands is where the crowd is.
- They are led by the sim, not by the person: the person chooses where a few rise (Q), whom
  they hunt (W), and where Sabran walks (the leash).
- They are units like minions: towers aim at them before champions, a tower shot kills a
  plain wight outright and splashes to one beside it (a Mourner takes two shots), so a tower
  dive behind the dead buys a few seconds, not a free tower. They can be last-hit for a
  small gold (5), give no experience. A lasting crowd is also gold a foe farms.
- They do not block champions' movement: pushed aside like minions, so the way to Sabran is
  always open.
- In the battle royale they fight creatures and other champions on sight, follow
  Sabran into the Dusk, and crumble with it under the One life rules as they stand.
- **A crowd, on the Wanderseed only** (the 5v5 has neither rule). Where eight or fifty
  fight, every area spell in the air cuts the pack down before most of it has struck twice,
  so the ones that arrive have to count:
  - Each wight takes first the weakest foe champion within 4 m of it, whatever else stands
    nearer: the pack finishes what it has reached.
  - Each wight strikes harder for every champion around Sabran (11 m) past the first, friend
    or foe: by 90%, up to 270%, where the fallen come back (Respawn, team takedowns, the
    hunt, the points); by 40%, up to 120%, in One life and last standing. With one foe and
    nobody else there is no bonus.
  What a foe does: meet Sabran alone, keep the wounded out of the pack's reach, or thin the
  pack first.
- **A wight's health on the Wanderseed** is 80 to 270, with the planet's share of Sabran's
  and what takedowns made of it, never a round's extra health (1.8 times in last standing,
  four times as the giant): with it the dead stood between Sabran and the last foe long
  enough to win those rounds.

## On a phone

Q and W are aimed by dragging (as every skillshot on the touch layout); Q's drag shows the
crack's line. E is a tap that picks the farthest wight. R is a tap. The passive needs no
hand. No new control: the dead are never commanded one by one. A tap on an enemy is a plain
attack order for Sabran; the W mark is how you point the crowd. A small count by the
ability bar shows how many stand (and how many are Mourners), so the person sees the crowd
grow without looking for it.

## How a bot plays it, and fights it

- Playing it: keep 6 to 8 m behind the centre of its pack (inside the leash); Q along the
  line from itself to the wave clash or across an enemy champion's path; W on the champion
  the most wights can reach; E away when an enemy champion is within 5 m and no wight
  stands between them; R when 8 or more wights are up and an enemy champion is among them,
  or when dived. Recall only with fewer than 4 wights standing (recalling throws the crowd
  away). In the battle royale it fights on sight like every bot, and walks into creature
  camps to build its crowd.
- Fighting it: the bot's targeting gets two rules. A Sabran in reach is worth more than any
  Siltwight (a dash or gap closer goes to the sexton). An area spell goes onto a pack of 3
  or more wights when no champion is in its reach, Mourners first. A bot facing a pack of 8
  or more with no gap closer up steps back to the pack's edge rather than standing in it.

## What it costs

- **The sim.** Up to 16 extra units per Sabran. 5v5 with one a side: 32 over about 60
  minions, cheap. The battle royale is the hard case, so it has two guards:
  - A **map-wide budget of 96 Siltwights** (six full packs). When it is full, a rise
    anywhere fuses into a Mourner instead of adding a unit, as at a Sabran's own cap. The
    crowd still grows in weight; the unit count does not.
  - **Pack steering.** A pack does one target search every 4 ticks for all its wights (the
    nearest enemy in front, or the W mark); each wight walks straight at that target or at
    its slot in a loose crescent ahead of Sabran, with the minions' wall slide and a
    separation only against its own pack. No path search per wight. Wights stagger their
    strikes across ticks. All integer or fixed-step like the minions, so determinism holds.
  - The staff changes nothing here: the rise point is a fixed offset ahead of Sabran's
    facing (or along Q's line), snapped to open ground with the same test minions use.
- **The wire.** A Siltwight is a unit entry like a minion (position, health, owner, a
  Mourner flag), only inside a team's vision. The knock needs no message of its own: the
  client plays it when a wight appears.
- **A phone.** One shared mesh (under 1,200 triangles, one 256 texture, team tint by
  uniform), drawn instanced in one call per team. Its climb, walk, strike and crumble are
  baked into a small animation texture played in the vertex shader, so a hundred wights
  cost no skeleton each. Mourners are the same instances scaled with a second mesh part for
  the slab. The struck-ground cracks are pooled decals with a ceiling (oldest fades first);
  the climb's clods and the crumble's earth come from a shared particle pool with a
  ceiling. The knock on Sabran is a layered upper-body clip, no cost past its own body. At
  the low quality rungs the nearest 24 wights are drawn whole and the rest as a flat
  cut-out in the same colours. To measure before release: 96 wights and 50 champions on
  the phone profile, frame time against today's worst creature fight.

## What could go wrong

- **Too strong:** dead that never leave can snowball a fight that nobody contests early.
  Hence the frail single wight, the leash, towers that clear them fast, the gold they give,
  and Sabran's paper body. If the tools still show it, slow the in-fight knock (2 s to 3 s)
  before cutting the cap.
- **Too weak:** area spells delete the plain wights for free. Then the Mourners take less
  from area spells, or the in-fight knock quickens.
- **No fun to face:** a lasting crowd that never ends. The answer must always be in the
  foe's hands: wights do not block movement, Sabran is reachable and dies fast, and one area
  spell into a pack is a visible, satisfying wipe (the burst of earth and bone is built for
  that). The knock helps here too: a foe can see and count where the next one comes from.
- **No fun to play:** nothing to do while the passive works. Q's line, W pointing, the leash
  (walking the crowd) and the area auto are the hands' work.
- **Reads as noise:** a hundred grey-brown bodies in the battle royale. The team tint on
  the shard and the eyes, and the Mourners' size, keep a pack readable; if not, the plain
  wights' tint goes brighter on a foe's pack. Muddy dead on muddy ground is the risk the
  bell collars did not have: the blue shard must stay the brightest thing on them.
- **The knock as a tic:** a strike every 2 s could look mechanical. The clip gets two or
  three variants (a knock, a stamp, a twist of the staff) chosen in turn.

## Choices I hesitated on

- **A staff, or another thing.** A gravedigger's spade striking the ground was the other
  way; it reads well but looks like a tool, not a mage's focus, and its blade fights the
  thrown-clod auto. Picked the sounding rod: a staff, with a sexton's reason to strike the
  ground, and a glowing head that carries W's bolt.
- **Q: rise at the staff's foot, or along a crack to range 7.** Rising at the foot is the
  purest read of "they rise where it struck", but Q would then lose its reach and its point
  (putting the crowd where the fight is). Picked the crack: the strike is at the foot, the
  ground it broke runs out to the aim point, and a foe sees the line open before the dead.
- **The auto: also a strike on the ground, or a swing.** An area thump on the ground would
  fit the staff but blur the one gesture that means the dead. Picked a swing that throws
  earth, keeping the knock for rising only.
- **The passive's pace: steady, or only in a fight?** Unchanged: a small resting escort of
  4, then quick growth once the fight starts.
- **Cap: 16 with fusion, or a higher cap of plain wights?** Unchanged: 16, Mourners as the
  growth past it, a map-wide budget; 20 to 24 can be tried if the phone measures well.
- **What deaths give.** Now one more to the next knock instead of a rise from the body, so
  every wight still comes from struck ground. Could be dropped for clarity; kept because it
  makes Sabran want the middle of a fight, where it is frailest.
- **Recall: crumble, or follow?** Unchanged: crumble, Sabran's own choice.
- **The leash at 14 m.** Unchanged: a little past Q's range plus a step.
- **The person leads the dead, or the sim does?** Unchanged: the sim leads, the person
  points with W and walks the leash. Direct command does not fit a phone.
- **The return at R max rank:** could be cut if it reads as noise. Kept as a finish.

## Slices

Each slice is a part of the champion, finished end to end or hidden behind its content switch
(the roster entry off the pick lists until the last slice).

1. The portrait, and the body: a rigged biped made from the portrait.
2. The ADR for summoned units, and the Siltwights in the sim: the unit, the pack steering, the
   leash, the cap and fusion into Mourners, the map-wide budget, their cost measured headless with
   fifty champions. Hidden.
3. The kit in the sim: Restless Ground, Wake the Village, Marked for Earth, Hollow Step, Open the
   Barrow, the auto; its bot playbook and hints, and the two rules every bot gets to fight it.
   Balanced with the headless tools against the roster. Hidden.
4. The Siltwights drawn: one shared instanced mesh with a baked animation texture, the climb, walk,
   strike and crumble, the Mourner's slab; the struck-ground cracks. Measured on the phone profile.
5. Sabran's body finished, its gait measured and its knock clip; a gesture for each key.
6. The spells built as shapes, the ultimate first; the sounds.
7. Released: pick lists, the battle royale build, the presentation pictures, News.
