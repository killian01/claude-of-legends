# Claude of Legends

A 5v5 three-lane MOBA in the browser. One deterministic simulation, an authoritative server, and bots behind a single Policy abstraction.

## Language

**Champion**:
A playable character a participant controls for the whole match. Ten existed at launch;
Nisk, the eleventh, joined after.
_Avoid_: hero, character, class

**Participant**:
One of the ten seats in a match: a human, a bot, or a house bot.
_Avoid_: player (ambiguous; say "human" for people)

**Bot**:
A participant whose actions come from a Policy instead of a human, owned and fielded by an
account: a name, one champion with its sigils and skin, a playbook, and a record. "Bot" alone
always means this owned one; the server's unowned filler is always called a house bot.
_Avoid_: AI, NPC, computer player, golem, agent

**House bot**:
The server's own unowned bot that fills a seat nobody took and no ranked bot could take: a
house style on the roster champion the fill hands it. Never rated, named by its style
("House sieger"), obeys no one.
_Avoid_: bot fill, backfill bot, default bot

**House style**:
One of the brains a house bot plays: the Laner, the Brawler, the Sieger, the Objective
player, the Jungler or the Gentle player, each a playbook anyone can read. A lane seat draws
one of the first four from the match seed, on every host, so two matches on different seeds
are not played the same way; the forest's seat plays the Jungler. The Gentle player is never
drawn: it takes the opponents' lane seats of Practice (unless the person picks Normal there)
and of a public match whose people are all Guests, a newcomer's fair first fight (it trades
back when hit, never dives a tower, and starts nothing of its own before two minutes and
level three).
_Avoid_: personality, difficulty, AI level, preset, house playbook

