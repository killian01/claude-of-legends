# Sound

**Effects**. The game plays mono Vorbis takes on a shared WebAudio bus.
The settings control the dry mix and its room send together. A local
synthesizer covers missing or undecoded clips, including at the first
interaction. Music and the continuous Dusk wind use their own generators.

**Loading**. Four workers fetch and decode effects at low priority.
Each family gets a first take before the queue reaches the variations.
A playable take becomes available as soon as it decodes. Swing and cast
sounds fade with distance and the camera controls the stereo pan.
Quiet effects below 0.42 gain skip the extra room send.

**The announcer** (`src/game/announcer.ts`, `public/voice/`): the event
lines (first blood, a tower falling, the Warden waking, victory) are
recorded clips of one voice, rendered from the table in
`src/game/voice_lines.ts`; the browser's speech synthesis reads the same
text while a clip has not decoded. See "The announcer" below.

## Ids

The palette is `src/sim/content/sounds.ts`, data-as-code, listed by group
in the Forge editor. Playtest, 2026-09-02: nine cast sounds were far too
few for a MOBA's worth of spells, so the palette grew to fifty-five
casts in six groups (Elements, Arcane, Light and nature, Shadow, Steel
and body, Tech) and twenty basic attacks in two (Melee, Ranged). Every
pick carries a family, one of the nine school sounds for a cast (`arcane`,
`steel`, `fire`, `life`, `control`, `wind`, `frost`, `shadow`, `thunder`)
and one of the six original attacks for an attack (`swing`, `blade`,
`heavy`, `bow`, `bolt`, `gunshot`): the family is what the synthesis
plays for the pick while the bank has no recording of it.

- Basic attacks are keyed by their id, the `SfxName` the renderer plays.
- Casts are keyed `cast_<id>`; plus `cast`, the shared whoosh of sigils.
- Combat: `hit` (a body thud), `impact` (your damage landing), `towershot`.

A few of the longest palette casts that no roster champion uses hold two
takes instead of three, which keeps the bank inside its size budget.

Repeated strikes alternate takes with a small pitch variation.
Single-take cues and releases timed to a cast animation stay at their
authored pitch. Ascendants use a lower version of their own call.

A cue has a shortest gap between two of its plays. One at least twice as
loud as the last goes through it, so a blow at the edge of hearing never
silences the one beside you.

The followed champion hears a light knock below 4% of maximum health
lost in one update, a body blow from 4% and a heavier chest impact from
12%. Each tier has its own cooldown so chip damage cannot mask a larger
hit. Other visible units use the quieter, spatial `hit` cue.

Vesk's rifle reports on the attack's strike frame. Piercing Round and
Horizon Shot play only the action of the rifle during their windups.
Their separate reports fire with the release animation.

## Building the bank

Run `OPENBLAS_NUM_THREADS=1 python3 scripts/build_game_sfx.py --out public/sfx`
with NumPy and FFmpeg installed. For a small audition, add
`--only warden_rise pyrefang_rise voidmaul_rise` and choose a separate
output directory. The generator reads the take counts from
`src/game/sfx_bank.ts`, the roster recipes in `scripts/build_spell_sfx.py`
and the seeded noise and resonators in `scripts/build_duel_sfx.py`.
The latter alone renders the earlier duel
palette, and `scripts/build_sfx.mjs` contains the historic CC0 recipes.

Each voice has a loudest 60 ms target, short fades and a soft peak limit.
Check the decoded files and audition a crowded fight at normal speed.
`tests/sfx_bank.test.ts` checks the manifest, mono layout, size budget
and ultimate timings. `tests/duel_audio.test.ts` checks loading,
alternation, routing and the priority given to the player's own hits.

## Objective calls

The Warden has a jade chord, Pyrefang a hot breath over crackling coals
and Voidmaul a low growl over breaking rock. The global cue only plays
on a change of state in a team match. The team's acquisition rises in
pitch, an opponent's falls. The existing announcer remains independent.
Local swing warnings use the attack note. The spatial Voidmaul impact
uses the visible slam's contact callback and skips stale snapshots.

## Champion spells

Each of the 52 roster casts has its own sound and at least two takes.
`castSoundOf` uses an explicit `sound` first, then the roster entry in
`src/game/spell_audio.ts`, then the spell school. The Forge keeps its
palette. Sound choices stay outside the replay fingerprint.

The cast starts the charge. The renderer plays `releaseSfx` only when
the windup resolves. Korrath and Torv land on the distance-dependent
beats in the visual catalog. The end of a visible projectile trail
can play even at maximum range. Damage confirmation still comes from
the simulation. Nisk's pod opens audibly when its visible cloud forms.
The selection stage uses the same cast, release and trail sounds on
request, with a quiet wooden contact for the training target.

`tests/sfx_bank.test.ts` checks unique takes, charge lengths, trail
coverage and the bank size. `tests/pick_preview.test.ts` checks interrupted
shots and movement on the isolated stage. Examples of timed effects follow.

