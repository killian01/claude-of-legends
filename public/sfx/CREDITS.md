# Recorded sound bank

The weapon swings, damage cues, impacts and the archery and shadow
effects listed in `scripts/build_duel_sfx.py` are original procedural
sounds. Generate these 38 takes with NumPy and FFmpeg by running
`python3 scripts/build_duel_sfx.py --out public/sfx`. They use no samples.

The source bank is rendered by `scripts/build_sfx.mjs` from recordings
published under CC0 (public domain dedication): layered, trimmed,
pitched, filtered and mixed into the game's own sounds. The source
packs, all CC0:

- Kenney (kenney.nl): Impact Sounds, RPG Audio, Sci-Fi Sounds, Digital Audio.
- rubberduck (opengameart.org): 80 CC0 RPG SFX, 100 CC0 SFX #2.
- artisticdude (opengameart.org): Swishes Sound Pack, Freeze Spell, RPG Sound Pack.
- starninjas (opengameart.org): 20 Sword Sound Effects (Attacks and Clashes).
- vehicle (opengameart.org): Fantasy Sound Effects (tinysized SFX).
- someoneman (opengameart.org): Cure Magic.
- jaggedstone (opengameart.org): Magic Spell SFX.
- qubodup (opengameart.org): Energy Drain.
- pyranostudios (opengameart.org): Air whoosh.
- kurt (opengameart.org): Gunshots.
- tabasco (opengameart.org): Gunshot Sounds.
- qubodup (opengameart.org): Earth element magic spell, Sand spell, Ghost breath.
- Almitory (opengameart.org): Fantasy magic spell.
- bart (opengameart.org): Ice spells.
- Ogrebane (opengameart.org): Teleport Spell.
- themightyglider (opengameart.org): Catching fire.
- pauliuw (opengameart.org): Flight or spell sound.
- Spring Spring (opengameart.org): Magic Words + Healing Sound Effect.
- fvcalderan (opengameart.org): Gravity Inverter.
- Sorth (opengameart.org): Ghost Voice Pack.
- Ecrivain (opengameart.org): Random SFX.

Some sounds are built from the bank's own files rather than from a pack
(the recipes that read `bank:` layers): `cast_firefist_*` and
`firefist_hit_*` are layered from the fire, fireball, ember, dash,
punch, crush and explosion sounds above, so they carry the same sources
and the same dedication. `cast_emberfall_*` and `emberfall_impact_*` are
layered the same way, from the ember, explosion, cannon, storm, fire,
crush, rockfall, thunder and earth sounds. `cast_wildroot_*` and
`wildroot_burst_*` are layered from the growth, bloom, earth, gust,
stomp, crush and rockfall sounds.

The `cinder_land`, `cinder_break`, `grove_impact`, `jade_step` and
`shell_chord` variations also use these CC0 layers. Their recipes combine
the bank’s stomp, ember, shatter, explosion, fire, blunt, growth, crush,
chime and blessing recordings.

CC0 asks for no attribution; these credits are kept out of respect for
the recordists. docs/design/sound.md explains how the bank is built and
which game sound each recording feeds.
