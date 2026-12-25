# Roster and vocabulary (draft)

Status: accepted (grill round 3). Numbers are deliberately absent; balance lands with implementation. See ADR 0004 for the naming policy.

The per-champion ability lists below summarize the CURRENT kits (the v2 redesign);
`docs/design/kits-v2.md` is the detailed design with verdicts, structural numbers, and bot
playbooks. Identities, roles, and lanes are unchanged from launch. This file remains
authoritative for the vocabulary table and the roster's coverage intent.

## Game vocabulary

| Concept | Our name |
|---|---|
| Team core structure | **Sanctum** |
| Picked utility spells (2 per participant) | **Sigils** |
| Blink sigil | **Riftstep** |
| Move speed sigil | **Zephyr** |
| Burst heal sigil | **Mend** |
| Damage-over-time plus healing reduction sigil | **Sear** |
| Shot-stopping dome sigil | **Stillward** |

Kept as generic genre vocabulary: tower, minion, lane, brush, recall, fog of war, fountain.

## Ability primitives

Every ability below is composed from a small set of shared, data-as-code effect primitives. This is what makes 10 champions (50 abilities) feasible in the sprint:

projectile (line, cone, wave, chain) - traveling dash and blink - zone (damage, slow, heal, vision, reveal) - wall - aura - shield and heal - crowd control (slow, root, stun, knockup, knock-aside, pull, taunt, fumble) - stealth and the lurk - stat modifier - on-hit stacks - conditional effects - empowered attack - cooldown events - recast - charges - hidden pod.

## The fourteen champions

### Korrath, the Bulwark (Tank, top)

An immovable frontline anchor: the fight happens where he says it does.

- Passive, Shieldskin: gains a small shield after a few seconds without taking damage.
- Q, Shield Slam: telegraphed melee cone strike that slows.
- W, Iron Wall: raises a real stone rampart across the aim, blocking paths and dashes for a beat.
- E, Earthgrip: fissure skillshot that pulls the first enemy hit; a target dragged against terrain (his own rampart included) is stunned first.
- R, Earthbreak: a true leap with a telegraphed landing; the epicenter knocks up, the rim only slows.

### Dain, Emberfist (Fighter, top)

A momentum brawler who banks Heat and spends it in beats.

- Passive, Heat: attacks build Heat; at full Heat the next ability deals bonus damage.
- Q, Blazing Jab: traveling punch through enemies on its line; hitting a champion refunds half the cooldown, killing one resets it. Minions and camps never move it.
- W, Cinder Guard: a jump onto an ally in reach (no ally, no cast); self shield plus a burn on enemies where he lands, and a shield broken by damage detonates around him.
- E, Ember Flurry: ignites the next attack: bonus damage, a splash behind the victim, one extra Heat stack.
- R, Emberfall: calls a comet down on a telegraphed zone; the epicenter stuns and burns, the rim slows.

### Sylra, Thornweaver (Mage, mid)

A zone-control mage; standing near her victims is itself a mistake.

- Passive, Barbed Marks: abilities mark enemies; the third mark roots briefly.
- Q, Thorn Bolt: line skillshot that chains once to a second nearby enemy; both hits mark.
- W, Bramble Field: zone dealing damage over time and slowing; marks on entry.
- E, Verdant Shell: shield on self or an ally that bursts thorns (damage plus a mark) when it breaks or expires.
- R, Overgrowth: large zone that roots everyone still inside after a delay; at max rank the detonation leaves a lingering slow patch.

### Fenn, the Quickblade (Assassin, mid)

A single-target executioner who commits hard, in and out.

- Passive, Opportunist: bonus damage against low-health targets; a takedown on a recently struck champion resets Lunge.
- Q, Lunge: traveling dash, visible and interceptable.
- W, Twin Fangs: two fast projectiles; bonus damage against isolated targets.
- E, Smoke Veil: brief stealth and move speed.
- R, Shadow Flurry: a windup, then a traveling strike down a short line, untargetable only in flight; recast within the window to blink back to the cast position.

### Elowen, Mistward (Battlemage, mid or flex)

A skirmishing mage who bends vision itself.

- Passive, Mistborne: dealing ability damage grants brief move speed.
- Q, Mist Lance: piercing line poke.
- W, Veil: zone that blinds enemies inside and conceals allies within the mist.
- E, Drifting Step: short blink, the roster's one true teleport.
- R, Whiteout: large slow-and-damage storm; an enemy walking out over the rim is knocked back inward.

### Vesk, the Longshot (Marksman, bot)

Artillery range, immobile and terrifying: distance is damage.

- Passive, Deadstill: attacks against slowed or immobilized targets deal bonus damage.
- Q, Piercing Round: very long line skillshot whose damage grows with distance traveled.
- W, Caltrops: zone slow.
- E, Backstep: short vault that leaves a caltrop patch at the launch point, plus an attack speed reload.
- R, Horizon Shot: map-crossing projectile; a short slow up close, a longer stun the farther it flew.

### Ashvyn, Nightbow (Marksman, bot)

A mobile duelist marksman on a rhythm of thirds.