| Spell | Cast (palette id) | Hit (bank id) |
|---|---|---|
| Dain, Blazing Jab (Q) | `firefist` airs the fist and a short flare | `firefist_hit` layers two impacts with embers |
| Dain, Cinder Guard (W) | `cinder_guard` curls fire round the leap (0.43 s) | `guard_land` drops him, flings the wall of flame and grinds four slabs up inside 220 ms, then the ground breathes embers every 300 ms (1.25 s). A break plays `cinder_break`: the slabs crack, fly and come down from 400 to 575 ms of the 900 ms throw. Held out, `guard_sink` settles them quietly over 0.42 s |
| Dain, Ember Flurry (E) | `ember_flurry` swings the arms in, meets the knuckles at 83 ms and grinds the cinder shut round both hands by 283 ms (0.70 s) | `flurry_blow` breaks the rock on the struck body, opens the crown of flame, drops the pieces from 470 to 700 ms and breathes embers at 220, 520 and 820 ms (0.95 s) |
| Dain, Emberfall (R) | `emberfall` layers a descending whistle over a growing roar of air for 1.28 s before the 1.30 s detonation | `emberfall_impact` sustains the eruption for 1.95 s |
| Sylra, Overgrowth (R) | `wildroot` gathers over 1.20 s ahead of the 1.25 s detonation | `wildroot_burst` splinters and settles over 2.35 s |
| Ysmer, In My Stead (R) | `exchange` crosses two glides (0.89 s) | `stead_rise` tears a lantern of iron out of the ground and shuts it at 170 ms (0.56 s), once at each end of the trade. `stead_open` throws its glass as it opens, the glass lands from 440 ms and the iron sinks by 760 ms (0.95 s): a friend's at 340 ms, a foe's when it is no longer held. The pair is mastered 2.5 dB under its peers, since two sound at once |
| Ashvyn, Eclipse Rain (R) | `eclipse` releases the string at 320 ms | `eclipse_break` lands at 500 ms, then `moon_rain` follows selected individual arrows |

## Sigils

A sigil plays the shared `cast` whoosh. The Stillward adds two sounds of its
own: `still_raise` draws the air up and shuts it like a lid of glass at
200 ms, as the dome reaches its height, and `still_break` is a shot breaking
on the pane. Both carry the same low note (523 Hz). They are events, not
casts: the whoosh is a cast of the same frame, and one cast silences the
next for 90 ms.

## The announcer

Every line the announcer says is fixed text in `src/game/voice_lines.ts`,
keyed by the event that says it: the voice never names a champion or a
player (playtest round 3: ten invented names read aloud is noise, and the
line runs long enough to still be talking over the next fight), so the
whole set is fifteen sentences, recorded once. `scripts/build_voice.mjs`
renders them with ElevenLabs text-to-speech, voice Lucy, into
`public/voice/<id>.mp3`:

    ELEVENLABS_API_KEY=<key> node scripts/build_voice.mjs [--only id] [--model id]

The key is read from the environment and from nowhere else; `--list`
prints the table without one. The clips are stored with git-lfs (a clone
made without it holds pointer files, which fail to decode and leave the
speech fallback in place; CI checks out with LFS). `tests/voice_bank.test.ts`
keeps the table, the files on disk, the script's view of the table, the
LFS tracking and the size budget in step.

At play time `src/game/voice_bank.ts` decodes the clips in the background
from the moment the audio bus exists, like the bank, and plays them dry
through the sound-effects gain (an announcer in a booth, not in the room).
`src/game/announcer_policy.ts` decides what gets said: the same wording
twice inside four seconds is a stutter and is dropped unless the caller
marks the line repeatable, a priority line (kills, objectives) interrupts
whatever is playing, an ordinary one waits for a breath. The music ducks
for the length of the clip.

## The multikill ladder

`src/ui/multikill.ts` counts every champion's run of kills and decides what
the game says about it. The numbers were measured over 240 bot matches
(15191 champion kills) rather than guessed, and the measurement is what
shaped them. The flat ten second window this replaces called a double kill
7.3 times a match, which is wallpaper and not an event; but no window short
enough to fix that leaves a pentakill reachable, because five enemies do not
die inside six seconds. So the leash widens as the chain climbs, 7 / 10 / 10
/ 30 seconds, which cuts doubles by a fifth while doubling the rate of the
rung nobody had ever heard. It is counted in sim seconds: the wall clock it
replaced miscounted whenever the tab throttled.

The ladder stops at five and restarts, because there is no word above it.
Dying ends your own chain. Double and triple are called to the killer alone
(seven a match shouted at ten people is unbearable); from the quadrakill up
the call reaches every client, which is the whole point of the rarest thing
the game says, and costs no extra recording because the lines never name a
side.

The voice climbs with the rung on both halves. In the recording:
`LINE_SETTINGS` in `scripts/build_voice.mjs` drops stability and raises
style for the two top lines, so they are performed rather than read. At play
time: the clip's gain rises, the pentakill opens the dry booth onto the
shared reverb, the music ducks deeper and longer, and a low impact
(`multikill` in `src/game/sfx.ts`) lands under the first syllable. Louder
alone reads as louder; the reverb and the hole in the music are what read as
bigger. The speech-synthesis fallback climbs too, through rate and pitch,
since synthesis caps volume at one.

Until their own recordings land, the quadrakill and the pentakill speak
through the `rampage` clip: the line table may not carry a line without a
file on disk (`tests/voice_bank.test.ts`), and the files are rendered from
that same table. The screen already says the right word.

## Lines pending their clips

The rings (ADR 0022) added four lines, "The Pyrefang has risen!", "The
Voidmaul has risen!", "Your team has claimed a favor!" and "The enemy has
claimed a favor", and their second round four more, "The Pyrefang
Ascendant has risen!", "The Voidmaul Ascendant has risen!", "Your team
holds the Wrath!" and "The enemy holds the Wrath", written before their
clips: `PENDING_VOICE_LINES` in
`src/game/voice_lines.ts` names them, the speech synthesis reads them at
play time exactly as it reads any line whose clip has not decoded, and
`tests/voice_bank.test.ts` tolerates a missing clip for a pending line
only, while refusing a clip that has landed for a line still listed, so
the list empties as the clips are rendered:

    ELEVENLABS_API_KEY=<key> node scripts/build_voice.mjs --only pyrefang_risen

then the seven others, then the ids come off the list in the same commit.