**Fill**:
How a team's empty seats are completed. Ranked bots first: the pool's bots seated from the
match seed, one per account, no champion twice inside a team, each an owned seat rated on
its account's live way. Then house bots on the roster's lanes around what the team holds, a
tank or a fighter for the top seat, a mage, an assassin or a battlemage for mid, a marksman
and a support for bot, a fighter, a tank, a skirmisher or an assassin for the forest (the
Jungler's seat, on every five-seat team), the skirmisher wherever a seat is open, drawn from
the match seed among the champions the team does not hold. It composes around the lanes the
team's seats ask for before their roles: a seat asking for the forest, or a second seat
asking for top, takes the Jungler's seat, so the house fields no Jungler beside it. Each
house bot carries the lane of the seat it was drawn for as its lane preference. The same
rule on every host: the live queue, the Arena (house bots only there), sparring, offline
practice, the environment.
_Avoid_: draft (the Forge's term), autofill, backfill, composition

**Home lane**:
The lane a champion's role plays by default: top for the tank and the fighter, mid for the
mage, the assassin and the battlemage, bot for the marksman and the support. The skirmisher
has none and takes the lane with a seat open. A five-seat team holds one mid, two top and
two bot, and a seat that asks for the forest first (the Jungler) holds no lane, so a team
with one fields one top. A seat's lane preference goes in ahead of its home lane; a seat
that asks nothing sits in its home lane while a seat is open there, and every other
champion of a team holds a lane from the start, a person's seat counted like a bot's.
_Avoid_: role lane, default lane, position, main lane

**Lane preference**:
The lane a seat asks for, seated ahead of its champion's home lane: top lane, mid lane, bot
lane or the forest. A person picks one at champion select, first come first served inside
the team, the champion's home lane preselected; a bot's playbook states its own, in order;
a house bot carries the lane of the fill seat it was drawn for. "The forest" on screen,
`jungle` in code.
_Avoid_: position, role, lane pick, role call, autofill

**Assigned lane**:
The lane the match deals a seat, from the team's lane preferences and home lanes in seating
order; none for a seat in the forest. What the HUD tells the player and what a bot holds,
dealt at setup; a stand-in on a dropped seat and a newcomer who drops in keep the seat's.
_Avoid_: position, role, current lane

**Opening march**:
The first minute of a 5v5, in which champions and lane minions walk 60 percent faster until
their first blow, given or taken (`src/sim/opening_march.ts`). The same for both teams, people
and bots alike; a blow or the minute's end puts the unit back on its own pace for good. The
Range has none, and neither has a battle royale or a bout.
_Avoid_: homeguard, sprint, speed boost, early game buff

**Bot lane**:
The lane the marksman and the support call home, drawn along the bottom and the right of
the screen for both teams, as the top lane is drawn along the left and the top. Always said
in full, "bot lane" and "top lane", never "bot" alone: a bare "bot" is the owned
participant. "Bottom" is the same word.
_Avoid_: bot (alone), low lane, side lane

**Policy**:
A deterministic decision function (observation, rng) -> action, with the exact observation and action space the Gym environment exposes. The single abstraction behind every bot, scripted or trained.
_Avoid_: agent, brain, controller

**Sanctum**:
The team's core structure. Destroying the enemy Sanctum wins the match.
_Avoid_: base core, citadel, and the names other MOBAs give this structure

**Star Orchard**:
The map every match is played on (ADR 0021): the authored Blender scene of two
platforms, three lanes, two forests with their camps and a central plaza,
exported with its collisions and gameplay points (docs/star-orchard.md).
Ranked, lobbies, practice, bots, replays and the environment all run on it.
_Avoid_: Verger astral (its working title in French), the new map, the Blender map, the test map

**Wanderseed**:
The planet the battle royale is played on (ADR 0031): a seed of the Star Orchard that drifted
into space and grew into a small world, a true sphere of radius 80 m walked all the way round
(ADR 0029). Six regions like the faces of a die (the Sanctuary, the Ruins, the Cypress groves,
the Lakes, the Cliffs, the Open ground) and eight crossroads where three of them meet
(docs/planet.md).
_Avoid_: the island, the BR map, the globe (the drop view is a globe; the planet is the Wanderseed)

**Battle royale**:
The mode of fifty champions on the Wanderseed, ten minutes under the Dusk (ADR 0031), in two
variants, Respawn and One life, each played Solo (each for themself) or in Crews of three or
five (ADR 0034). Every other match is the classic 5v5, or, once it ships, a Thornfray: eight
champions in short bouts on the same planet.
_Avoid_: BR in game text, royale alone, free-for-all as the mode's name (a free-for-all is
how its teams are counted, ADR 0030)

**Crew**:
A battle royale team (ADR 0034): champions who share their sight, never hurt one another,
land together, score together and win or fall as one. A match is played in one crew size:
Solo (crews of one, each for themself, the mode as it began, fifty seats), Trios (sixteen
crews of three, forty-eight seats) or Fives (ten crews of five, fifty seats). House bots fill
every crew; a person is put in the crew with the most people that still has a bot's seat.
In code the crew is the sim's team (ADR 0030) and its size `crew`.
_Avoid_: squad, party (a party enters the Ranked queue), group, team in game text

**Respawn**:
The battle royale variant where a death costs five seconds: the champion comes back a step from
a plain cache standing in the light (of the light it closes to, while the Dusk closes), at least
ten meters from every enemy, else at the edge of that light, with everything it had, and the
most takedowns when the last light goes out wins: a champion's own, or in Crews the crew's,
every takedown its champions scored. A takedown's experience goes to its last hit,
and a share of it to every champion with an assist on it. During the wait the globe shows, and a
tap on it picks where the champion comes back instead: inside that light, at least ten meters
from every champion standing, the nearest such point to the pick. Over a seat's first fall the
globe stays down: the camera stays on the match and the champion comes back beside a cache or
at the edge, as with no pick.
A person's best is the most takedowns one of their seats scored in a Respawn match, since
landing for a drop-in, kept on their line of the ladder (ADR 0033).
What Play now launches.
_Avoid_: loop mode, deathmatch

**Opening combo**:
In Solo Respawn, a damaging basic attack and a direct Q hit on the same enemy
champion within six seconds, in either order. The guide looks for the pair
during the first thirty seconds after landing. A combo can leave the foe alive.

**Battle Royale Rush**:
The daily community event starting at 18:00 in Paris. People can meet at the
start in public Solo Respawn. It uses the regular matches and needs no booking.

**One life**:
The battle royale variant where a death is the end of the match for that champion: the last one
standing wins, or in Crews the last crew with a champion standing; a champion fallen while its
crew stands watches it.
_Avoid_: sudden death, hardcore

**Dusk**:
The night that closes on the Wanderseed in a battle royale: the lit cap shrinks in five phases
toward a point drawn each match, and outside it the Dusk burns a share of maximum health every
second. The cap it closes to next is always drawn.
_Avoid_: the zone, the storm, the circle, the ring (a Ring is the 5v5's stone circle)

**Drop**:
The battle royale's first ten seconds, over the globe: every seat picks where its champion
lands, and everyone lands together. A seat that picks nothing comes down a step from a plain
cache, away from the others.
_Avoid_: spawn pick, deploy

**Cache**:
A glowing chest on the Wanderseed: a champion who stands beside it for a second and a half
opens it and gets the next piece of its build. A golden cache gives two. A hit, a step, a cast
or an attack order breaks the opening. Gone once opened in One life, back after a while in
Respawn.
_Avoid_: chest, loot box, crate

**Launch pad**:
A disc on the Wanderseed that throws a champion whose walk ends on it (stopped there, or sent
onto it; walking across toward somewhere else does not) 50 m along a fixed great circle,
untargetable while it flies.
_Avoid_: jump pad, trampoline, tremplin

**Beacon**:
The tall light at each of the Wanderseed's eight crossroads, seen from far, to find one's way.

**Launch map**:
The point-symmetric three-lane square in `src/sim/content/map.ts` the game
launched on. Since ADR 0021 it is the tests' fixture map: the default of the
`Sim` constructor, drawn by nothing, played by no host.
_Avoid_: default map, classic map, the old map

**Sigil**:
One of the utility spells a participant picks two of at champion select. Launch pool: Riftstep, Zephyr, Mend, Sear.
_Avoid_: utility spell, and the names other MOBAs give this pick

**Sapdraught**:
The one consumable: bought at the fountain for 50 gold, carried in a bag slot, drunk anywhere alive for 150 health over 10 seconds. At most two carried; one runs at a time; damage does not stop it, and a drink neither starts nor cancels a recall. Never in the battle royale.
_Avoid_: potion, flask, and the names other games give theirs

**Item passive**:
The one signature effect a finished tier 3 item carries beside its stats, granted once however many copies are owned (src/sim/content/item_passives.ts): Heartbeat (Worldheart) heals out of combat, Deathmark (Doombrand) finishes targets under 30% health, Gale (Skyshear) quickens on champion hits, and Firstbolt (Tempest Core) adds 12% to ability damage on a target above 70% health, so the spell that opens a fight hits hardest. Fray (Throngbreaker, behind its release switch) adds 8 armor and magic resist for each foe champion within 7 m, up to three, so a fighter grows tougher the deeper it wades in.
_Avoid_: unique, mythic, aura

**Decision budget**:
The token bucket that rate-limits budgeted actions identically for every participant: refills at about 4 per second of sim time, capacity at most 2, both configurable. Ability casts are budgeted; movement is not.
_Avoid_: APM cap, input throttle

**Movement intention**:
A participant's persistent movement order. The sim samples the latest one every tick; replacing it costs no decision budget.
_Avoid_: movement command (implies one-shot)

**Decision slot**:
The recurring opportunity in which a Policy produces exactly one action: one slot every five ticks, so four per second of sim time, staggered per participant so the ten seats do not all decide on the same tick. The slot is the scarce resource, not the decision budget: a slot spent restating a movement intention is a slot not spent casting.
_Avoid_: policy tick, frame, turn

**Remote policy**:
A Policy that runs outside the sim process and drives a seat through the same observation and action contract as an in-sim one, one action per decision slot. What a trained bot uses to join: the sim never runs the model, it only ships observations and accepts actions.
_Avoid_: agent, external AI, remote controller

**Environment**:
The headless host that runs a match with no browser and no server, exposing the Policy contract over a line stream so a trainer outside the repo can step the match. One step is one decision slot.
_Avoid_: gym, harness, env wrapper

**Prediction**:
Online, the client drawing its own champion where the server will have it once the orders on their way land: the newest snapshot walked forward with the sim's own path search and step on the match's ground, the plane's grid or the planet's sphere (where the path the server walks is remembered from the orders it answered rather than told), each unanswered order applied when it lands, and what a new snapshot corrects eased out over a few frames (ADR 0028). Display only: the server decides, and every rule that reads a position reads the server's.
_Avoid_: client authority, rollback, netcode

**Skin**:
A purely cosmetic appearance variant of a champion, chosen at champion select and visible to everyone. Never affects gameplay, stats, or the Policy observation.
_Avoid_: costume, chroma

**River**:
The open diagonal corridor between the two halves, running from the point where the top lane crosses it to the point where the bot lane does. Neutral ground: it holds the two Warden pits, and it is the road between the lanes, so rotating from one lane to another goes along it instead of back through your own base. No jungle wall may stand in it.
_Avoid_: stream, channel, mid river (it is one river, end to end)

**Warden**:
The neutral objective. It rises on an announced clock in one of the map's pits: the first
Warden at the first pit (the Star Orchard's plaza), every later one at a pit drawn among the
others (the plaza, and the glade and the hollow of each forest, the widest rooms the forests
hold), told to nobody until it stands there ("Warden LIVE at the west glade"). Always
visible to both teams once it stands, fights only champions, and the team that lands the
killing blow claims the Warden's Boon.
_Avoid_: dragon, boss, monster names from other games, nest, lair

**Warden's Boon**:
The team-wide, death-surviving damage buff granted when a team slays the Warden. Stacks a
limited number of times. While it lasts, every wave the team sends carries a siege minion:
holding the river turns into pressure on the lanes.
_Avoid_: soul, objective buff, monster buff

**Ring**:
One of the two raised stone circles at the elbow of each side lane of the Star Orchard,
neutral ground between the two outer towers (the bot ring in the southeast corner, the top
ring in the northwest), reached by its fan of stairs. Each holds a creature that rises on an
announced clock and is leashed to the circle.
_Avoid_: pit (the Warden's), arena (the bots' ladder), platform (the spawn terrace), objective site

**Pyrefang**:
The bot ring's creature: a lean, incandescent predator with a spine of embers and a trail
of fire. Rises first, at 4:00, and again three minutes after each death, carrying Might, Tide
and Tempo in that order, once each; its fourth rise and every later one is its Ascendant.
Neutral like the Warden: fights champions only, revealed to both teams like the Warden
from the moment it rises (its rise out of the fire is for everybody to watch), keeps its target anywhere on the platform (the disc and its fan stairs, the ring's leash), resets to full
when pulled past the foot of the stairs, and left alone walks home and heals fast (3
percent of its health a second) rather than snapping. Sized for a duo: a lone champion
takes a minute or more and leaves bleeding.
_Avoid_: drake, dragon, monster names from other games

**Voidmaul**:
The top ring's creature: a massive, low colossus black as the void and veined with light,
swinging a great maul. Rises at 6:30 and again three minutes after each death, carrying
Bulwark, Swiftness and Resolve in that order, once each, then its Ascendant. The same rules
as the Pyrefang.
_Avoid_: herald, golem, boss

**Favor**:
What a ring creature's death hands the killing team: its aspect, permanent for the rest of
the match, team-wide, surviving death, each aspect once a match. Every kill also pays
gold to each member of the team, dead or alive. Six aspects, in percent per stack: Might
(attack damage and ability power), Tide (missing health back every five seconds), Tempo
(attack speed), Bulwark (armor and magic resistance), Swiftness (move speed out of combat,
slow resistance), Resolve (tenacity, heal and shield power). The Warden's Boon is not one:
bigger, temporary, the match's prize.
_Avoid_: soul, drake buff, permanent buff, stack (alone; say "a stack of Might")

**Aspect**:
Which of the six favors a creature carries this rise, shown beside its clock, so both teams
know what they will fight for. The order is fixed per ring and the same in every match.
_Avoid_: element, type, flavor

**Ascendant**:
What a ring's creature becomes once its three aspects are spent: its fourth rise and every
later one (the Pyrefang Ascendant, the Voidmaul Ascendant), the same silhouette grown into
a body that wants a full team and about forty seconds, back five minutes after each of its
deaths. It carries no aspect: its death hands the Wrath and the same gold to every member
of the killing team. Neutral like its creature, leashed to the same ring.
_Avoid_: elder (the word another game uses for this role), boss, ancient, primal

**Wrath**:
What an Ascendant's death hands the killing team for 150 s: team-wide, surviving death,
refreshed by a second Ascendant and never stacked. While a team holds it, any enemy champion
one of its champions brings under a fifth of its max health dies on the spot (the killing
blow credited to that champion), and every attack or ability hit burns 3 percent of the
target's max health over 3 s, true damage. Towers and minions execute nobody; nothing but a
champion is executed. Shown as a chip for both teams and as a mark on an enemy under the line.
On the Wanderseed the Wrath belongs to one champion, not a team: the Warden's last hit
carries it (sixty seconds in One life, two minutes in Respawn), and whoever takes its holder
down inherits what is left of it, at least forty-five seconds; a fall to the Dusk, a Seedfall
or a creature ends it.
_Avoid_: execute buff, verdict, dread, aspect of anything

**Rally**:
How a house bot's team gathers on a body sized for more than one without a word: the
clock. The forty seconds after a creature, an Ascendant or the Warden rises, and again
every two minutes while it stands, a healthy bot in range and one short of the body's
party walks to it and waits beside it, out of its reach, for the rest; once the party is
there, they all strike. A player rallies with a ping or the coach's order instead.
_Avoid_: call, team fight (a rally is the gathering, not the fight), objective timer

**Camp**:
One of the six spots in the forests where a neutral body stands from 0:30 and comes back
on its clock once its last body has fallen: a round of three kinds a forest, from each
team's door, the Spinecrest, the Brackenlings and the Barkmaw. In the fog for both teams,
paid to whoever lands the blow, its xp shared among the killers' team beside it, the
Barkmaw's killer taking a personal attack speed buff. Each team remembers what it last saw
at a spot, and that memory is what a bot routes on.
_Avoid_: jungle monster, creep, buff camp (say the Barkmaw), neutral (alone)

**Spinecrest**:
The plain camp: a squat amber-jade prowler with a ridge of thorns, one body, the first a
jungler clears, nearest its team's door in each forest.
_Avoid_: jungle beast, wolf, gromp

**Brackenlings**:
The pack camp: three small fern-crested skitterers, quick and frail, paid per body, the
second camp of each forest's round.
_Avoid_: raptors, wolves, minions (they are not a wave)

**Barkmaw**:
The forest's brute: bark-hided with a wide maw, one body, slower to come back, at the far
and contested end of each forest; its killer carries an attack speed buff for a while.
_Avoid_: buff camp, red buff, blue buff, krug

**Jungler**:
The forest's post. A seat that asks for the forest instead of a lane (the lane preference
"jungle") holds no lane and walks its forest's round, clearing each camp with its abilities
on what its team has seen, ganks a lane where an ally fights, and is its team's first body
at every neutral objective. The fill posts one, the fifth house style, on every five-seat
team none of whose seats asked for the forest itself; a bot asks for the post with the
forest as its lane preference, and a person may ask for it at champion select, whatever the
champion (one the fill would not post there is warned its camps will be slow).
_Avoid_: jungle (alone, as a role), roamer, forester, ganker

**Windup**:
The commitment beat before a hit lands. For an ability: costs are paid at press, the spell resolves after the delay, and a stun during it cancels the cast. For an auto-attack: the strike resolves a beat after the swing starts; moving, a stun, or a dash cancels it and refunds the attack timer (the orb-walk rule), and a target that blinks out of reach makes the committed strike whiff. The counterplay window big hits owe their victims.
_Avoid_: cast bar, channel (a channel would persist after resolving; no ability has one yet)

**Reach**:
How far a button actually threatens, in world units: a skillshot's or a cone's own length,
a leap's landing distance, a zone's or a burst's cast range plus its rim. Distinct from
cast range, which is only where the cast is aimed, and from attack range, which is the body's
own. The roster's reach floors (no spell shorter than its caster's attack, a melee engage of
at least 6, one button past the attack on every champion) are gated by
`tests/champion_reach.test.ts`; a wider reach is paid for out of the Kit envelope like any
other power.
_Avoid_: spell range, ability range

**Telegraph**:
The visible warning a dangerous spell shows before it lands: the windup's aimed shape, or a delayed zone's marked ground. Fairness rule: whoever can see the caster sees the telegraph, both teams alike. Presentation reads it from the sim; it never changes gameplay.
_Avoid_: indicator (that is the caster's own aim preview)

**Recast**:
A follow-up resolution of an ability, triggered by pressing the same key again inside its
declared recast window. Each press is budgeted like any cast; the wire action is unchanged
(ADR 0005). At most a few kits carry one.
_Avoid_: toggle, double cast, channel

**Aftershock**:
A delayed second eruption along a line an ability already struck: the ground stays visibly
marked, then detonates once more after a fixed delay. A telegraph by construction (both teams
read the marked ground); standing on it is the mistake. Torv's Faultline is its owner.
_Avoid_: echo, replay, second wall

**Fumble**:
A crowd control: while it lasts, its victim's basic attacks miss. The swing is spent and
nothing lands, no damage and no on-hit; the victim's spells still work. Every viewer reads it
as a chip and a swirl over the head, and a miss as "Miss". The Resolve shortens it like the
other crowd control; structures shrug it off. Nisk's Pepper Dart is its owner. Not the blind,
which dims sight.
_Avoid_: blind (that dims sight), dazed, miss chance

**Charge**:
One use in an ability's store. A spell cast from charges spends one per cast; one comes back
every so many seconds (shortened by rank like a cooldown) until the store is full, and the
spell's cooldown is only the beat between two casts. The store opens with one charge when the
spell is learned. The button shows the count. Nisk's Sourpods are the only spell with them.
_Avoid_: ammo, stack (a mark's and a Sprout's word)

**Sourpod**:
A hidden pod Nisk plants with its ultimate: it arms after a second, lies three minutes (five
of one Nisk at most), and bursts into a slowing cloud of poison when an enemy champion steps
on it. Its own team always sees it. An enemy team never sees it by walking near it, only while
one of that team's own reveal zones covers it (Ashvyn's Eclipse Rain), and then every seat of
the team does; a minion neither sees it for its team nor bursts it. The cloud a burst leaves
is seen like any zone. People and bots see it by the one rule. It works on the planet too. In
code, the primitive is a trap (src/sim/traps.ts).
_Avoid_: mine, ward, trap in game text

**Sabran**:
A champion in design (docs/design/sabran.md), not yet built: the Graveknock, a sexton who strikes
the ground with its staff and raises the drowned dead of its village to fight for it. Every
Siltwight rises from ground its staff struck.
_Avoid_: necromancer, summoner (as its title), lich

**Siltwight**:
One of Sabran's risen dead: a small, frail unit that climbs out of the ground Sabran's staff
struck, walks ahead of Sabran at whatever it fights, and lasts until it is killed or Sabran falls
or recalls. Sabran keeps at most sixteen; a rise past that fuses into a Mourner.
_Avoid_: skeleton, minion (the lanes' own units), pet, summon in game text

**Mourner**:
Two Siltwights grown into one: half again as tall, twice the health and twice the strike, made
when a rise finds Sabran's sixteen already standing. Every Siltwight is one for the length of
Sabran's ultimate.
_Avoid_: elite, champion (a person's or a bot's own), giant

**Lurk**:
Hiding by stillness: a champion whose passive lurks is hidden from its enemies once it has
kept still, or kept to one brush, for a beat, until it acts, moves in the open or leaves the
brush; taking damage restarts the count. Its own side sees it half see-through. Nisk's Lie
Low is the one passive that lurks (src/sim/lurk.ts).
_Avoid_: invisibility (players read "Hidden", the status chip's word)

**Sworn**:
The one enemy champion Ostrand's passive has marked: the first he damages, or the one his
Gauntlet Throw or Oathfield names, for a few seconds renewed by every hit. He walks faster
toward it and strikes it harder; both teams see the mark. One Sworn at a time.
See docs/design/ostrand.md.
_Avoid_: target, marked (a Barbed Mark's word), duel

**Oathfield**:
Ostrand's ultimate: a closed ring of wall raised around him for a few seconds. Like every
ability wall it blocks walking, pathing and traveling dashes and lets projectiles and sight
pass, so whoever is inside stays inside and the fight outside can still shoot in; a blink
crosses it. See docs/design/ostrand.md.
_Avoid_: arena, cage, ring (the creature site's word)

**Trade places**:
Two units standing, in one tick, each where the other stood: Ysmer's Changeling Spark trades
her with the enemy champion it strikes, and In My Stead with the champion nearest her aim, ally
or enemy. A trade is a blink for both, so no wall or ring stops it; a structure, a dead unit or
an immobile one is never traded (src/sim/combat/swap.ts). See docs/design/ysmer.md.
_Avoid_: swap in game text, teleport, switch

**Mastery**:
A purely cosmetic per-champion rank derived from a player's recorded online matches on that champion (server/mastery.ts thresholds). Shown on the career profile with a title per rank; never affects gameplay, matchmaking, or rating.
_Avoid_: champion points, grind level

**Solo crest**:
The gold shield on a champion's portrait. A guest or account earns it once per
champion on a credited Solo Respawn kill after a live order. The shield stays
even when the player leaves before the result. It grants no power or rank.

**Prism**:
The portrait frame for earning Solo crests with three different champions.
It goes on automatically only if the player has no frame equipped.

**Daybreak**:
The portrait frame for finishing public matches on two different UTC days.
The days can be weeks apart.

**Multikill**:
A run of kills by one champion, each landing inside the leash the one before it opened:
two is a double kill, five a pentakill, and there is nothing above five (the chain
restarts, so the next fight can climb again). The leash is not one number, it widens as
the chain climbs, and it is counted in sim seconds so every client reads the same fight
the same way (`src/ui/multikill.ts`). Dying ends your own chain. The lower rungs are
called to the killer alone; from the quadrakill up the whole match is told. Purely
cosmetic: it pays nothing, changes no rating, and appears in no record.
_Avoid_: killing spree, streak (that is `killStreak`, the unbroken run since your last
death, which sets the shutdown bounty), combo

**Tower heat**:
The count of consecutive shots a tower has fired at the same champion. It resets on every
target change and drives both halves of the shot: the attack damage ramps, and so does the
slice of the victim's max health the shot takes as true damage. What makes a dive a
commitment rather than a visit.
_Avoid_: tower stacks, turret aggro (that is the targeting rule, not the damage)

**Structure**:
A tower or a Sanctum. Structures are immune to spells outright: they fall to attacks and to
minions, never to an ability, and they take no crowd control or displacement. Skillshots fly
over them rather than being eaten by them.
_Avoid_: building, objective (the Warden is an objective and is not a structure)

**Account**:
The persistent identity a person plays under: one name, unique across the server and owned by
whoever registered it, an email address if its owner adds one, plus the rating and match history
earned with it.
Everything on the server but the Ranked queue, the battle royale, a Thornfray and a private
lobby requires one (ADR 0024, ADR 0036: a Guest plays those without one, never rated); the
offline practice match does not either, and the landing's own panel offers a Guest the account:
what it adds, their points on every device (ADR 0027). The name is the whole public identity, so
nothing is appended to it to tell two people apart, and the address is never part of it: only
the account itself ever sees its own.
_Avoid_: profile (that is the screen that shows an account), user, login, player (ambiguous, see Participant)

**Guest**:
A visitor playing without an account (ADR 0024), handed out when the landing opens (ADR 0033):
a name the server hands out (`Wanderer 4821`, a space no account name may hold), or one it chose
under the account name rules, the same on its line of the ladder, on an Invitation card and in a
private lobby, under a cookie that lasts a year. It holds its points, its Respawn best and its
chosen name. Held in the server's memory for a day, and kept on disk once it has points or a
chosen name, for a year after it was last seen (ADR 0027). A match with a Guest in it is never
rated, and a Guest holds no rating, record, collection beyond the starter one, bot or Forge
champion; it opens and joins private lobbies as an account does (ADR 0036). An account made in
its browser takes all three, and the Guest is retired.
_Avoid_: anonymous player, visitor account

**Drop in**:
To take a bot's seat in a public match already under way (ADR 0025), which is what entering
the public queue does when nobody is waiting in it and such a match has people in it, early
enough. The champion comes as the bot left it, in the seat's assigned lane, which the
newcomer is told on arrival; the seat is never rated or recorded. In a battle royale under
way the seat is not handed over in place: it makes an Arrival, keeping the bot's level and
pieces unless Respawn lifts them to the field's, but none of its score, its kills, deaths and
assists, or its run. In Respawn the seat taken is the strongest standing one of the champion
picked (its level, then the worth of its build, then its Grafts): a champion already fed.
_Avoid_: late join, hot join, backfill

**Home**:
The page a signed-in account lands on: the bar to every section, the play tiles, and under
them the home's panels: the account's own place and numbers, the top of the ladder by hand,
the top bots, and the latest champions out of the Forge, each a way into the section that
holds the rest. Everything under the bar stands in one column, centered on a wide window.
A section opens under the bar rather than over it, so the bar stays and one click goes from
any section to the next.
_Avoid_: menu, main menu, lobby (that is the private one), dashboard, launcher, feed, widget

**Own panel**:
The landing's first panel, about the reader alone (ADR 0033): their name, changed in place; their
place on the ladder and their points; the level the points stand at, with the bar to the next;
their Respawn best; the next thing within reach, the line just above and how far ahead it is;
and, once a Guest holds something kept, the account, offered as keeping all of it on another
device. The Guest is handed out as the landing opens, so the panel always has someone to show.
_Avoid_: dashboard, profile (that is the screen that shows an account), account box, stats card

**News**:
The section of the home that says what changed on the server: an update, an event, a
decision, written by hand in the repository (`src/ui/news_entries.ts`), newest first, with
an event pinned at the top until its time. Nothing in it is generated from the players.
First in the bar, with a dot while the newest entry is under a week old; the landing shows
the newest one in a line for a visitor with no account. An item of it is an entry.
_Avoid_: changelog, patch notes, release notes, feed, announcements, blog

**Thumb stick**:
How a phone plays, both thumbs (`src/game/thumb_stick.ts`, `src/game/thumb_cast.ts`). Left:
a touch in the left part of the screen raises a stick under the finger, the finger's offset
from it is the direction, and the champion walks that way while the thumb steers; lifting
it halts, and the camera stays on the champion. A device's first two matches with it show
the Move ring, a ghost of the stick low on the left, until the stick is first used. Right:
the casting slots sit in a cluster round the attack button at the bottom right; a tap on a
slot casts at the nearest enemy in range (else ahead along the stick, else on the
champion), a slide on it aims along the slide with the range drawn on the ground and casts
on release, a slide back onto the slot cancels; the attack button attacks the nearest
enemy. A tap on a spell not learned yet learns it while a skill point waits, in either
scheme. A tap on the rest of the screen still walks or attacks; the setting "Touch
controls" turns all of it off for the older tap to walk.
_Avoid_: joystick, virtual pad, d-pad, analog stick, quick cast (that is a slot's tap)

**Rotated view**:
How a phone held upright plays a match when its browser will not turn the screen for the page
(every iPhone: Safari grants neither fullscreen nor the landscape lock). The match's stage,
everything the match draws and every button it has, is laid out as the landscape box the
phone would have if it turned and rotated a quarter inside the page (`src/game/rotated_view.ts`,
`src/game/match_stage.ts`), so the phone is held sideways, its top to the left, whatever its
rotation lock says. Turned to landscape for real, the page is landscape and the stage stands
straight again. The setting "Held upright" turns it off for the wall asking for a turn.
_Avoid_: fake landscape, rotation hack, landscape mode

**Play tile**:
One of the five ways into a match on the Home, each a painted scene of its own: the Ranked
queue, Bots, the Forge queue, a Private lobby, Practice. The tile is the button.
_Avoid_: card (that is the pre-game menu's), button, mode select, panel

**Layer**:
A screen that opens over what was there and closes back to it: a section of the Home, a
drawer, a pre-game card, the match, a replay. Each open layer is one entry in the browser's
history (ADR 0020), so Back closes the top one rather than leaving the site. A guarded layer
refuses Back and says so instead: the match opens its pause menu.
_Avoid_: page (the landing and the Home are pages; what opens over them is a layer), route,
modal, view, screen (too broad to say what Back does to it)

**Confirmed address**:
An email address whose owner has followed the link sent to it. Only a confirmed address can
receive a password reset, and only a confirmed address is held forever. An address nobody has
confirmed is held for a week and then goes back into circulation, so registering with someone
else's address takes it out of their reach for seven days and no longer. Confirming changes
nothing about playing: an account with an unconfirmed address queues, is rated and places on the
ladder exactly like any other.
_Avoid_: verified, validated, activated (an account is never inactive here)

**Discord account**:
An account created through the Continue with Discord button (ADR 0009): its name is derived from
the Discord name, it starts with no password and no email, and the same button signs it back in.
One Discord identity makes exactly one account here. Optional everywhere: a server without the two
Discord secrets never shows the button, and a name-and-password account plays, is rated and places
on the ladder identically, and can never be opened through Discord. What is stored (the Discord id
and a copy of the name) is never visible to another player: like an email address, only the
account itself sees its own, and the id never leaves the server at all.
_Avoid_: linked Discord (the ADR 0008 flow this replaced), OAuth account, connected account,
social login

**Same name**:
Two account names are the same name when they differ only by letter case or by the separators
in them: Bob, bob, b_o_b and b-o-b are one name, and only one account may hold it. Uniqueness
is judged on that reading, never on the raw text, so a name cannot be taken twice by dressing
it differently. What the owner typed is what everyone sees. An account may change its name, but
the name it leaves behind is never handed to anyone else: a name belongs, once and for all, to
the first account that took it. Nobody inherits another player's name, and so nobody inherits
what people remember about it.
_Avoid_: slug, normalized name, canonical name

**Roster**:
The eleven champions shipped with the game (`docs/design/roster.md`), as opposed to forged
champions. The roster browser is the screen that lists champions.
_Avoid_: base champions, default cast

**Collection**:
The champions of the roster an account may pick: the four every account starts with, plus
every one it has recruited with laurels. A bot fields only its owner's collection.
_Avoid_: owned champions, roster (that is the ten the game ships), library, inventory

**Rotation**:
The three roster champions every player, a Guest too, may play for one week whatever their
collection, the same three for everyone, changing on a fixed weekly turn.
_Avoid_: free week, trial champions, loan

**Laurel**:
What an account earns by playing a match by hand, and spends to recruit a champion into its
collection. Never granted, never bought, and never spent on anything the server pays a
provider for: that is the ember's job, and the two never convert either way.
_Avoid_: coin, credit, point (that is the ladder's), ember (that is what the server spends),
mark (that is Sylra's)

**Tagline**:
The one-line play-style intent under a champion's name at select and in the roster browser.
On a forged champion it carries real weight: it is what tells four allies what an unknown
kit does.
_Avoid_: blurb (the legacy field name in code), motto, description

**Forge**:
The in-game workshop where a participant creates a forged champion from scratch: name,
appearance, stats, and spells, without leaving the game. An account feature (ADR 0006).
_Avoid_: editor, character creator, workshop

**Forged champion**:
A champion authored by a participant in the Forge rather than shipped in the roster. Its kit
is data composed from the same spell primitives as the roster and must fit the power budget.
Playable only in the Forge queue.
_Avoid_: custom champion, user-generated champion

**Ranked queue**:
The public matchmaking queue, roster champions only, filled with house bots for any seat
nobody takes; it starts by itself a few seconds after the first person queues, or at once on Start. A match from it is rated when each side holds a seat an account owns, by hand or
by its bot, and no Guest plays in it (ADR 0024), a Party's match included. Ranked here is the
same adjective as a ranked bot: in rated play.
_Avoid_: public queue, standard queue, solo queue, normal queue

**Private lobby**:
A lobby anyone opens, an account or a Guest (ADR 0036), and others join with its code or invite
link: played on the roster, never rated, scoring no points. It outlives its match, keeping its
code, its members and each one's side from one match to the next; whoever opens the link while
its match runs waits in it for the next one. Its host, whoever opened it while they are in it
and otherwise the next in line (those who played its last match first), starts the match, sends
its members into the Ranked queue as one Party, and may remove a member.
_Avoid_: custom game, room, custom lobby

**Invitation card**:
What an invite link shows a visitor with no account, a band at the top of the landing rather
than a layer (ADR 0036): who opened the lobby, how many are in it, whether its match is under
way, the name they will join under, and Join the lobby, with signing in and creating an account
offered beside it. A lobby that is full or has closed says so and offers to open one.
_Avoid_: invite screen, invite modal, welcome page, join page

**Party**:
Up to five people of a private lobby that its host sent into the Ranked queue together: seated
whole on one side, its match the queue's like any other, points included, and rated for nobody
when a Guest plays in it (ADR 0024). The lobby stands behind it, and the party comes back to it
after its match (ADR 0036).
_Avoid_: group, premade, squad, crew (that is the battle royale's team). Not the bots gathered on a
body in a Rally, which the playbook also calls its party.

**Feedback box**:
The box at the end of a match and in the pause menu that asks what to improve, saying that
one person makes the game. Optional, one line per match, kept in `feedback.jsonl` and read
with `scripts/feedback.mjs` (PRIVACY.md). It carries the words and the shape of the match,
never a name.
_Avoid_: survey, form, support ticket

**First steps**:
The short lines a newcomer's first matches show one at a time, picked from what is happening: learn
a spell, back off when hurt, cast at an enemy champion, take the last hit, recall with B (shown in
the lane until the player first recalls; the key also stands on the bar), let the minions walk into
an enemy tower first, rank a spell up, go home to spend the gold carried, buy the shop's suggested
item, and the goal. While a 5v5 champion is down and its gold reaches the suggested item, the wait
says to shop then: a fallen champion buys from anywhere. Backing off when hurt takes the card from any other step. A step leaves once
done or once said long enough, what a player does on their own counts as done, the browser
remembers what is done, and
the player can hide the guide for good (the settings bring it back). The shop's suggested item, the
next step of the build a house bot of that champion follows, is lit for everyone. The battle
royale has a list of its own, under the same rules and the same Hide guide: attack and cast at an
enemy champion, open a cache, stay in the light (standing in the Dusk, or about to be overtaken by
it, takes the card from any other step), what a takedown gives, fly a launch pad, and the ultimate
ready at level 6. They wait while the win card shows.
The Range has a short list of its own too: learn a spell, cast it at a Strikepost, and what the
plated post stands for; it leaves the lane's steps for the first match.
_Avoid_: tutorial (that is a scripted match), tips, coach (the bot seat's)

**Win card**:
What a battle royale says wins it, to the person on the seat when their champion lands (the drop's
end, or a drop-in's Arrival): a card at the left for a few seconds, gone sooner with its close
button, at most four short lines. Respawn: most takedowns when the light goes out wins, then fight
champions for takedowns, open caches for your build, stay in the light. One life: last one standing
wins, with its own lines. The **win line** under the top line keeps it said all match, small:
"Most takedowns wins · 4:12 left · you are 11th", "Last one standing wins · 23 left"; on a
desktop the Dusk's pill takes its place while the champion stands in the Dusk.
A Thornfray shows a card of the bout's own at each bout's landing, its win line saying that
bout's rule.
_Avoid_: objective (the Warden is the 5v5's), mission, goal (the goal across matches is the levels
of the points' line), tutorial

**Quick pick**:
The battle royale's one card between Play and the drop: the ten champions with no lanes, no bans
and no clock, the champion, skin and two sigils last played already chosen, a Random button and
Play. Duplicates are allowed, so nothing is ever taken.
_Avoid_: champion select (the 5v5's, with its lanes and its clock), draft, loadout

**Bot mark**:
The small BOT beside a bot's name wherever the battle royale names a seat: the kill feed, the
end screen's ranking. Every bot there has a name of its own, so the mark is what tells it from a
person.
_Avoid_: bot tag, AI label

**Practice**:
The offline match against house bots, the fill completing both teams around the person's
champion and lane preference on a new seed every match, the opponents' lane seats on the
Gentle player, or on the drawn house styles when the person picks Normal for the enemy bots at
its select (Gentle until they do, the choice kept with the browser's settings), run entirely
in the browser tab with nothing saved and no account needed. The
same simulation the rated match runs. Its clock holds while the player cannot play (a phone
waiting to be turned, the pause menu, the shop that opens by itself at the start) and picks up
where it stopped; a match against the server never holds. Its end sends the server the
practice report (PRIVACY.md): the scoreboard, the result and the minutes, nothing that names
anyone, the one thing the server learns of a match it never saw run.
_Avoid_: offline mode, sandbox, training, tutorial

**Range**:
The Star Orchard with one champion and the Strikeposts in its team's base, and nothing else
on the move: no waves, no camps, no ring creature, no Warden, no bots, no winner. A place to
feel a kit out on targets that stand still, run in the browser tab like Practice
(docs/plan-practice-range.md).
_Avoid_: training mode, sandbox, target practice

**Strikepost**:
A standing target of the Range: neutral, it never moves, never strikes back and never falls;
the hit that would fell it fills it again, and left alone a few seconds it fills and stands
back on its spot. One stands bare, one plated, so a kit reads against no resistance and
against a tank's. Pays nothing.
_Avoid_: dummy, target dummy, training dummy

**Forge queue**:
The matchmaking queue where forged champions are allowed, alongside roster champions. Every
other queue is roster-only. Rated on its own rating, separate from the Ranked queue's.
_Avoid_: atelier mode, custom game (that is a private lobby)

**Draft**:
A forged champion still being authored in the Forge: kit, stats, name, and splash art are
edited freely and previewed on the engine's stylized figure. Drafts are unlimited and free.
The 3D happens in two player-approved steps, both on the draft: the BUILD spends its embers
and produces the model, rigged (its skeleton comes with it) and with its weapon when one was
made, which the creator inspects and dresses in the workshop (and may rebuild, spending
again); ANIMATE, always last and always its own click, bakes onto that skeleton the clips
the creator picked from the provider catalog, at its own price. Neither waits on a finished
kit: the 3D is built from the chosen reference image and owes the spells nothing, so a
creator who arrives with an image can see it stand up before they have written a spell.
Full validation stands at the Seal, where it decides whether anyone else may meet the
champion. Neither seals: the Seal (its
own entry) is the creator's own separate click, in the editor's Actions rail.
_Avoid_: WIP champion, unfinished champion

**Rig**:
The skeleton inside a forged champion's model, made by the build in the same run as the
model itself and priced into it. It is not a step of its own: bones are what a Prop hangs on
and what a Clip file moves, so a build returns a model whose weapon can be placed in the
workshop immediately, without buying animations first to get a hand to hang it on. The
rigged body, not the static one, is what every client shows. A champion built before the
build rigged has none; its first bake rigs it once and pays the rig then.
_Avoid_: skeleton pass, auto-rig step, bone setup

**Seal**:
The creator's explicit click that marks a champion finalized: the kit, the art and the
model lock, and the champion may enter the gallery. It is the one gate where EVERYTHING
must hold, the power budget included: a champion nobody else can meet is the right place
to demand a legal one. It is an act on the whole champion, so
it stands with the other champion actions in the editor's right rail rather than inside any
one creation step (playtest: under the animations it read as a setting of the clips). Never
a side effect of another step (playtest: a lock that arrives unasked reads as a bug). The
seal spares the animations: a sealed champion re-bakes any clip freely. Unsealing is the
same door in reverse, any time, owner-only: the champion returns to a draft and leaves the
gallery until resealed. Reforge (its own entry) is the seal's one in-place kit exception.
_Avoid_: finalize button, lock, publish

**Reforge**:
Moving a sealed champion's kit numbers after the seal. One slice is live: the basic attack
reach, which decides melee or ranged, a feel a creator only discovers in a real match.
Owner-only and free; the changed champion is revalidated in full and must still clear the
power budget, so no reforge moves power past the seal.
_Avoid_: respec, rework, nerf/buff

**Spell animation**:
An ability key's own cast animation, picked by the creator from the cast and strike
catalogs in that spell's editor block. A spell without one plays the champion's shared
cast clip. Baked and re-baked freely like any clip, seal or no seal.
_Avoid_: ability clip, per-spell override

**Spell look**:
One ability's visual effects as data on the ability itself: the body of the bolt and what
it trails, the shape of the cast, the impact and the detonation, the floor of a zone and
what moves in it, an optional palette. Every word comes from a closed vocabulary the
renderer draws out of its own primitives, so a look can ask for nothing the shipped
catalog could not, and every number sits on a hard rail. A look travels with the champion
definition, which is what lets a champion invented after the client shipped have spells of
its own: the authored catalog is code keyed by champion id, and a forged id was never in
it. Any part a look leaves out keeps the game's default for that part. Cosmetic
throughout: the sim never reads a look, and the power budget never prices one.
_Avoid_: VFX config, particle preset, spell skin

**Look suggestion**:
A proposed spell look per key, written by a model from the champion's chosen splash and
its kit, in the same conversation form the kit and stat suggestions take. Every proposal
is checked word by word against the look vocabulary and then through the full validation
gate before it reaches the editor, and nothing touches the form until the creator applies
it. It generates no asset and downloads nothing, so it is priced as a model turn and not as a
build.
_Avoid_: VFX generation, effect art job

**Brief**:
The Forge's first door: one line of intent from the creator ("a stone warden who makes
leaving the lane expensive"), and a whole champion comes back written, in one answer.
Identity, role, the passive and four spells, base stats and growth, and the sentence the
splash art starts from, all fitted to the envelopes and cleared by the full validator
before the creator sees it, so what is proposed is playable as it stands. It exists
because assembling a champion field by field asks one person to be an art director, a
game designer and a technical artist at once: the brief makes the first champion something
to CHANGE rather than to author. Priced as one turn of a conversation, and like every
proposal in the Forge nothing touches the form until the creator takes it. It never
touches art, the 3D model or the sounds; asking again is another champion from the same
line. Drafts only.
_Avoid_: autogenerate, one-click champion, wizard

**Kit suggestion**:
A proposed passive and four spells, written by a model from the champion's own chosen
splash art. Suggestions arrive in a conversation the creator iterates in ("more mobility
on the E"); each answer is a whole proposed kit, shown with its derived descriptions and
its budget bill, and nothing touches the form until the creator applies it. A suggestion
must clear the same validation a hand-written kit does, and arrives fitted to the Kit
envelope line rather than tiptoeing under it, held under the Burst caps. The answer
streams: the creator reads the
comment as the model writes it. The creator may write in any language; the comment
answers in kind, the kit itself is English like the roster (ADR 0004). The thread and
its latest proposal are saved with the draft, so a reload finds them; nothing reaches
the form unreviewed. Drafts only: a sealed kit is locked.
_Avoid_: AI kit, autogenerated champion, chat bot

**Flavor line**:
One authored sentence per spell and for the passive: the spell's image in the
champion's world, shown in italics above the derived mechanics text, which the game
writes from the spec in the same words for every champion and which no one edits by
hand. A kit suggestion writes one for each; the creator rewrites it freely. English
like every card text, word-filtered like every card text, at most 160 characters.
_Avoid_: description, lore, tooltip text

**Stat suggestion**:
A proposed line of base stats and growth per level, written by a model from the
champion's role and kit (no splash needed) in a conversation the creator iterates in
("a tanky frontliner", "faster but frailer"). Each answer arrives fitted to the Stat and
Growth envelope lines, one shared factor per group over the points above each floor,
the melee or ranged choice and its reach held as asked; it is shown as read-only twins
of the two Stat polygons beside what moves, and nothing touches the live polygons until
the creator applies it. Applied, the vertices stay the creator's to pull. The thread
and its latest proposal are saved with the draft. Drafts only.
_Avoid_: AI stats, auto-tune, stat generator

**Clip file**:
An animation-only model file carrying one baked batch of preset clips, no geometry, riding
beside a champion's rigged body: the unit of the per-clip bake. Changing one animation
produces one new clip file; the other roles keep theirs. Champions sealed before the split
carry their clips inside a single model file instead.
_Avoid_: animation pack, clip bundle

**Mannequin**:
The neutral gray biped every catalog animation can be previewed on, instantly and at no
cost, before it is baked onto a champion. An app asset generated once (body, rig, and the
whole preset catalog as clip files) and shipped with the client, not a champion and not
anyone's own work.
_Avoid_: preview dummy, test character

**Ember**:
The one unit the Forge and the Academy both burn: what an account spends whenever the
server pays a provider on its behalf (ADR 0017). Every paid act is priced in embers by what
it actually costs us, so a 3D build is dear, a clip bake is a fraction of it, a 2D image a
fraction again, and a turn with the coach or the kit conversation cheaper still. Every
account receives a weekly grant of 100, which is a forged champion a fortnight, and it
rolls over; a brand new account is topped up ONCE to what one whole champion takes, art
included, because meeting a wall before having made anything at all is the worst place in
the Forge to meet one. The ledger is the same append-only one as before, with the balance
derived and never stored, and any failure refunds exactly what it debited. The creator
arbitrates their own week, trading rerolls against animations. One ember is one cent of
what the server spends, so the weights are read off measurement and never argued about:
`docs/design/generation-costs.md` holds them and `server/embers.ts` is the table.
A whole champion costs 115 plus its art.
_Avoid_: credit, token, generation token, point

**Creation**:
A champion someone forged, in the ordinary sense of the word. It is no longer a unit of
anything: what the acts of making one cost is counted in embers (ADR 0017). Building a
draft's 3D model, baking its animations and forging its weapon are each their own priced
act, and a technical failure of any of them refunds what it took.
_Avoid_: forge credit, creation credit

**Model reference**:
The technical 2D image the 3D generation accepts as its input: exactly ONE character,
full body, front view, A-pose, empty hands, plain background. A machine reads it against
those rules before a build spends on it, at the classify stage where stopping is still
free, and refuses only the two faults that make a model nobody can use (more than one
figure, a cropped body); it says what it saw, and the creator may build anyway, because it
is an eye and not a gate with a key. One figure only, because
the 3D builder reconstructs whatever the image shows: a multi-view sheet becomes a
multi-body model. Derived from the draft's chosen splash art and iterated by the player
like any other art kind (generate, view large, pick, iterate); the 3D build runs on the
exact chosen image, never a hidden regeneration. Stored under the art kind and asset key
`sheet` for continuity.
_Avoid_: model sheet (the old multi-view term), concept art

**Gallery**:
The public browse space of finalized forged champions: every finalized champion is listed by
default (the creator can remove it), sorted by recent or popular, with likes, reports, and a
free practice test-drive. Champions whose creator leaves sharing on (the default) are
playable by anyone from the community tab at Forge-queue select.
_Avoid_: workshop, hub, marketplace

**Prop**:
A separate model hung on a named bone of a champion's rig, the hand-held weapon foremost,
with its own grip offsets. A forged champion's weapon is always a prop, never fused into the
body mesh; it comes from the house weapon library or from its own generation. A forged
weapon places ITSELF the first time the workshop opens on it: the hand the rig names, and
the grip its own shape implies (a handle is thinner than what it swings). That is a
proposal like any other, shown and said out loud, and it becomes real only when the creator
saves the tuning.
_Avoid_: attachment, accessory

**House clip**:
An animation the repo ships itself: a Mixamo clip retargeted once onto the shared rig
skeleton (every forged biped shares its bone names) and served as an app asset, so applying
one to a champion is a file copy, no provider call, no credits. A champion that has baked
nothing BORROWS a five-role house set from the moment it is rigged, chosen by its weapon
family: a built model is seen playing (in the workshop and in a match) before its creator
has picked a single animation, and its own bake replaces the borrowed set whole. Borrowed
clips are named as borrowed wherever they show, and a champion cannot be sealed on them.
Curated in weapon-family sets (sword and shield, great sword, magic); every house clip is
baked facing the rig's rest forward and performs on the spot, because the game aligns a
champion to its rest forward and owns all movement. `scripts/bake_house_clips.mjs` is the
curation record.
_Avoid_: stock animation, builtin animation

**Workshop view**:
The 3D inspection and adjustment view of a forged champion's generated model, from the
static build onwards (validating the model BEFORE animating is the point):
turntable orbit and zoom, playback of the clip set under readable names, team color
preview, a match-view camera at in-game scale, and the display tuning (below) edited
live by the creator. Hanging the weapon needs bones, which a built model already has;
a champion built before the build rigged is told so plainly instead of shown an empty
bone list. A view of one champion, not a place; the place players create in
is the Forge.

**Display tuning**:
The creator's saved adjustments to how a forged champion's generated model is presented:
height, facing, ground offset, and the weapon prop's kind, bone, grip offsets, and uniform
size. The grip is the point of the weapon the hand holds: the workshop lets the creator
designate it with one click on the weapon itself, and the handle aligns onto the rig's
grip axis. Stored server-side in the sealed assets, clamped by shared bounds, and read by
every client in a match; pure presentation with zero gameplay effect, exactly like skins.
_Avoid_: model settings, transform
_Avoid_: model viewer, inspector, showroom

**Splash art**:
The painted illustration of a champion, in the shared style of the set: the champion's face
at select, in the roster browser, and on the profile. For a forged champion it is also the
creative starting point: the first thing the player makes in the Forge, and the source
everything else (model sheet, then model) derives from.
_Avoid_: portrait (the legacy name in code for the resolution chain), painting

**Power budget**:
The point envelope a forged champion must fit inside, the sum of three envelopes (Stat,
Growth, Kit) that never trade points with one another: every stat point and every effect
primitive in the kit has a cost, on top of hard per-field bounds and the Burst cap. What
makes forging a set of trade-offs instead of a max-everything form, and what makes a
champion with every envelope full the equal of the roster, never its better.
_Avoid_: balance score, point buy

**Stat envelope**:
The share of the power budget that base stats alone may spend, sized to the roster's
statsiest champion. Points the kit leaves unspent never flow into it.
_Avoid_: stat budget, stat cap

**Growth envelope**:
The share of the power budget that per-level growth alone may spend, sized to the
roster's best scaler.
_Avoid_: growth budget, scaling cap

**Kit envelope**:
The share of the power budget that the passive and the four spells together may spend,
sized to the roster's priciest kit. The line the kit conversation fits its proposals to.
_Avoid_: spell budget, kit budget

**Burst cap**:
The ceiling on what one cast may deal to a single target at rank 1, measured against a
reference target fresh out of the fountain: one cap for a basic spell, a higher one for
the ultimate, and one for the three basics together. It says what the power budget
cannot: the budget prices damage per second of availability, never the size of one hit,
so a nuke on a long cooldown was cheap and lethal at level 1 until the cap.
_Avoid_: damage cap, lethality score, one-shot rule

**Stat polygon**:
The Tuning tab's stat editor: an interactive polygon, one axis per priced base stat,
whose vertices the creator pulls outward to buy a stat and inward to free points. A
vertex stops where the Stat envelope runs out, so overspending is impossible by
construction, and the numbers are read at the axis tips, never typed. Growth per level
is a second, smaller polygon on its own Growth envelope. The melee or ranged choice is a
toggle beside it, an identity, not an axis: a melee champion's reach is pinned off the
polygon, a ranged champion's reach is one more axis. The envelope is the polygon's own:
lightening the kit never buys stat room, and no set of vertices reaches every rail. A
Stat suggestion lands on it whole when applied; the vertices stay the creator's.
_Avoid_: radar chart, spider chart, stat sliders

**Power dial**:
A spell's one intensity control: it scales the spell's amounts (damage, healing, crowd
control durations) inside the engine's bounds and stops where the Kit envelope or a
Burst cap runs out, saying which, exactly like a Stat polygon vertex. Structure (the
cast kind, the effect kinds, the shapes) is not its business: that comes from the kit
suggestion or the advanced editor. Rhythm (cooldown, mana cost, cast range, windup)
stays typed beside it, in plain units. The kit conversation's proposals arrive already
fitted to the Kit envelope line by the same scaling, one shared factor across the four
spells, the spells a Burst cap stops held there while the others take the room: the
model sizes roughly, the arithmetic lands the numbers.
_Avoid_: power slider, spell level

**Play**:
One rule of a playbook: a trigger over the observation plus the behavior to run while it
holds, with its parameters. Each decision slot, the first play whose trigger holds is the
one that acts.
_Avoid_: rule, node, behavior (that is the play's second half)

**Playbook**:
A bot's whole decision policy as data: an ordered list of plays, evaluated top down and
interpreted by one Policy in the sim. The micro (last hits, dodging, which key does what)
is the engine's, never the playbook's. The Laner is the default playbook every bot starts
as. Versioned like the Policy contract, and it grows only additively.
_Avoid_: brain, script, behavior tree, AI

**Kit**:
The part of a playbook that says what a bot works toward rather than what it does now: a
build, a skill order, and variants, each a trigger with its own build or skill order. The
first variant whose trigger holds is the kit in force, decided again at every purchase and
every skill point; none holding, the defaults are.
_Avoid_: loadout, profile, settings

**Build**:
An ordered list of items a bot buys toward, components resolved by the engine in order.
Longer than the bag: past six items the next one replaces the cheapest in the bag once the
gold covers the difference, and what the build does not want is sold first.
_Avoid_: item set, shopping list, item plan

**Variant**:
One conditional entry of a kit: a trigger plus the build or skill order to use while it
holds, ahead of the defaults.
_Avoid_: branch, override, situational build (that is what a variant is for, not its name)

**Stance**:
How the fight behavior holds distance: kite (attack from the edge of range and give ground
to whoever closes), front (walk in), poke (cast, then step back). Auto picks kite for a
ranged champion and front for a melee one.
_Avoid_: positioning mode, aggression, range setting

**Odds**:
How a fight stands before it is taken, read from team vision: the strength of the allied
champions within a radius (the bot included, each weighed by health and level) over both
sides' together. One half is an even fight, above it an advantage. A play reads the odds
as a trigger, and the fight's commit is the odds under which the bot never walks in.
_Avoid_: win probability, power score, threat level

**Freeze**:
Keeping the enemy wave in front of one's own lane tower: last hits only, standing just
ahead of the tower and holding still between them, so the wave dies to the tower, the
gold is the freezer's, and the enemy laner must come deep for any farm at all. One of the
two intents of the wave management behavior; the same verb as the human's S.
_Avoid_: hold the lane, stall, camp the tower

**Shove**:
Hitting the wave to send it at the enemy tower, which is what farming the nearest minion
does. The other intent of the wave management behavior; the Laner's default farm.
_Avoid_: push (that is walking the lane with the wave), clear, fast push

**Lane opponent**:
The enemy champion the team has seen the most inside a seat's assigned lane over the last
three minutes; none when nobody was seen there. What "adapt to the opponent" adapts to
before a fight starts.
_Avoid_: laner, matchup, counterpart, vis-a-vis

**Lane partner**:
The allied champion with the same assigned lane as a seat (two top, two bot, one mid): who
a seat lanes beside, known from the start of the match.
_Avoid_: duo, lane mate, buddy

**Coach order**:
The one live instruction a bot's owner can give it during a match: go to a lane or point,
take the Warden, focus a target, back off, group on an ally, hold, free. One active at a
time, persistent until released or done, free like a movement intention, sent as a typed
ping. A bot obeys only its owner.
_Avoid_: command, directive, ping (the order rides on one, it is not one)

**Academy**:
The in-game place where an account writes and tests a bot: the conversation that edits the
playbook as patches, the play list beside it, and local sparring at full speed. An account
feature. Making a bot there is a way through five steps, each a page of the same bot: the bot
itself, its kit and its playbook with the coach beside both, sparring, then play; a bar across
the top jumps between them and Back and Next at the foot walk them in order.
_Avoid_: bot editor, bot forge, workshop, trainer, wizard (for the steps), tab (for a step)

**Ranked**:
A bot its owner marked available for rated play: the Arena's rounds and play now, and the
empty seats of live matches, where it takes a seat before a house bot. The owner's one
switch; off, the bot only spars.
_Avoid_: deposited (the store's word), in the pool, active

**Arena**:
The server-run competition of ranked bots: hourly rounds and on-demand "play now" matches
against the pool, played at full speed with no one present and never coached, rated on the
account's Arena rating, watched afterwards as replays.
_Avoid_: tournament, league, bot queue, night mode

**Sparring**:
An unrated match run only to test a bot: locally in the Academy at full speed against
house bots, or on the server to decide whether a proposed playbook change wins more before
it is applied. Never moves a rating; every bot gets the same server sparring allocation.
A series is five such matches at once, the bot's current playbook against its previous
version on the other side, the side alternating, summed into one reading.
_Avoid_: practice match (that is the human's offline match), test match, simulation

**Briefing**:
The report a bot's owner reads after the Arena has played: results and rating movement,
time and deaths per play, and the night coach's proposed playbook changes with what
sparring said about them. Nothing is applied without the owner unless they opted in, and
every applied change is a version they can undo.
_Avoid_: night report, digest, summary

**Record**:
A bot's list of the matches it played, newest first: sparring and series in the Academy,
Arena matches, and live matches where the account fielded it. Each entry carries its
kind, its result, the bot's line (kills, deaths, assists, creep score, the build it ended
on), the playbook version that played, its plays, and its replay. Capped per bot, the
oldest leaving first. The tally of won and lost is the record in the sports sense, read
one kind at a time so rated play is never blended with the sparring behind it.
_Avoid_: history, match log, ledger, and "record" for a stored replay (that is a replay)

**Replay bar**:
The replay's own controls: the badge, the speeds, the clock, the scrub track and the marks.
It rides just above the HUD's bottom block, measured rather than guessed, so it never lands
on the champion's health, mana or gold; it is dragged by its badge to anywhere else, folded
to its handle with H (the clock and the way out stay), and both choices are remembered per
browser. Dragged out of reach or left behind by a smaller window, it comes back inside on
the next open, and a double-click on the badge puts it home.
_Avoid_: timeline, scrubber, seek bar

**Replay**:
A match played again rather than filmed: the record keeps the seed, the picks (a bot's
playbook embedded whole) and the commands, and the viewer rebuilds the sim and runs it. A
match compresses to kilobytes that way, and the live path and the replay path cannot drift
apart because both go through the same functions. What it costs is that a replay is only
faithful while the sim and the content it reads are the ones that played: a champion, an
item or the map moving would make yesterday's replay play out a match that never happened.
Three guards say so instead: the replay version, bumped by hand when the sim's own code
changes; the content fingerprint, computed from the tables themselves so nobody has to
remember; and the check trail, where the match stood every ten seconds, which the viewer
compares as it plays. A record that fails the first two is not played and says why; one
that drifts mid-play stops at the first mark that differs. The trail is about a kilobyte a
match, against the five megabytes a recorded one would weigh (measured), which is the
whole reason a replay is re-simulated rather than filmed.

**Death card**:
The scene of one death on a Match sheet: where the champion fell, the allies and enemies
within reach, whether an enemy tower had it in range, and the champions and structures
around it, in words and as a thumbnail of the map. What turns "six deaths on the chase
play" into a rule to fix.
_Avoid_: death recap, kill cam

**Bot page**:
What anyone signed in may read of a bot before playing it: its owner and champion, its
rated tally and its ratings by tier, its rated matches with their lines, builds and
replays, and its playbook when the owner opened it (the owner's switch, off by default).
The page reads the same to everyone, the owner included: closed is closed, and the owner
reads their own playbook in the Academy. Reached from the ladder and the pool.
_Avoid_: scouting report (the plan's measuring script), profile (that is an account's)

**Challenge**:
An on-demand Arena match against one ranked bot the challenger chose, from the bot's
page: the challenger's bot on one side, the chosen one on the other, house bots around,
played by the server now, unrated, from the same daily allowance as play now, on both
Records.
_Avoid_: duel, friendly, custom match

**Tier**:
The named band a rating sits in, the same on every ladder: Recruit below the base rating,
then Regular, Veteran, Elite and Legend by steps of a hundred. A place a number reads as,
never a separate score.
_Avoid_: rank (that is the position on a ladder), league, division, and other games' metals

**Match sheet**:
The reading of one entry of a Record: both teams' scoreboard with their builds, time and
deaths per play, the bot's deaths with their minute and the play that held, each a link
into the replay a few seconds before, and the replay itself.
_Avoid_: match detail, post-game screen, summary, report (that is the Briefing's material)

**Rating**:
The Elo of one rated subject on one ladder, one per way. An account holds the two ways a
person sits for, by hand and the Forge queue; a bot holds the two it plays, live and the
Arena. A match moves only the rating of the way each owned seat was played; house bots
move none.
_Avoid_: MMR, Elo (the algorithm, not the number), score

**Rated subject**:
What a seat's rating belongs to: the account for a seat played by hand or in the Forge
queue, the bot for a seat its owner's bot played live or in the Arena (ADR 0016). The
owner is named beside a bot everywhere it appears, but the number is the bot's.
_Avoid_: owner, holder, player (ambiguous, see Participant)

**Points**:
What a human seat earns in a public queue match for its actions there, times the match's weight
at that moment, banked on the player's line of the ladder as they come and kept whether or not
the match is finished (ADR 0027). A minion or camp last hit is 1, a champion kill 10, an assist
5, a tower the team takes 15, a ring creature or the Warden 15, an Ascendant 25, the win 50 and
a loss played through 15, the last two only to a seat still playing at the end. The weight is
the people's times the bots': two with a human on the other team, one and a half with another
only on the seat's own, one alone; and half for a seat whose opposing lane seats play the Gentle
player, which the match's start decides. Deaths cost nothing, and a seat left to a bot earns
nothing more for its player. Never spent, and distinct from the rating, which only rated matches
move, and from laurels and embers. The points a line holds climb as levels, read off the line's
points in the 5v5 and the battle royale alike wherever the level shows (the own panel, the
ladder box of the pause menu and the end screen, Respawn's end card; ADR 0033), and in the
same words: Level 2 at 50 points, each next level a little further, the bar running from the
last one reached to the next. They show before the card too, off the same points: the
wash of a Respawn death says the level and the points to the next, a note under each pop of
points in a battle royale says where they leave it, the home's Respawn card greets an account
that has played before with its level, and the card's Play the next match carries the points
still wanted. Plain numbered levels, never named after the ladder or anyone on it, and not a
champion's level.
_Avoid_: score (the scoreboard's word), XP (the champion's), rating

**Ladder**:
The ladder of every human, the one the landing shows and the home's shows first: the accounts
and the Guests together, ranked by their points, a line taking its place with its first points
(ADR 0027). Beside it stand the rating ladders, the rated subjects of one way ranked by their
rating, one per way: the two ways a person sits for rank accounts, the two a bot plays rank bots
with their owner named beside each, shown inside the home, the Academy and profiles as before. A
position on any ladder is a rank. On a rating ladder a subject takes its place after three rated
matches on that way, and the same emblem, rating and rank show wherever it appears.
_Avoid_: leaderboard, ranking, board, standings

**Placement**:
A rated subject's first three rated matches on one way, before it takes its place on that
ladder. A subject in placement shows how many it has played of the three.
_Avoid_: calibration, provisional, unranked (that is a match nobody rated)

**Form**:
A rated subject's latest rated results on one way, newest first, read as a row of wins and
losses.
_Avoid_: streak, run, momentum

**Emblem**:
The image of a tier, one per tier, the same everywhere the tier shows: the ladder, an
account's place, and later the lobby and the scoreboard.
_Avoid_: badge, medal, rank icon, crest

**Way**:
How an owned seat was played: by hand, by the account's bot in a live match, by that bot
in the Arena, or by hand in the Forge queue. One rating and one ladder per way, held by
the way's rated subject.
_Avoid_: mode, queue (where the match came from, not how the seat was played), category

**Region**:
One of the Wanderseed's six faces: the Sanctuary, the Open ground, the Ruins, the Cypress
groves, the Lakes and the Cliffs, each with a heart where its golden cache stands.
_Avoid_: zone (a spell's ground effect), biome, area

**Calm**:
The first minute and a half after landing, before the Dusk first moves.
_Avoid_: grace period, safe time

**Loot**:
What replaces the shop in the battle royale: the next piece of the champion's house build,
given at once by a cache, a camp or a takedown.
_Avoid_: drop (the landing), reward, item pickup

**Graft**:
A lasting gift a champion chooses on the Wanderseed: one of three cards offered over the
globe during the drop, then on events (takedowns, caches, a Seedfall cache, a big creature,
some levels). In a Thornfray a bout won is the only offer, made over the next Lull's globe and
held for the next bout. An offer waits until the champion picks, with no time limit. Each Graft
has a grade: a **Sprout** raises a raw stat and stacks twice, a **Bough** changes a rule, a
**Heartwood** changes the kit and shows on the champion for everyone to see.
_Avoid_: augment, boon (the Warden's), perk, upgrade, card alone; tier (a rating's band)
and rarity for the grade

**Seedfall**:
A seed of the Star Orchard falling on the Wanderseed at a time and place called thirty
seconds ahead, inside the light, five a match from two minutes after landing (two seeds at
once in Respawn, which opens with the Opening Seedfall). Its impact throws up and hurts whoever
stands under it. In code, prefer seedfall-prefixed names: seed alone is the match's rng seed.
_Avoid_: supply drop, air drop, care package

**Opening Seedfall**:
Respawn's first Seedfall, a minute after landing and called in the calm, before the five that
every match has; One life keeps its calm without one.
_Avoid_: bonus drop, early drop

**Seedfall cache**:
What a Seedfall leaves where it landed: a cache that takes three seconds to open, any hit
breaking the opening, and pays a piece, a full heal and a Heartwood Graft. It never comes
back, in either variant.
_Avoid_: legendary chest, crate

**Clamor**:
The sound and the minimap flash a takedown leaves for three seconds, heard by bearing and
distance; late in One life, bots answer it.
_Avoid_: ping, flare, fight marker, kindling

**Rising**:
A big creature or the Warden coming up on the Wanderseed, called thirty seconds ahead,
the Warden's inside the light.
_Avoid_: spawn, boss fight

**Lodestar**:
The leader everyone steers by, shown to all on the globe every twenty seconds: the score
leader in Respawn, the takedown leader in One life from the Dusk's second closing. Taking
them down counts double and pays a piece.
_Avoid_: bounty, crown, kill leader, lantern

**Ablaze**:
A champion on a run of takedowns without dying (three in One life, five in Respawn, the
three longest runs only), shown to everyone every fifteen seconds. Ending the run snuffs
it out and pays pieces.
_Avoid_: on fire, killing spree, heating up

**Burr**:
Respawn's score to settle: whoever takes a champion down carries that champion's Burr for
sixty seconds, seen by nobody but the champion it was taken from (a bearing at the screen's
edge, a line on the wash of the death, a red light where the carrier stands on the globe of the
wait). Taking the carrier down while it lasts counts double
and pays a piece; a later takedown of the same champion moves the Burr to the new taker.
_Avoid_: bounty, nemesis, vendetta, revenge mark, grudge

**Reprieve**:
One life's one comeback: a champion that falls during the calm comes back once, eight
seconds later at the edge of the light with sixty percent of its health. The fall still
counts for whoever landed it. (First proposed as "Second wind", a name another game's
revive already carries.)
_Avoid_: second wind, gulag, redeploy, extra life

**Last light**:
Respawn's last closing of the Dusk, until the light goes out at the end of the match (its
last 72 seconds): a takedown counts double on the score, a Lodestar's four, for people and
bots alike, and the rank line shows "x2" while it lasts. No death is final.
_Avoid_: sudden death, final circle

**Fevertide**:
Respawn's half minute when the Wanderseed's sap runs hot, once a match at 2:30 after the landing,
called twenty seconds ahead: every spell a champion casts while it lasts comes back in half its
time and gives half its mana back, for people and bots alike. One life and the Thornfray have
none of it.
_Avoid_: frenzy, rampage, power hour, cooldown reduction (a stat), haste (a speed)

**Hastening**:
One life's Dusk hurrying, by up to thirty seconds at a time, when the field first falls to
sixteen and again to eight. (First proposed as "Quickening", a name another game's signature
attack already carries.)
_Avoid_: quickening, zone speedup

**Arrival**:
A battle royale drop-in's coming down: the seat a person takes from its bot in play lands
fresh (full health and mana, everything ready), its tally from zero, in its Grace. In Respawn
it comes down at the middle of the field at least, in level and in the worth of its build (the
next pieces of its own build given until it is), a few steps from a fair first fight (a bot out
of combat, the softest in reach, no higher in level, in sight of each other, nobody else near),
else at a quiet spot, its Grace waits for the person's first order, and it carries its
Upstart; in One life at a quiet spot, as the bot left it.
_Avoid_: spawn, deploy

**Grace**:
The three seconds a champion just come down (an Arrival, a Respawn return) can be neither
hurt nor targeted; its own first attack, cast or sigil ends it early. A Respawn Arrival's waits
for the person, whose screen may still be loading: past its three seconds it lasts until the
seat's first order of any kind, fifteen seconds at most. Not the Calm, which is the whole field's.
A word of the code for now: players see the Untouchable status, and the word needs an IP check
before any player reads it (another game's respawn points carry it).
_Avoid_: spawn protection, invulnerability

**Upstart**:
A Respawn champion come down into the running match with no takedown to its name: a drop-in
at its Arrival, whose tally starts from zero, or any seat, a bot's as a person's, back from a
fall before it has taken anybody down. Its hits on champions land half again as hard until its
first takedown, its fall, or thirty seconds after it came down. Nothing shows it, on a screen
or to a bot. The match's landing gives none, every seat starting level there; One life has
none.
_Avoid_: newcomer buff, catch-up bonus, rookie edge, comeback mechanic

**Pad slam**:
The hit a launch pad's flight makes where it comes down, after the flyer steered it within
twenty-five meters: it hurts and slows the enemies standing there.
_Avoid_: ground pound

**Death beat**:
The camera on whoever took a champion down, right after the fall. In One life, the two and a
half seconds it holds on them, before following them. In Respawn, the first second of the wait,
before the globe rises: it follows them, the fallen seat alone being sent their champion and
where they stand through the wait, so their body is drawn though a fallen champion sees nothing;
it holds on where the champion fell when nobody landed the fall or they are down too. On the
globe the Burr's red light shows where they stand, and the camera is back on the champion as
it returns. No bot's observation reads any of it.
_Avoid_: kill cam, death recap

**Thornfray**:
The mode of eight champions on the Wanderseed playing six short bouts in a row, each to a rule
of its own, the bushels of every bout adding up to the match's winner (ADR 0035). A seat keeps
its champion, skin and sigils all match; house bots fill the seats people do not take. In
design (docs/design/thornfray.md), not yet in the game.
_Avoid_: rounds mode, tournament, series, cup

**Bout**:
One of a Thornfray's six short contests, 90 to 120 seconds on a Thornyard, its kind drawn from a
pool: each kind has its own rule, its own Dusk and its own count, and either One life's death
or Respawn's. Every seat lands fresh at a bout's start, at the level and build the bout's
number gives, with the prize Graft if it won the bout before, and leaves it with a place.
_Avoid_: round (the Arena's hourly rounds, a jungler's round of the camps), stage, heat (a
tower's), trial, game

**Final**:
A Thornfray's sixth and last bout, drawn like the others, where every place pays double bushels.
_Avoid_: finale, decider, sudden death

**Bushel**:
What a seat earns for its place in a bout: five for the first, then four, three, two and one,
none for the last three; twice as many in the Final. The most bushels after the Final wins the
Thornfray; more bouts won, then the better place in the Final, settle a tie. Never banked:
the ladder's points are another thing. Written lowercase in game text ("17 bushels · 2nd").
_Avoid_: points (the ladder's), score (a bout's own count), placement (a rated subject's first
matches), mark (the hunted's, a bot's)

**Thornyard**:
The part of the Wanderseed a bout is played on: a cap around one region's heart, drawn for each
bout, outside which the Dusk burns from the first second. Every landing and every return comes
down inside it.
_Avoid_: arena (the bots' competition), zone (a spell's ground effect), map, ring (the creature
site's), field, cap alone (the Dusk's)

**Lull**:
The ten seconds over the globe before each bout: the last bout's end beat, the table of every
seat's bushels, the next bout's rule in one line, and the landing pick inside its Thornyard; the
last bout's winner is offered its Graft there. In the sim it is the next bout's drop.
_Avoid_: interlude, intermission, break, calm (the battle royale's first minute and a half)

**Lastwick**:
The Thornfray bout where a fall is out for the bout and the last champion standing wins, under a
Dusk that closes on its Thornyard in a minute and a half; the places are the order of the falls.
_Avoid_: last standing (the battle royale's award), last man standing, survival round

**Starglean**:
The Thornfray bout where a fall costs five seconds and the most gleaned when its clock runs out
wins: a cache opened counts one, a golden cache two, a Seedfall cache three, the Seedfalls
coming three at once every half minute; a takedown takes one from the fallen.
_Avoid_: seed race, loot race, collect round

**Emberstray**:
The Thornfray bout where a fall costs five seconds and the most seconds standing in the Glow
when its clock runs out wins. Everyone inside the Glow counts, so the way to count alone is to
clear it.
_Avoid_: king of the hill, capture point, zone control, ember (that is what the server spends)

**Glow**:
Emberstray's goal: a ring of light twelve meters across that rests twelve seconds, then drifts at
a walk to its next stop across the heart of the Thornyard, its route drawn at the landing and
always inside the light. A champion standing in it counts its seconds.
_Avoid_: the circle, the zone, the hill, the point, ember, crown

**Mauldrum**:
The Thornfray bout fought in the Cliffs around a Voidmaul risen early: a fall costs five seconds,
and the most struck on the Voidmaul when its clock runs out wins. Each blow on it counts its damage, rounded,
the blow that fells it 400 more, and a takedown takes a fifth of the fallen's struck.
_Avoid_: boss race, raid, damage meter, maul (the creature's own name is the Voidmaul)

**Seedwrest**:
The Thornfray bout where a fall costs five seconds and the most seconds carrying the Sunpith
when its clock runs out wins. Only its carrier counts, so the way to count is to take it from
whoever holds it and live.
_Avoid_: capture the flag, keep away, ball carrier, the Burr (Respawn's own)

**Sunpith**:
Seedwrest's goal: one glowing pith lying at the heart of the Thornyard. A champion walking over
it takes it up and carries it at its feet; when the carrier falls it lies where they fell, and
left alone ten seconds it goes back to the heart. Every champion sees where it is: a sun-gold
pith in husk fronds, floating over its carrier's head, and a gold arrow at the screen's edge
while it is off the screen.
_Avoid_: the flag, the ball, the seed (a Seedfall's), the Burr, the orb

**Cairnhold**:
The Thornfray bout where a fall costs five seconds and the most seconds held over three Cairns
when its clock runs out wins. A Cairn stays its holder's until another champion claims it, so
each one held counts for its holder at once, wherever the holder stands.
_Avoid_: capture points, domination, territory, control points, the Glow (Emberstray's)

**Cairn**:
One of Cairnhold's three goals: a ring of stones nine meters across standing twenty-one meters from
the heart of the Thornyard, the three a third of a turn apart. A champion standing in it alone
for two seconds claims it, and every second it is held counts for its holder; a second champion
in it stops the claim, and a champion still untargetable from its return cannot claim one.
Each is a stack of rough stones at its ring's heart, its crown stone lit in its holder's color.
_Avoid_: the point, the flag, the base, the zone, the Glow

**Wreathfall**:
The Thornfray bout where a fall costs five seconds and the most takedowns when its clock runs out
wins. The leader wears the Gildwreath, and taking its wearer down counts three, so the leader is
hunted and one won fight can turn the bout.
_Avoid_: deathmatch, kill race, bounty, king of the hill, headhunt

**Gildwreath**:
Wreathfall's goal: a wreath of gilded fronds floating over the standing champion with the most
takedowns, once anyone has one. Nobody picks it up: it goes to the leader by itself, stays where
it is on a tie, and is worn by nobody while its wearer is down. Taking its wearer down counts
three takedowns. Every champion sees who wears it, and a gold arrow at the screen's edge points
to its wearer while they are off the screen.
_Avoid_: the crown, the bounty, a bot mark, the Burr

**Sapchase**:
The Thornfray bout where a fall costs five seconds and the most Sapwells drunk when its clock runs
out wins. One Sapwell stands at a time; the moment it is drunk the next wells up somewhere else in
the Thornyard, so the bout is a run of races, each ending in a fight over who stands in it alone.
_Avoid_: capture the flag, race, checkpoints, the Glow (Emberstray's), a Cairn (Cairnhold's)

**Sapwell**:
Sapchase's goal: a pool of bright sap eight meters across welling up out of the ground inside the
Thornyard, one at a time. A champion standing in it alone for a second and a half drinks it and
counts one; a second champion in it stops the drink, and a champion still untargetable from its
return cannot drink. Once drunk it runs dry, and the next wells up sixteen to thirty meters away.
_Avoid_: a cache (what a champion opens for gold), a Seedfall, a potion, a fountain