- Passive, Twinshot: every third attack strikes twice.
- Q, Shadow Volley: cone of arrows.
- W, Hunter's Step: traveling dash that primes the Twinshot counter.
- E, Pinning Arrow: single skillshot that roots at long range, slows up close.
- R, Eclipse Rain: arrow storm zone that reveals enemies inside for its duration, and hidden pods.

### Maera, Tidecaller (Support, healer)

The tide gives and takes in the same wave.

- Passive, Spring Tide: her heals splash a portion onto a second nearby ally.
- Q, Tide Surge: wave skillshot that damages enemies and heals allies it passes through.
- W, Rising Spring: heal-over-time zone; allies in critical health heal double.
- E, Undertow: slowing wave skillshot.
- R, Great Wave: giant wave that sweeps enemies aside and shields the allies it passes.

### Torv, Stonehorn (Support, engage tank)

The one who starts the fight; the earth answers.

- Passive, Bulwark Aura: nearby allies gain a small armor bonus.
- Q, Horn Charge: traveling charge that plows bystanders aside; the impact point knocks up.
- W, Challenge: taunts nearby enemies briefly.
- E, Tremor Stomp: area burst around self; already-slowed enemies are rooted instead of slowed again.
- R, Faultline: line shockwave that stuns along its path; the crack stays marked and erupts a second time (the Aftershock).

### Rhoka, Wildclaw (Skirmisher, flex)

A diving brawler who feeds on extended fights.

- Passive, Rend: attacks apply stacking bleed; three or more bleeds inflict grievous wounds.
- Q, Pounce: traveling leap; hitting a bleeding target refunds most of the cooldown.
- W, Savage Sweep: claw burst around self, bonus damage per bleed stack on targets.
- E, Primal Howl: area slow plus self attack speed surge.
- R, Apex Frenzy: attack speed surge; while it holds, attacks on bleeding targets heal Rhoka.

### Nisk, the Hushdart (Marksman, bot)

A small, quick prankster of the brush: hard to see, and it punishes careless walkers. The
eleventh champion, added after launch (`src/sim/content/champions/nisk.ts`).

- Passive, Lie Low: after keeping still, or keeping to one brush, for a beat, Nisk is hidden from enemies until it acts, moves in the open or leaves the brush (the lurk). Its first attack out of hiding swings with a burst of attack speed.
- Q, Pepper Dart: a dart of magic damage that makes its target fumble briefly: its attacks miss.
- W, Hightail: a short sprint, and a little speed at all times once learned.
- E, Bittertip: for a few seconds every attack poisons, each hit renewing the one poison instead of stacking another.
- R, Sourpods: hidden pods from a store of charges, a few on the ground at once for minutes, seen by an enemy only under its own reveal zone, never by walking near; an enemy champion stepping on one bursts it into a cloud of poison that slows.

### Ostrand, the Pledgeblade (Fighter, top)

A knight who picks one enemy and will not let go. The long form is `docs/design/ostrand.md`.

- Passive, Sworn: the first enemy champion he damages is his Sworn for a few seconds: faster toward it, harder on it, a heal and a Lance Drive refresh on its takedown.
- Q, Lance Drive: a short line thrust that slows, harder on the Sworn.
- W, Standard: a planted banner zone where allies take less damage from champions and enemies are revealed.
- E, Gauntlet Throw: a skillshot that names the Sworn; recast to dash to it.
- R, Oathfield: a closed ring of wall around him; nobody walks or dashes in or out, projectiles fly over.

### Ysmer, the Turnlamp (Support, bot)

A hooded lamplighter who trades places: a friend pulled out of harm, a foe pulled into hers.
The thirteenth champion; the long form is `docs/design/ysmer.md`.

- Passive, Homeward Glow: she and allied champions near her move faster while badly hurt.
- Q, Wick Shot: a slowing bolt of lamplight.
- W, Hung Lantern: a lantern hung just ahead of her that mends allies and reveals enemies; recast to return to where she stood when she hung it.
- E, Changeling Spark: a skillshot; the enemy champion it strikes trades places with her and is slowed.
- R, In My Stead: the champion nearest the aim, either side, trades places with her; an ally is shielded, an enemy rooted.

### Sabran, the Graveknock (Mage, mid)

A sexton who strikes the ground with a staff and raises the drowned dead of the village. They do
the fighting; alone, Sabran is frail. The fourteenth champion; the long form is
`docs/design/sabran.md`.

- Passive, Restless Ground: dead climb out by themselves, faster in a fight and when anything falls nearby.
- Q, Wake the Village: a crack runs along the ground to the aim and three climb out along it.
- W, Marked for Earth: a bolt that marks an enemy; every one of the dead goes for it, faster.
- E, Hollow Step: Sabran sinks into the ground and climbs out where the farthest of the dead stood; that one is lost.
- R, Open the Barrow: a charged strike splits the ground; six climb out and every one is a Mourner for a while.

## Coverage check

Roles: 3 top (tank, two fighters), 4 mid or flex (two mages, assassin, battlemage), 3 marksman, 3 support (heal, engage, trade places), 1 skirmisher flex. These are the home lanes (`CONTEXT.md`): the fill completes a team by them and the sim seats each champion in its own. Every crowd-control primitive, projectile shape, and zone type is exercised by at least one kit, so the roster doubles as a test matrix for the effect system.
