// The news (CONTEXT.md: News): what changed on the server, an update, an
// event, a decision, written by hand and committed like content. Nothing
// here is generated from the players: the home's panels already show the
// latest from the Forge and the ladder, and a counter reads small on a
// quiet day where a dated note from three days ago reads alive.
//
// A change the player sees adds an entry in the same change
// (CONTRIBUTING.md). Newest first; the gate in tests/news.test.ts holds
// the dates, the images and the links to what the page can show.

// Where a link may point: a tile or a section of the home, never a URL.
export const NEWS_DESTINATIONS = [
  'play',
  'forge',
  'academy',
  'ladder',
  'gallery',
  'champions',
] as const;
export type NewsDestination = (typeof NEWS_DESTINATIONS)[number];

export interface NewsEntry {
  // Published, UTC.
  day: string;
  title: string;
  // Plain text paragraphs. No markdown: the client has no engine for it.
  body: readonly string[];
  // A file under src/ui/news_art/, 1280 wide (news_images.ts ships it).
  // Every entry from NEWS_PICTURES_FROM on has one.
  image?: string;
  // Short films are served from public/films. The image doubles as a poster.
  video?: string;
  link?: { label: string; to: NewsDestination };
  // An event's time, an ISO instant. While it is ahead, the entry is
  // pinned at the top (src/ui/news.ts).
  at?: string;
}

// The news is read with the eyes first: an entry published from this day
// on carries a picture of what it announces (tests/news.test.ts). The
// entries before it were written when a picture was optional.
export const NEWS_PICTURES_FROM = '2026-12-15';

export const NEWS: readonly NewsEntry[] = [
  {
    day: '2026-12-26',
    title: 'Ysmer walks her rounds with the lantern lit',
    body: [
      'Ysmer walks like someone who has carried a lamp for years. She sets her staff down with ' +
        'every other step and passes it, her free arm swings, and the lantern sways on its chain ' +
        'whatever she does with the staff.',
      'The staff itself is made anew: furrowed old wood, a waxed cord under her fist, black ' +
        'iron, and a flame behind every pane of the lantern that keeps burning in the shade.',
    ],
    image: 'ysmer-lantern-lit.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-25',
    title: 'Stillward, a new sigil: a dome that stops their shots',
    body: [
      'Press it and a dome of green glass snaps up around you for 2 seconds. It walks with you, ' +
        'and every shot an enemy champion or minion sends from outside breaks on it: arrows, ' +
        'bolts, even snowballs. Your friends inside are safe too.',
      'The way past it is to step inside: a shooter under the dome shoots freely. Towers and ' +
        'creatures fire through it, and it does not stop blades, blasts or what falls from above.',
      'Pick it as one of your two sigils in any mode. The house fighters use it too, so watch ' +
        'for a red dome and hold your best shot until it is gone.',
    ],
    image: 'stillward-dome.webp',
    video: 'stillward-dome.mp4',
    link: { label: 'Play now', to: 'play' },
  },
  {
    day: '2026-12-24',
    title: 'Sabran raises the dead to fight for him',
    body: [
      'Sabran, the Graveknock, is our fourteenth champion. This grave keeper strikes the ' +
        'ground, and the drowned dead of his village climb out to do the fighting. Stay behind ' +
        'them, because alone he is frail. Raise more of them where the fight is, point them all ' +
        'at one enemy, or sink into the earth and come up where one of them stands. Our new ' +
        'short film shows him waking his village.',
      'Play him to earn Candlebone, his skin of pale bone and candle light. Kills and assists ' +
        'with him add up: it takes 50 if it is your first earned skin, 200 after that. In ' +
        'Respawn and in Thornfray three count as one, and Practice does not count.',
    ],
    image: 'sabran-drowned-village.webp',
    video: 'sabran-drowned-village.mp4',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-24',
    title: 'A tower takes aim before it fires at you',
    body: [
      'Walk up to an enemy tower in the 5v5 and it no longer shoots at once. For a second and a ' +
        'half its crown gathers, the ground in its reach turns red, a line runs from it to you ' +
        'and three ticks count down. Step out of the red in time and it costs you nothing.',
      'It warns you once: come straight back and it fires at sight. Hit an enemy champion under ' +
        'their tower and it answers at once, as it always has. Towers treat the bots the same.',
    ],
    image: 'tower-aim.webp',
    link: { label: 'Play 5v5', to: 'play' },
  },
  {
    day: '2026-12-23',
    title: 'Play a champion, earn its new look, spells and all',
    body: [
      'Every champion now has a fifth skin that you earn by playing. It changes the body and ' +
        "every spell with it: in Blue Ember, Dain's fists burn blue and so does the fire he " +
        'calls down. Danger rings and team colours stay as they were.',
      'Kills and assists with a champion add up, in 5v5, battle royale and Thornfray, as a ' +
        'Guest too. Your first skin takes 50 of them, each one after it 200. In Respawn and in ' +
        'Thornfray, where everyone comes back within seconds, three count as one. Practice, ' +
        'which runs in your browser alone, does not count.',
    ],
    image: 'dain-blue-ember.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-23',
    title: 'In the Thornfray, every takedown makes you stronger',
    body: [
      'Take a champion down in any of the four games and you are stronger at once. You hit ' +
        'harder, you have more health, you even grow a little, and the blow gives back some of ' +
        'the health you had lost. A hand in a takedown counts for half. Golden thorns rise ' +
        'around your feet, and everyone can read them: the taller the crown, the stronger the ' +
        'champion, up to five steps.',
      'You can lose it. A fall takes half of it back, and whoever brings down someone stronger ' +
        'takes their place, one step above them. So when you see the tallest crown of the ' +
        'fight, that is the one to bring down, however far behind you are.',
      'In The Hunt the giant grows with each champion it catches. The house fighters play by ' +
        'all of it too, and they go for the strongest first.',
    ],
    image: 'thornfray-stronger.webp',
    link: { label: 'Play Thornfray', to: 'play' },
  },
  {
    day: '2026-12-23',
    title: 'The 5v5 gets to its first fight sooner',
    body: [
      'A 5v5 used to open with a long walk. Now, for the first minute, every champion and ' +
        'every lane minion walks 60 percent faster until their first blow, given or taken. ' +
        'The first waves meet about ten seconds sooner in mid, and about fifteen seconds ' +
        'sooner in the top and bot lanes.',
      'It is the same for both teams, bots included. Your first blow puts you back on your ' +
        'own pace, so nobody runs from a fight with it. The lane card at the top of the ' +
        'screen says so at the start: click it to set off.',
    ],
    image: 'opening-march.webp',
    link: { label: 'Play 5v5', to: 'play' },
  },
  {
    day: '2026-12-23',
    title: 'Dain knocks his fists together, and they catch fire',
    body: [
      'Ember Flurry has a look of its own. Dain slams his knuckles together, sparks fly, and ' +
        'molten rock closes over both his hands. They burn for 3 seconds, or until his next ' +
        'attack lands.',
      'That attack breaks the rock on whoever he hits: the pieces fly, and a crown of fire ' +
        'burns everyone within 2 m of them. If you see his fists burning, step away from your ' +
        'friends, or keep out of his reach until they go out.',
    ],
    image: 'dain-ember-fists.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-23',
    title: 'It snows on the Star Orchard, and you can throw it',
    body: [
      'Until January 6 the Star Orchard is white, and drifts of snow lie along its three lanes. ' +
        'Walk over a full one to pick up a snowball, then attack an enemy champion: you throw ' +
        'it by yourself from up to 9 m, it hurts a little and it slows them for a moment.',
      'A drift fills again after 35 seconds, and a ball melts in your hand after 45. Watch who ' +
        'has one circling them: their next attack starts with it. The house fighters throw ' +
        'snow too.',
      'It snows in every 5v5 and in practice.',
    ],
    image: 'snow-orchard.webp',
    link: { label: 'Play 5v5', to: 'play' },
  },
  {
    day: '2026-12-23',
    title: 'Throngbreaker, a legendary for the thick of the fight',
    body: [
      'A new legendary joins the 5v5 shop. Throngbreaker grows from a Stone Bulwark and an ' +
        'Iron Blade, and its passive, Fray, gives 8 armor and 8 magic resist for each enemy ' +
        'champion within 7 m, up to three. Wade into the middle of them and you are at your ' +
        'toughest; get caught alone and you are not.',
      'Your bag tells you as it happens: the item glows and counts the foes around you. The ' +
        'house fighters build it too, so when one wades in, spread out.',
      'The shop now also writes every legendary passive on its page, on a phone as on a ' +
        'desktop, and the penetration that Sunder Axe, Void Crystal, Rendfang and Null ' +
        'Engine give.',
    ],
    image: 'throngbreaker.webp',
    link: { label: 'Play 5v5', to: 'play' },
  },
  {
    day: '2026-12-22',
    title: 'Thornfray: four short games, pick yours',
    body: [
      'Eight champions, about five minutes, one rule. Team Takedowns: first team to 30. Hold the ' +
        'Points: every point you hold scores. The Hunt: one giant, bring it down, then be it. ' +
        'Last One Standing: one life, outlive everyone.',
      'Find them under the two maps in Game modes. Nothing to buy and nothing to collect: you land, ' +
        'you fight, and you are back five seconds after a fall.',
    ],
    image: 'hold-the-points.webp',
    link: { label: 'Pick a game', to: 'play' },
  },
  {
    day: '2026-12-20',
    title: 'On a phone, the 5v5 opens on the map',
    body: [
      'A 5v5 on a phone used to open with the shop over the whole screen, so the first thing ' +
        'you saw of the match was a list of items. Now it opens on the map, your champion and ' +
        'your base in view.',
      'The Shop button at the edge glows until you tap it, and a line says so. Tap it, buy ' +
        'the glowing item, and the shop steps aside by itself. On a desktop the opening shop ' +
        'is as before.',
    ],
    image: 'phone-shop-glow.webp',
    link: { label: 'Play 5v5', to: 'play' },
  },
  {
    day: '2026-12-20',
    title: 'The Fevertide: spells come back twice as fast',
    body: [
      'Once every Respawn match, the sap of the Wanderseed runs hot. From 2:30 to 3:00 after ' +
        'the landing, every spell you cast comes back in half its time and gives you half its ' +
        'mana back.',
      'It is called twenty seconds ahead, so pick your fight before it starts. While it runs, ' +
        'the edge of your screen burns amber and a timer counts it down beside your rank. ' +
        'The house champions hear the call too, and come looking for a fight.',
    ],
    image: 'fevertide.webp',
    link: { label: 'Play Respawn', to: 'play' },
  },
  {
    day: '2026-12-19',
    title: 'Watch Ashvyn under the eclipse',
    body: [
      'Two bolts cut through the trees. By the time they reach Ashvyn, only his shadow is left. ' +
        'Watch him return fire with Twinshot in our new short film.',
      'Look closely at his bow hand as he draws, then follow the last arrow up through the ' +
        'branches. What comes down is Eclipse Rain.',
      'Take the new Ashvyn into a match. Watch the string snap forward on Shadow Volley ' +
        'and see him drop low to fire Eclipse Rain into the sky.',
    ],
    image: 'ashvyn-eclipse.webp',
    video: 'ashvyn-eclipse.mp4',
    link: { label: 'Meet the champions', to: 'champions' },
  },
  {
    day: '2026-12-19',
    title: 'Hear Emberfall coming',
    body: [
      "Listen for the rush of Dain's meteor just before it hits. Vesk's rifle clicks as he lines up Horizon Shot, then cracks when the bullet leaves the barrel. All 52 champion spells have their own sounds, and you can hear them in champion select.",
      'A glancing hit sounds different from a heavy blow. When the Warden, Pyrefang or Voidmaul falls, a rising note means your team took the objective. A falling note means the other team got it.',
      'In a crowded fight, nearby impacts now share a flash and throw fewer sparks. Health bars stay above the flashes, and the edges of ordinary spell circles hold still while the ground inside pulses.',
    ],
    image: 'dain-emberfall.webp',
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-12-19',
    title: 'Dain keeps his guard up',
    body: [
      "Dain no longer stands about with his hands hanging open. He waits in a brawler's " +
        'guard: his burning right fist forward at the chest, the left up by his chin, ' +
        'his chin tucked, still breathing and looking about between fights.',
      'His fingers now curl into his palms instead of standing open, in the guard, in ' +
        'his jabs and crosses, and when he throws his fists to the sky for Emberfall. He ' +
        'walks with his arms held close to the guard, and his feet still plant at his speed.',
    ],
    image: 'dain-guard.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-19',
    title: 'Sapstride, and every Heartwood painted',
    body: [
      'A new Heartwood grows in the battle royale. Sapstride turns every spell you cast ' +
        'into a burst of speed: thirty percent faster for two seconds, and the next spell ' +
        'starts the two seconds over. Cast, step, cast again, and nobody keeps up.',
      'Champions who carry it wear a pale sky blue aura, so you can tell who will slip ' +
        'away from you after their next spell.',
      'Chainsap, Overgrowth, Rootbound, Thornburst and Sapstride now have paintings of ' +
        'their own on the Graft cards, like the Boughs before them. Every Heartwood you ' +
        'are offered now shows you what it is at a glance.',
    ],
    image: 'sapstride-heartwoods.webp',
    link: { label: 'Play Respawn', to: 'play' },
  },
  {
    day: '2026-12-19',
    title: 'The 5v5 starts at your first key and your first click',
    body: [
      'A Classic 5v5 opens at level 1 with one skill point and no spell learned. Pressing ' +
        'Q, W or E now learns that spell on the spot, and the next press casts it. The + over ' +
        'each spell still works as before.',
      'Spells you have not learned yet now stand grey on the bar, so the one you just ' +
        'learned lights up and you can see at a glance which keys are ready.',
      'The shop that opens by itself at the start also steps aside the moment you click the ' +
        'map beside it, and your champion walks there. P opens it again whenever you like.',
    ],
    image: 'first-spell-key.webp',
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-12-18',
    title: 'The Star Orchard, rebuilt from base to base',
    body: [
      'We rebuilt the 5v5 map from one fountain to the other. The three lanes now connect ' +
        'two walled citadels across stone bridges, wooded cliffs and a central plaza.',
      'Look down as you leave your Sanctum. The stone underfoot bears a crescent and star ' +
        'on the blue side and an eight-pointed sun on the red. Both bases have roomier ' +
        'courtyards, gardens and a fountain between two flights of stairs.',
      'Take a shortcut through the cedars and look for the bronze signs in all six jungle ' +
        'camps. Claw marks, a fern and a pair of tusks tell you who lives there even after ' +
        'the camp is cleared. Branches and walls fade where they would hide your champion.',
      'On the way back to lane, count the ruins. Spires, astrolabes and the twin guardians ' +
        'of each Sanctum now break apart when they fall. Their shattered bases stay on the ' +
        'map for the rest of the match.',
      'If you chase a kill up the enemy stairs, watch for the line across the paving. ' +
        'The golden crescent above the fountain fires at every enemy in range, ' +
        'even if your minions get there first.',
    ],
    image: 'star-orchard-rebuilt.webp',
    link: { label: 'Play a 5v5', to: 'play' },
  },
  {
    day: '2026-12-18',
    title: 'The last second on your cooldown dial',
    body: [
      'Every ability and sigil now has a dial that sweeps around the button as it recharges. ' +
        'The last second ticks down in tenths, on a keyboard or a touch screen.',
      'When Fenn cuts through a fight with Shadow Flurry, a mark shows you where he started. ' +
        'Watch the four seconds count down on R and press it again to return to the mark.',
      'Select a tower to see its crest and remaining health above the fight. Listen for the ' +
        'swish of a blade followed by a separate sound when the blow connects.',
    ],
    image: 'tower-cooldowns.webp',
    link: { label: 'Meet Fenn', to: 'champions' },
  },
  {
    day: '2026-12-17',
    title: 'New landmarks on the Wanderseed',
    body: [
      'Look for the tall spire of slate and brass as you drop onto the Wanderseed. It marks ' +
        'the Sanctuary, where a compass rose now fills the courtyard beneath your feet.',
      'Down in the Lakes, two arched bridges lead to the island. From the railings you can ' +
        'see lilies among the reeds and sand through the shallows. At each of the eight ' +
        'crossroads, a turquoise crystal lights the way between three regions.',
    ],
    image: 'wanderseed-spire.webp',
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-17',
    title: 'More room around each Sanctum',
    body: [
      'Both starting platforms on the Star Orchard are wider. The two towers guarding each ' +
        'Sanctum now stand farther out, leaving your team more room to spread out on the ' +
        'way to the three lanes.',
      'Your first steps from the fountain are the same. Beyond the stairs, gold lines follow ' +
        'the paving across the bridges and the new cedars cast long shadows over the stone.',
    ],
    image: 'orchard-sanctum.webp',
    link: { label: 'Play a 5v5', to: 'play' },
  },
  {
    day: '2026-12-17',
    title: 'Health bars show how hard a hit landed',
    body: [
      "See the flash of orange on Dain's red bar? It shows how much health he just lost, " +
        "then fades. The white strip on Sylra's green bar shows how much damage her shield " +
        'can still take.',
      'On both maps, your bar stays above your champion while nearby bars move up to make ' +
        'room. Allies have blue bars and enemies have red ones. Shots now leave short trails ' +
        'of light so you can see which way they came from.',
    ],
    image: 'champion-health-bars.webp',
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-12-17',
    title: 'A dash shows a blocked path before you let go',
    body: [
      "A dash that flies in a straight line, like Fenn's Lunge or Dain's Blazing Jab, " +
        'cannot cross a ledge or a wall, and a press aimed that way does nothing. Now its aim ' +
        'turns red while you hold the key over a blocked path, and goes back to blue the ' +
        'moment you turn it toward open ground.',
      'On a phone, the line that says why a press did nothing now shows at the top of the ' +
        'screen instead of across your champion.',
    ],
    image: 'blocked-dash-aim.webp',
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-12-17',
    title: 'Sapchase, a new Thornfray bout',
    body: [
      'An eighth kind of bout joins the Thornfray. In Sapchase a Sapwell, a ring of bright ' +
        'sap under a tall column of light, wells up somewhere in the Thornyard. Stand in it ' +
        'alone for a second and a half and you drink it.',
      'A drunk well runs dry at once and the next one wells up sixteen to thirty meters ' +
        'away, so every drink starts a race to the next. A second champion in the well stops ' +
        'the drink and it starts over: knock them out of it or hold your ground. The most ' +
        'Sapwells drunk when the clock runs out at 1:40 wins the bout.',
      'An arrow at the edge of the screen always points to the well, and the house bots ' +
        'chase it like everyone else.',
    ],
    image: 'sapchase.webp',
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-12-15',
    title: 'Ysmer stands with her lamplighter staff',
    body: [
      'Ysmer no longer holds her arms out from her coat. She stands at ease, her free hand ' +
        'at her side and her right fist closed on a tall staff planted by her boot, and she ' +
        'carries it upright when she walks.',
      'The staff is new as well: knotted dark wood shod in an iron spike, a corded grip, ' +
        'and a curled iron crook over her hood with a caged lantern hung from a chain, its ' +
        'flame lit amber. Only how she looks has changed.',
    ],
    image: 'ysmer-staff.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-14',
    title: "Dain's Blazing Jab is thrown in a fist of fire",
    body: [
      'Dain now cocks his right fist by his head and throws it straight out as he goes, ' +
        'and the fist is wrapped in white-hot fire that streams back over his arm for the ' +
        'whole dash.',
      'Where he stops, a bell of flame bursts on along his line with a ring of heat at ' +
        'its mouth, and the ground he crossed is left torn by a glowing crack that cools ' +
        'over a couple of seconds. Blazing Jab hits exactly as before: only how it looks ' +
        'has changed.',
    ],
    image: 'dain-blazing-jab.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-14',
    title: 'Your first foe on the Wanderseed is marked',
    body: [
      'On the Wanderseed you come down a few steps from an enemy champion, but in the ' +
        'trees and bushes it was easy to miss who that was. Until your first fight of the ' +
        'match, the nearest enemy champion in sight now wears a red tag at its feet.',
      'Click the tag, or tap it on a phone, and your champion goes for it. If that ' +
        'champion is in sight but off the screen, a red arrow at the edge points the way, ' +
        'and it attacks too. Both go as soon as you cast a spell or take part in a takedown.',
    ],
  },
  {
    day: '2026-12-14',
    title: 'Emberfall comes down as a burning comet',
    body: [
      'Dain now calls his ultimate with both fists thrown to the sky, and drives one down ' +
        'as it lands. Over the fuse a boulder split by molten seams falls in a tail of fire.',
      'Where it strikes, the ground tears open: a crater at the heart, two crowns of rock ' +
        'spikes out to the edge of the blast, a column of fire and burning stones thrown ' +
        'wide. The spikes sink back within two seconds, so the fight is clear again. ' +
        'Emberfall hits exactly as before: only how it looks has changed.',
    ],
    image: 'dain-emberfall.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-13',
    title: 'The match keeps up on a computer that draws it slowly',
    body: [
      'On a computer or phone that draws the match only a few frames a second, the ' +
        'world on screen could fall many seconds behind the match itself: enemies stood ' +
        'where they had been long ago, and your hits landed on what was already gone.',
      'Such a page now leaves out a frame now and then while the match is ahead of what ' +
        'it shows, and uses that moment to catch up. It still draws at least once a ' +
        'second, and what it draws is where things are now. On a page that draws ' +
        'smoothly nothing changes.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-12-13',
    title: 'The Graft cards wait in the corner on a short window',
    body: [
      'On the Wanderseed, in a desktop browser window under about 680 pixels tall, the ' +
        'three Graft cards no longer open by themselves across the top of the screen. ' +
        'There the row and its Later button came down over your champion and hid it.',
      'They now wait in the Choose a Graft button in the top left corner, the way they do ' +
        'on a phone. Click it to open them, then take one with a click or the 1, 2 or 3 ' +
        'key.',
      'On every desktop window, the Later button that folds the cards now stands at the ' +
        'right end of their title line instead of under them, so the open cards end above ' +
        'your champion and its name.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-13',
    title: 'Dain has a body of his own',
    body: [
      'Dain, Emberfist, trades the shared barbarian for a body made for him: bald and ' +
        'bare-chested, a long braided beard, ember cracks running through the skin of his ' +
        'chest and arms, wrapped forearms and burning fists, plated boots under a worked ' +
        'belt. He stands at the scale of Sylra and Elowen, and broader than both.',
      'He jabs and crosses from his guard, drives both fists forward to cast, and when he ' +
        'falls his knees go first. He walks with a heavy stride whose feet stay planted ' +
        'at his speed, and Ysmer now walks the same way instead of sprinting on the spot.',
      'Nothing in the numbers moved. Seven champions still wear the shared bodies; they ' +
        'will get theirs one at a time.',
    ],
    image: 'dain-body.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-12',
    title: 'Your champion stays in view on a very short window',
    body: [
      'In a browser window only a few hundred pixels tall, the bar at the bottom of the ' +
        'screen (the timers, health and mana, your spells and your items) is now drawn ' +
        'smaller, just enough that it ends under the feet of your champion.',
      'Before, it rose past the middle of the screen and your champion walked and fought ' +
        'underneath it. Taller windows and phones keep the bar exactly as it was.',
    ],
    link: { label: 'Play a 5v5', to: 'play' },
  },
  {
    day: '2026-12-12',
    title: 'Ysmer has a body of her own',
    body: [
      'Ysmer, the Turnlamp, steps out of her borrowed robe. She is now a hooded lamplighter ' +
        'in a long tattered violet coat, belts and a satchel across it, her lamp pole in ' +
        'hand, drawn at the scale of Sylra and Elowen.',
      'She brings the lantern down overhead on whatever she strikes, thrusts out her free ' +
        'hand to cast, runs with her coat flying, and when she falls she topples back and ' +
        'lies still.',
      'Nothing in the numbers moved: her ranges, damage and durations are the ones you ' +
        'played last week. Eight champions still wear the shared bodies; they will get ' +
        'theirs one at a time.',
      'Five more Graft cards show their paintings from today: Second Breath, Stoneblood, ' +
        "Hunter's Eye, Last Rush and Reaping Graft.",
    ],
    image: 'ysmer-body.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-12-11',
    title: 'Wreathfall, a new Thornfray bout',
    body: [
      'A seventh kind of bout joins the Thornfray. In Wreathfall only the fights count: the ' +
        'most takedowns when the clock runs out wins.',
      'The champion in the lead wears the Gildwreath, and everyone can see who it is: when ' +
        'the wearer is off your screen, a gold arrow at its edge points to them. Take the wearer down and it counts ' +
        'three takedowns, not one, so the leader is always hunted and one good fight can turn ' +
        "the bout. The Gildwreath floats over its wearer's head, a ring of gilded fronds and " +
        'light you can spot across the Thornyard. The light closes twice, drawing everyone ' +
        'closer as the clock runs.',
      'The Graft cards are getting their paintings too: Quakestep, Dusksap, Giantfell, ' +
        'Thornhide and Bloodsap show theirs from today.',
    ],
    link: { label: 'Play the Thornfray', to: 'play' },
  },
  {
    day: '2026-12-11',
    title: 'The first steps fit a small window',
    body: [
      'In a 5v5 in a small or half-screen browser window, the first steps card now stands ' +
        'at the top, under the kills, with the lane card just under it, the way they sit on ' +
        "a phone. Announcements take the card's place for a moment and hand it back.",
      'Before, the two cards stacked across the middle of a short window: over your ' +
        'champion, and on the shortest windows over the very spell buttons the first step ' +
        'asks you to press.',
    ],
    link: { label: 'Play a 5v5', to: 'play' },
  },
  {
    day: '2026-12-10',
    title: 'The first steps stay off your champion on a phone',
    body: [
      'In a 5v5 on a phone, the first steps card now stands at the top of the screen, under ' +
        'the kills, as it already does in the battle royale. The lane card that shows you ' +
        'where to go sits just under it.',
      'Before, while the lane card was up at the start of a match, the first steps card ' +
        'stacked below it, right over your champion and its health bar.',
    ],
    link: { label: 'Play a 5v5', to: 'play' },
  },
  {
    day: '2026-12-10',
    title: 'The house champions play their Boughs',
    body: [
      'The house champions on the Wanderseed now play to the planet Boughs they pick. One ' +
        'holding Quakestep rides a launch pad that lands on a fight: a Seedfall, a rising ' +
        'creature, the champion it hunts, or an enemy it sees across the pad. Watch for the ' +
        'amber shockwave.',
      'One holding Dusksap no longer lets you go at the edge of the light: it follows a few ' +
        'steps into the Dusk, where its burn is halved. Giantfell holders already ran from ' +
        'farther for the big creatures.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-09',
    title: 'The cache arrow takes you there',
    body: [
      'In the battle royale, the blue arrow that points toward your first cache is now a ' +
        'button. Tap it on a phone, or click it, and your champion walks straight into the ' +
        'cache, where standing still opens it.',
      'On a phone the arrows at the screen now keep clear of your spell, sigil and attack ' +
        'buttons, instead of sitting on top of one.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-08',
    title: 'Clear words at the top of a phone',
    body: [
      'On a phone, news from the Wanderseed such as "Two Seedfalls have landed" or "The Dusk ' +
        'closes" used to be written straight across the guide card under the top line, and ' +
        'neither could be read.',
      'Now the guide card steps aside while the news shows and comes back as soon as it ' +
        'fades, so you read one, then the other. The big multikill call in a 5v5 match now ' +
        'does the same, on a phone and on a computer.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-07',
    title: 'A match travels light',
    body: [
      'The server now sends the match to your browser compressed. Each moment of a fight ' +
        'repeats most of the one before it, so the stream shrinks to about a tenth of its ' +
        'old size.',
      'On a slow or far connection, the world you see stays closer to now, and your orders ' +
        'are answered sooner. Nothing to install or switch on: every modern browser does it ' +
        'by itself.',
    ],
    link: { label: 'Play now', to: 'play' },
  },
  {
    day: '2026-12-07',
    title: 'Graft cards wait for your tap on a phone',
    body: [
      'On a phone, the three Graft cards used to open across the top of the Wanderseed by ' +
        'themselves after landing and after every fight, right over your champion, its name ' +
        'and its health bar.',
      'Now they wait in the glowing Choose a Graft button in the top left corner until you ' +
        'tap it. They still open over the globe while you drop, and your pick waits as long ' +
        'as you like.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-06',
    title: 'Three new Boughs bend the Wanderseed',
    body: [
      'Three new Bough Grafts join the cards you pick during the drop and later on, and each one turns a ' +
        'piece of the planet into your plan.',
      'Quakestep: land from a launch pad and every enemy champion close by is struck and ' +
        'thrown up for a moment, under an amber shockwave. Ride a pad straight into a fight.',
      'Dusksap: the Dusk burns you at half strength, so the edge of the light is yours to ' +
        'fight on. Giantfell: deal a quarter more damage to the Pyrefang, the Voidmaul and ' +
        'the Warden, and take the last hit from whoever started them.',
      'The house bots draw and pick them by the same rules as everyone else.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-06',
    title: 'First steps stay off your champion on a phone',
    body: [
      'On a phone, the first steps card on the Wanderseed used to stand right over your ' +
        'champion, on its name and health bar, just where your first fight happens.',
      'It now sits higher, under the line at the top, between the Menu button and the map, ' +
        'in one or two short lines, so the fight below it stays in view.',
    ],
    link: { label: 'Play on the Wanderseed', to: 'play' },
  },
  {
    day: '2026-12-05',
    title: 'Stop beside a cache and it opens',
    body: [
      'On the Wanderseed and in Thornfray, pressing the stop key a step or two from a cache ' +
        'now takes your champion the last step into its reach, where standing opens it. ' +
        'Before, the champion stopped just outside and nothing happened. An attack-move ' +
        'ordered beside a cache ends at it too, like a walk, a resting stick or arrow keys ' +
        'let go already did.',
    ],
  },
  {
    day: '2026-12-05',
    title: 'Cairnhold, a new Thornfray bout',
    body: [
      'A sixth kind of bout joins the Thornfray. In Cairnhold three cairns, stacks of rough ' +
        'stone crowned with light, stand around the ' +
        'heart of the Thornyard. Stand alone in one for two seconds and it is yours, and it ' +
        'stays yours until someone else does the same, even while you are away or down.',
      'Every cairn you hold counts its seconds for you, so two cairns count twice as fast. ' +
        'Guard what you have or go take another: you cannot stand on all three. A second ' +
        'champion in a cairn stops a claim, so the way to defend one is to stand on it. The ' +
        'most seconds held when the clock runs out at 1:40 wins the bout.',
      "A cairn is gold while it is yours and red while it is someone else's, and an arrow at " +
        "the edge of the screen points to the nearest one you do not hold. Emberstray's Glow " +
        'now gets the same arrow. The house bots claim the cairns like everyone else.',
    ],
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-12-04',
    title: 'The great creatures stand whole in the fog',
    body: [
      'On the Star Orchard, the Pyrefang, the Voidmaul and the Warden are always shown, even ' +
        'in the fog of war. Their legs sat under the fog and darkened with the ground, while ' +
        'everything above stood fully lit, so a creature in the fog looked cut in two.',
      'Now the whole body darkens with the fog around it, like the towers and the trees. ' +
        'Their beacons and flames still glow, so you can always tell where they stand.',
    ],
  },
  {
    day: '2026-12-04',
    title: 'The Sunpith takes shape',
    body: [
      'In a Seedwrest bout the Sunpith is no longer a column of light: it is a pith of its ' +
        'own, a sun-gold core held in curled husk fronds, lying at the heart of the Thornyard ' +
        "and floating over its carrier's head once someone takes it up.",
      'When it is off your screen, a gold arrow at the edge points the way to it, with how ' +
        'far it is, whether it lies loose or another champion carries it.',
    ],
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-12-03',
    title: 'The Star Orchard opens sooner on a slow connection',
    body: [
      'On a slow connection, a 5v5 could sit on its loading card for minutes. The map and ' +
        'every champion model downloaded at the same time, so the map came in last, and the ' +
        'match then waited for the very last model.',
      'The map now comes first, and the champions start once it is in. The match waits for ' +
        'them a few seconds at most: a champion whose model is still coming shows as a simple ' +
        'figure and takes its model the moment it lands.',
    ],
  },
  {
    day: '2026-12-03',
    title: 'Towers and trees stand in the fog of war',
    body: [
      'On the Star Orchard, the fog of war darkened the ground, but the tops of tall things ' +
        'rose out of it: an enemy tower, the crowns of the forest and the spires stood fully ' +
        'lit in the dark, as if someone could see them.',
      'The fog now reaches all the way up. What your team cannot see is dark from its foot ' +
        'to its top, so the edge of your sight reads the same on the ground and on everything ' +
        'standing on it.',
    ],
  },
  {
    day: '2026-12-03',
    title: 'Seedwrest, a new Thornfray bout',
    body: [
      'A fifth kind of bout joins the Thornfray. In Seedwrest there is one thing to hold: the ' +
        'Sunpith, a glowing pith lying at the heart of the Thornyard. Walk over it to take it ' +
        'up. Every second you carry it counts, and the most seconds carried when the clock ' +
        'runs out at 1:40 wins the bout.',
      'Everyone can see who has it. When its carrier falls, the Sunpith drops right there for ' +
        'anyone to grab, and the champion who took the carrier down counts five seconds on ' +
        'the spot. Left alone for ten seconds, it goes back to the heart. A fall keeps you ' +
        'out five seconds, then the walk back.',
      'The house bots go after it too, and after whoever carries it.',
    ],
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-12-02',
    title: 'Smooth movement on a slow connection',
    body: [
      'When your connection cannot keep up, the server sends your match a little less often ' +
        'so what you see stays close to now. Champions and minions used to dart across each ' +
        'gap and then stand still until the next update. They now walk the whole way between ' +
        'updates at their real pace, and their stride matches it.',
      'A far connection that has caught up also gets the full stream back sooner.',
    ],
  },
  {
    day: '2026-12-02',
    title: 'The fog of war clears where you stand',
    body: [
      'On the Star Orchard, the clear circle in the fog of war used to sit a few steps up the ' +
        'screen from your champion, so an enemy close by on the near side could stand in the ' +
        'dark while open ground showed at the far side.',
      'The fog now lies where the camera sees the ground, so every clear circle is centered ' +
        'on the champion, minion or tower whose sight it is, and an enemy you can see stands ' +
        'in the light.',
    ],
  },
  {
    day: '2026-12-01',
    title: 'Five champions take up new weapons',
    body: [
      'Ysmer, Ostrand, Fenn, Ashvyn and Nisk have put down the plain shapes they used to carry. ' +
        "Ysmer's pole now ends in an iron crook with a caged lantern hung from a chain, its " +
        'panes lit amber. Ostrand holds a broad longsword with a swept guard, Fenn a pair of ' +
        'daggers, Ashvyn a strung recurve bow, and Nisk a jointed reed blowgun with a ' +
        'dart tucked in its binding.',
      "Every skin still colors its champion's weapon: the fuller of the sword, the bow's limbs, " +
        "the dagger guards and the lantern's cap all take the skin's own color.",
    ],
    image: 'armory.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-11-28',
    title: 'The opening shop steps aside after your first item',
    body: [
      'A 5v5 match opens with the shop over your base, so the first item is never ' +
        'forgotten. It used to stay there until you found its Close button. Now, once you ' +
        'buy an item and the gold left buys nothing but a drink, the shop closes by itself ' +
        'and the match is in front of you. Press P, or tap Shop on a phone, to open it again.',
    ],
    link: { label: 'Play the classic 5v5', to: 'play' },
  },
  {
    day: '2026-11-28',
    title: 'Mauldrum, a new Thornfray bout',
    body: [
      'A fourth kind of bout joins the Thornfray. Mauldrum is fought in the Cliffs, where the ' +
        'Voidmaul rises twelve seconds after the landing, and the bout is a race on it: every ' +
        'blow you land on the Voidmaul counts its damage, and the blow that fells it counts ' +
        '400 more.',
      "Everyone else is racing you to it. A takedown takes a fifth of the fallen champion's " +
        'count, and a fall costs five seconds and the walk back, so the fight around the ' +
        'creature matters as much as the blows on it. Watch its slam. The most struck when ' +
        'the clock runs out at 1:40 wins the bout.',
      'The house bots come for the Voidmaul like everyone else.',
    ],
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-11-27',
    title: 'The classic 5v5 starts by itself',
    body: [
      'Pressing Classic 5v5 used to leave you on a queue card that read 1 / 10, waiting ' +
        'until you found Start now with bots. Now the queue starts on its own eight seconds ' +
        'after you join it, filled with bots, and the card counts the seconds down. Anyone ' +
        'who queues in those seconds plays in the same match, and Start still skips the wait.',
    ],
    link: { label: 'Play the classic 5v5', to: 'play' },
  },
  {
    day: '2026-11-27',
    title: 'Ysmer, the Turnlamp',
    body: [
      'A thirteenth champion takes the field: Ysmer, the Turnlamp, a hooded lamplighter ' +
        'whose lantern trades places. She and another champion stand, in one beat, each ' +
        'where the other stood, with a thread of amber light between the two spots.',
      'Wick Shot is a bolt of lamplight that slows. Hung Lantern hangs a lantern just ahead ' +
        'of her that mends allies and shows enemies under it; press it again and she is back ' +
        'where she stood when she hung it. Changeling Spark trades her with the first enemy champion it ' +
        'strikes, so their marksman suddenly stands among her team. And In My Stead reaches ' +
        'the champion nearest her aim, friend or foe: an ally in trouble is taken out under ' +
        'a shield while she takes their place, an enemy is pulled in and held. Allies near ' +
        'her move faster while badly hurt.',
      'She plays bot lane as a Support, in 5v5 and on the Wanderseed alike, and the house ' +
        'bots play her too. She costs 500 laurels and comes with four looks: Default, ' +
        'Ashlantern, Mirelamp and Gloamglass.',
    ],
    image: 'ysmer.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-11-26',
    title: 'Smoother battle royales and Thornfrays online',
    body: [
      'The 5v5 has played its updates out at the pace the match runs for a few days. The ' +
        'battle royale, the Thornfray and watching a live match now do the same: over a long ' +
        'connection, champions, bots and spells on the planet move smoothly instead of ' +
        'jumping and pausing.',
      'Your own champion still answers your click at once.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-26',
    title: 'The way back to your lane',
    body: [
      'In a 5v5, a champion who falls comes back at the fountain, far from where the fight was. ' +
        'The lane card now comes back with it: one click, or one tap on a phone, walks you back ' +
        'to your lane, or to your camps in the forest, and the gold arrow beside your champion ' +
        'and the lane on the minimap point the way until you are there.',
      'It waits until you close the shop, and if you close the card with its button it stays ' +
        'away for the rest of the match.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-25',
    title: 'Smooth from the first seconds on a slower machine',
    body: [
      'On a computer or phone that draws a match only a few frames a second, the game used to ' +
        'wait twenty seconds or more, the drop over the planet included, before drawing more ' +
        'lightly.',
      'It now sees that within the first few seconds, even while the planet turns under the ' +
        'drop, and draws lighter at once, so the landing and the first fight are smooth. A ' +
        'machine that only stalled while the match loaded gets its full picture back as soon as ' +
        'it shows it can.',
      'And it remembers: after two such matches, even short ones, the next starts lighter from ' +
        'its very first frame.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-23',
    title: 'Smoother 5v5 matches online',
    body: [
      'Over a long connection the updates of a 5v5 match can arrive unevenly, two at once and ' +
        'then none for a moment, and everything on screen jumped and paused with them.',
      'The game now plays them out at the pace the match runs, holding one back a few ' +
        'hundredths of a second when it must, so champions, minions and spells move smoothly. ' +
        'Your own champion still answers your click at once.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-23',
    title: 'Shop while you wait',
    body: [
      'A fall in a 5v5 is shopping time: a fallen champion buys from anywhere on the map. ' +
        'When your gold reaches the item the shop suggests, the screen over your fall now says ' +
        'so, with the key or the button that opens the shop.',
      'It also says when you stand at your fountain again, and the pause menu opened over a ' +
        'fall counts the same seconds.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-23',
    title: 'Emberstray, a new Thornfray bout',
    body: [
      'A third kind of bout joins the Thornfray. In Emberstray a ring of light, the Glow, ' +
        'stands at the heart of the Thornyard. It rests for twelve seconds, then drifts at a ' +
        'walk to its next stop, rests, and drifts again.',
      'Every second you stand inside it counts. Anyone inside counts too, so the way to count ' +
        'alone is to clear it, and to keep it while it moves. A fall costs five seconds and the ' +
        'walk back: pick the side it is drifting to. The most seconds held when the clock runs ' +
        'out at 1:40 wins the bout.',
      'The ring is gold while you are the one nearest its heart, red while someone else is, ' +
        'and the house bots come for it like everyone else.',
    ],
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-11-22',
    title: 'Tempest Core opens the fight: Firstbolt',
    body: [
      "The mages' finished item now has a signature of its own. Firstbolt: your abilities deal 12% more damage to a target above 70% of its health. Deathmark finishes a fight; Firstbolt starts one, so the spell you open with hits hardest.",
      'Tempest Core gives 160 ability power instead of 175 to make room for it. The house bots that build it get Firstbolt too, in the lanes and on the Wanderseed.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-19',
    title: 'Back from a fall, beside a cache',
    body: [
      'In Respawn, a champion who falls and picks no point on the globe now comes back a step from a cache, at least ten meters from every enemy, instead of at the edge of the light. Stand still for a second and a half and your next piece is on its way while you get your bearings.',
      'The house bots come back the same way. Tap the globe during the wait and you return exactly where you chose, as before; with no cache standing in the light, you return at its edge.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-17',
    title: 'No landing point? You come down beside a cache',
    body: [
      'On the Wanderseed, a champion who picks no landing point during the drop now comes down a step from a cache instead of in an empty field. Take one step, stand still for a second and a half, and the first piece of your build is yours.',
      'Your company lands close by as always, so you may have to win that cache first. Pick a point on the globe and you land exactly where you chose, as before.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-15',
    title: 'Play with friends, no account needed',
    body: [
      'A private lobby no longer needs an account. Press Play with friends on the front page, or the Private lobby tile on your home, and share the invite link or its six-letter code.',
      'A friend who opens the link sees whose lobby it is and how many are already in. They pick the name they will play under, which is also their name on the ladder, and press Join the lobby. If they would rather sign in or make an account first, the invitation waits for them. A code typed under the ways to play on the front page works too.',
      'The lobby also stays open after its match. On the end screen, Back to the lobby takes you back to the same lobby with the same code, on the side you played, and the host starts the next one. The link keeps working: a friend who opens it during a match waits in the lobby and plays the next one. A party you queue from the lobby comes back to it after its match too.',
      'As host, you can remove someone from your lobby. As before, a lobby match is never rated and scores no points on the ladder.',
    ],
    link: { label: 'Play with friends', to: 'play' },
  },
  {
    day: '2026-11-15',
    title: 'Gloamglass: a fourth look for every champion',
    body: [
      'All twelve champions now have a fourth skin, Gloamglass: a body of dark glass lit from within, each champion in their own glow. It is the same line across the whole roster, so a crew can match.',
      'Pick it under the champion card before a match, in the battle royale, in Thornfray and in a 5v5, or for your own bot in the Academy. In the battle royale, the house bots wear it too.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-10',
    title: 'The Pyrefang and the Voidmaul wake early in Respawn',
    body: [
      'In Respawn, the two big creatures of the Wanderseed now rise at 1:40 instead of 3:00. They are called at 1:10, just after the first Seedfall lands, and their markers count down at the edge of your screen.',
      'The last hit pays two pieces of your build, all your health and mana, and a Heartwood Graft, and everyone sees who took it. Coming back is cheap in Respawn, so go for the steal. Once one falls, it rises again two and a half minutes later. One life keeps its 3:00.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-09',
    title: 'A warning before a bot takes your champion',
    body: [
      'In a 5v5 with other people in it, a champion left without orders for two minutes goes to a bot, so the match stays fair for everyone else. Until now that happened without a word.',
      'Now, after a minute and a half of silence, the game tells you so, and the tab title says "Still there?" if you are on another tab. Any order in the next 30 seconds keeps your champion yours.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-06',
    title: 'Your spells light up in your first fight',
    body: [
      'On the Wanderseed, a champion that only swings loses most duels. Now, when you take a hit and have not cast a spell yet this match, every spell you could cast right then glows gold on your bar.',
      'Press it, or tap it on a phone, and the glow is gone for the rest of the match.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-05',
    title: 'Walk with the arrow keys',
    body: [
      'Clicking the ground is still how most of us walk, but now the arrow keys walk too. Hold one and your champion keeps going that way on the screen; hold two for a diagonal, and let go to stop.',
      'It works in 5v5, on the Wanderseed and in Thornfray. Q W E R, A, S and the sigils keep their keys.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-03',
    title: 'The Star Orchard loads faster on a slow connection',
    body: [
      'The Star Orchard is a big download, and on a slow connection the loading card could stay up for minutes while your match went on without you.',
      'Now the game watches how fast the map is coming in. When the full map would take too long, it fetches the lighter one phones already use, the same orchard with smaller textures, so you reach your lane in a fraction of the time.',
    ],
  },
  {
    day: '2026-11-02',
    title: 'Every champion on the battle royale pick',
    body: [
      'The battle royale pick now lays all twelve champions in two rows. On a phone held sideways, Nisk and Ostrand had slipped below the card and could not be chosen; now they sit beside the rest.',
      'On a short desktop window the rows no longer overlap, and Random and Back stay on the card.',
    ],
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-11-01',
    title: 'Ostrand, the Pledgeblade',
    body: [
      'A twelfth champion takes the field: Ostrand, the Pledgeblade, a knight who picks one ' +
        'enemy and will not let go. The first enemy champion he strikes becomes his Sworn, ' +
        'marked by a red pennant both teams can see. Near his Sworn he runs faster and hits ' +
        'harder, and taking it down heals him and readies his Lance Drive again.',
      'Lance Drive thrusts down a line and slows, hardest on the Sworn. Standard plants a ' +
        'banner that hardens his allies and reveals enemies around it. Gauntlet Throw names ' +
        'whoever it strikes as the Sworn; cast it again to charge straight at them. And the ' +
        'Oathfield raises a ring of stone around him and his Sworn: nobody walks ' +
        'or dashes in or out for a few seconds, arrows still fly over, and inside it he takes ' +
        'less from champions outside.',
      'He plays top as a Fighter, in 5v5 and on the Wanderseed alike, and the house bots ' +
        'play him too. He costs 500 laurels and comes with three looks: Default, Ashlar and ' +
        'Winterpledge.',
    ],
    image: 'ostrand.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-10-28',
    title: 'More time to look around when you join',
    body: [
      'When you join a Respawn match already under way, your champion now stays Untouchable ' +
        'for up to 15 seconds until your first order, up from 6. Take your time with the guide ' +
        'and the screen before the fight beside you begins. Your first move, attack or spell ' +
        'ends it as before.',
    ],
  },
  {
    day: '2026-10-24',
    title: 'Click a cache to open it',
    body: [
      'A click or a tap on a glowing cache, or on the ground just beside it, now walks your ' +
        'champion right up to it, close enough to open it. Before, a click on the chest itself ' +
        'could stop you a step short, where standing opened nothing. Stand still there and the ' +
        'cache opens.',
    ],
  },
  {
    day: '2026-10-21',
    title: 'A cache opening keeps through a passing enemy',
    body: [
      'Standing by a cache to open it, your champion no longer swings by itself at an enemy ' +
        'who walks into reach, a swing that used to break the opening. The champion holds its ' +
        'fire until the cache opens, unless something strikes it: then it fights back as before. ' +
        'The same rule holds for every champion, the house bots included.',
    ],
  },
  {
    day: '2026-10-20',
    title: 'Thornfray: eight champions, six bouts',
    body: [
      'A new way to play on the Wanderseed. Eight champions land on a Thornyard, a small part ' +
        "of the planet around one region's heart, and play a bout of a minute and a half or so " +
        'to a rule of its own. Each bout pays bushels by place, five to the first down to none ' +
        'for the last three. Five bouts, then the Final, where every place pays double, and the ' +
        'most bushels wins the Thornfray.',
      'Two kinds of bout to start with. In Lastwick you have one life, the light closes fast, ' +
        'and the last one standing wins. In Starglean a fall costs five seconds: open caches for ' +
        'one each, a golden one for two and a Seedfall cache for three, take one from whoever ' +
        'you bring down, and the most gleaned when the clock runs out wins.',
      'You keep your champion for the whole match, and every bout lands you a level higher with ' +
        "more of your build. Between two bouts, ten seconds over the globe show everyone's " +
        'bushels and the next rule while you pick where to land, and the last winner picks a ' +
        'Graft for the next bout. House bots take every seat nobody does.',
      'Takedowns, assists and caches score on the ladder as in the battle royale, and the end ' +
        'pays the top three. Press Thornfray under the gold button on the front page, or its ' +
        'tile on your home.',
    ],
    image: 'thornfray.webp',
    link: { label: 'Play a Thornfray', to: 'play' },
  },
  {
    day: '2026-10-18',
    title: 'The Opening Seedfall',
    body: [
      'Respawn on the Wanderseed no longer waits two minutes for its first Seedfall. Thirty ' +
        'seconds after landing, two seeds are called; a minute in, they hit the ground.',
      'Each leaves a Seedfall cache: a piece of your build, a full heal and the pick of a Heartwood ' +
        'Graft for whoever opens it first. The five Seedfalls that follow keep their times, and One ' +
        'life keeps its calm.',
    ],
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-10-18',
    title: 'A pointer to your first cache',
    body: [
      'Caches hold the pieces of your build on the Wanderseed. Until you open your first one ' +
        'in a match, a pale blue pointer at the edge of the screen shows the way to the nearest ' +
        'cache in the light, with how far it is.',
      'Walk up to it and stand still beside it: the ring fills, and the piece is yours.',
    ],
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-10-15',
    title: 'Crews on the Wanderseed',
    body: [
      'The battle royale plays in crews now, as well as alone. On the card where you pick your ' +
        'champion, choose Solo, Trios or Fives: sixteen crews of three, or ten crews of five, in ' +
        'Respawn and in One life.',
      'A crew shares its sight and cannot hurt itself. It lands together, and a fall in Respawn ' +
        'brings you back beside a crewmate who is clear of a fight. Your crewmates wear the blue ' +
        'of an ally, and the bots in your crew keep close to you.',
      'Respawn counts every takedown your crew lands, and the crew with the most when the last ' +
        'light goes out wins. In One life a fall is still final: you watch your crew fight on, ' +
        'and the last crew standing wins.',
    ],
    image: 'crews.webp',
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-10-15',
    title: 'The Range: try a champion on the Strikeposts',
    body: [
      'Practice has a third choice under Enemy bots: None (Range). Your champion starts alone ' +
        'in its base, with no minions, no camps and no bots, and two Strikeposts standing just ' +
        'past the Sanctum.',
      'The Bare Strikepost has no armor and no magic resist, the Plated one has plenty of both, ' +
        'so you can see how a spell lands on a carry and on a tank. Neither ever falls: leave ' +
        'one alone for four seconds and it fills up again.',
    ],
    link: { label: 'Open Practice', to: 'play' },
  },
  {
    day: '2026-10-11',
    title: 'The Voidmaul rises in its own body',
    body: [
      'The creature of the top ring has its own body at last: some fourteen metres of stone ' +
        'and void that climbs out of a rift in the ground when it rises, at six and a half ' +
        'minutes into a match.',
      'It strikes slowly and hard, and it alternates two blows: a slam of one forepaw, then the ' +
        'Crush, where it rears and brings both paws down. Whoever stands in the disk under the ' +
        'paw takes the hit; step out while the paw is still rising and it lands on nothing.',
      'Each blow also throws a rain of stones across the ring. Every stone lands on its own ' +
        'mark a couple of seconds later and hurts whoever is under it, so a fight with the ' +
        'Voidmaul is a fight with the ground too.',
    ],
    image: 'voidmaul.webp',
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-10-06',
    title: 'The Sapdraught: a drink for a rough lane',
    body: [
      'The shop sells its first drink. A Sapdraught costs 50 gold and gives back 150 health ' +
        'over ten seconds, wherever you are. A hit does not stop it, so a lost trade is no ' +
        'longer a walk home. One works at a time, and you can carry two.',
      'Click it in your bag or press its number to drink it; on a phone, a Drink button joins ' +
        'the touch bar while you carry one. The house bots drink by the same rule: they leave ' +
        'the fountain with one and reach for it when a fight goes badly.',
    ],
    link: { label: 'Play a match', to: 'play' },
  },
  {
    day: '2026-10-03',
    title: 'The Wanderseed: a battle royale for fifty champions',
    body: [
      'A new way to play: fifty champions on the Wanderseed, a small planet you can walk all ' +
        'the way round. Pick where you land, open the glowing caches for the next piece of your ' +
        'build, take the launch pads across the world, and stay in the light: the Dusk closes in ' +
        'five phases and burns whoever it catches outside.',
      'Two rule sets. In Respawn a death costs five seconds, and the most takedowns when the ' +
        'last light goes out wins. In One life you get one, and the last one standing wins.',
      'House bots fill every seat nobody takes, each with a name of its own and a bot mark ' +
        'beside it, so you always know who is a person. Play now on the front page lands you in ' +
        'Respawn, and the classic 5v5 is one click away.',
    ],
    image: 'wanderseed.webp',
    link: { label: 'Play the battle royale', to: 'play' },
  },
  {
    day: '2026-09-30',
    title: 'Every match puts you on the ladder',
    body: [
      'The ladder now counts everyone who plays, accounts and Guests on one list. Every public ' +
        'match scores points for what you do in it: a last hit, a kill, an assist, a tower your ' +
        'team takes, a creature, the win. Points are banked the moment they land, so a match you ' +
        'leave early keeps what it gave you.',
      'None of it needs an account. Press Play on the front page, and your first last hit puts ' +
        'your name on the ladder. At the end of the match, or in the pause menu, pick the name you ' +
        'want beside your points.',
      'Points count double when a person plays against you, and half again when one plays beside ' +
        'you; against the gentle bots a first match meets, they count half. An account keeps your ' +
        'points on every device, and making one in the same browser brings them along.',
    ],
    link: { label: 'See the ladder', to: 'ladder' },
  },
  {
    day: '2026-09-30',
    title: 'The Pyrefang rises out of its fire',
    body: [
      'The Pyrefang, the creature of the bot ring, has a body of its own. The stand-in shape ' +
        'is retired; in its place prowls a rigged beast with lava in the cracks of its hide, ' +
        'flames flickering along its back and embers rising off it. It walks like a big cat, ' +
        'watches while it waits, and turns to face whoever comes for it.',
      'It no longer simply appears. A column of fire bursts from the ring, crowned where the ' +
        'platform ends, and the Pyrefang uncurls inside it, gets to its feet and roars. Its ' +
        'bite is timed so the jaws close when the hit lands, and when it falls it plays its ' +
        'death before the body fades. The Ascendant rises through the same fire.',
      'Nothing in the numbers moved: its size on the ground, its reach, its health and its ' +
        'rewards are the ones you fought yesterday.',
    ],
    image: 'pyrefang.webp',
    link: { label: 'Play now', to: 'play' },
  },
  {
    day: '2026-09-30',
    title: 'Pick your lane before the match',
    body: [
      'Champion select now asks where you are going: top lane, mid lane, bot lane or the ' +
        "forest. Your champion's own lane is picked for you until you pick another, and your " +
        'teammates see your choice as you make it. A lane that is full is greyed out for the ' +
        'rest of your team: first come, first served. Any champion may take the forest; one ' +
        'that is not built for it is told the camps will be slow.',
      'The bots now line up around what the people on their team chose. Take the forest and ' +
        'there is no house Jungler beside you; take mid and the house brings a top laner ' +
        'instead. Bot teams also stopped leaving mid empty now and then.',
      'Once the match starts, a card names your lane and a tap on it walks you there, the lane ' +
        'is drawn on the minimap, and an arrow beside your champion points the way until you ' +
        "arrive. Joining a match in progress in place of a bot tells you that bot's lane the " +
        'same way.',
    ],
    link: { label: 'Play now', to: 'play' },
  },
  {
    day: '2026-09-18',
    title: 'Elowen, in a body of her own',
    body: [
      'Elowen, Mistward, has a body of her own, the fourth of the roster after Korrath, Vesk ' +
        'and Sylra. The ghost she borrowed from a shared pack is retired; in her place hovers ' +
        'the spirit of the splash art, halo above her head, her sleeves, skirt and hair on ' +
        'chains of their own that swing with every gesture. Eight movements were made for her: ' +
        'the levitation she idles in, the glide she moves by, the open hand of a basic attack, ' +
        'one gesture per spell, and the death, in which she folds and dissipates upward.',
      'Her mist is modelled beside her rather than drawn on the fly. The auto leaves her ' +
        'hand as a wisp and bursts where it lands, the Mist Lance flies from her palm and ' +
        'unfurls on what it hits, the Veil is laid down as a curtain over the ground, the ' +
        'Drifting Step flashes at both ends of the blink with a streak between them, and the ' +
        'Whiteout comes down as a storm that fills her circle.',
      'Nothing in the numbers moved: her ranges, damage and durations are the ones you ' +
        'played last week. Six champions still wear the shared bodies; they will get theirs ' +
        'one at a time.',
    ],
    image: 'elowen.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-09-16',
    title: 'Sylra, in her own body',
    body: [
      'Sylra, Thornweaver, has a body of her own, after Korrath and Vesk. The hooded mage ' +
        'she borrowed from a shared pack is retired; in her place stands the witch of the ' +
        'splash art, thorn-wrapped, with her staff in hand and eight movements authored for ' +
        'her: the idle, the cane walk, the swing of a basic attack, one gesture per spell, ' +
        'and the fall, which drops the staff.',
      'Her spells wear effects drawn beside the model. The thorn bolt leaves the tip of the ' +
        'staff and bursts on what it hits, the bramble field grows out of the ground where ' +
        'she plants it, the verdant shell rides whoever she gives it to and bursts when it ' +
        'goes, and the overgrowth erupts into roots where she calls it.',
      'Nothing in the numbers moved: her ranges, damage and durations are the ones you ' +
        'played last week. Seven champions still wear the shared bodies; they will get ' +
        'theirs one at a time.',
    ],
    image: 'sylra.webp',
    link: { label: 'See the champions', to: 'champions' },
  },
  {
    day: '2026-09-11',
    title: 'The forest round',
    body: [
      'The two forests of the Star Orchard are no longer empty ground between the lanes. ' +
        'Three kinds of camp stand in them: the Spinecrest, a lone prowler; the Brackenlings, ' +
        'a pack of three; and the Barkmaw, the brute whose death lends its killer a burst of ' +
        'attack speed for a minute and a half.',
      'Every house team fields a Jungler now, a seat that holds no lane and clears the forest ' +
        'on a round of its own, from the first camps at 0:30 to the fights it joins once it ' +
        'has the levels for them.',
      'The Warden rises at the plaza first, then at a pit drawn among the rooms of the ' +
        'forests, told to nobody until it rises. And the fog covers the two rings and their ' +
        'creatures: a clock is public, a body is seen only with sight on the ring.',
    ],
    image: 'forest.webp',
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-09-11',
    title: 'Two rings and the last creature',
    body: [
      'The two raised stone circles at the elbows of the side lanes have creatures on them. ' +
        'The Pyrefang rises on the bottom ring at 4:00, the Voidmaul on the top one at 6:30, ' +
        'each back three minutes after its death, and each is sized for a duo: a lone champion ' +
        'takes a minute and leaves bleeding.',
      'Whoever slays one takes its favor for the whole team, permanent, surviving death: ' +
        'Might, Tide and Tempo from the Pyrefang, Bulwark, Swiftness and Resolve from the ' +
        'Voidmaul, each once a match. The Warden keeps the Boon, bigger and temporary, and ' +
        'moves to 12:00.',
      'Late in the match each creature returns as its Ascendant, a body for a full team, ' +
        'whose death hands the Wrath: for 150 seconds the team finishes any champion it brings ' +
        'under a fifth of its health, and every hit burns.',
    ],
    image: 'rings.webp',
    link: { label: 'Play', to: 'play' },
  },
  {
    day: '2026-09-03',
    title: 'Bots: the Academy and the Arena',
    body: [
      'An account can field a bot in its seat instead of playing by hand. A bot is a playbook, ' +
        'ordered plays that one deterministic Policy reads inside the sim: never code, and never ' +
        'a model call during a match.',
      'The Academy is where it is written, by talking to the coach or by editing the plays, ' +
        'then sparred against the house bots in seconds. Queue with it, coach it live with a ' +
        'right-click, or deposit it in the Arena and read the Briefing in the morning.',
      'Three ladders rank the three ways to play: by hand, your bot, and a forged champion.',
    ],
    image: 'bots.webp',
    link: { label: 'Open the Academy', to: 'academy' },
  },
  {
    day: '2026-09-01',
    title: 'The Forge: build the eleventh champion',
    body: [
      'The Forge builds a champion of your own: a name, a look, stats, four abilities and a ' +
        'passive, described in words and compiled onto the same primitives the ten champions ' +
        'run on. Nothing you write runs as code; the validator and its power budget are the ' +
        'only balance authority.',
      'A forged champion gets a generated model on a turntable, a test drive against bots, ' +
        'and once sealed a place in the gallery where anyone can play it. Everything paid is ' +
        'priced in embers, on one ledger, with every failure refunded.',
    ],
    image: 'forge.webp',
    link: { label: 'Open the Forge', to: 'forge' },
  },
  {
    day: '2026-08-30',
    title: 'v0.1.0: Claude of Legends is open',
    body: [
      'A 5v5 MOBA in a browser tab: three lanes, ten champions with full kits, fog of war, ' +
        'items, sigils and skins, an authoritative server for online play, and a practice match ' +
        'against bots that needs no account.',
      'The whole game was vibe coded with Claude in a 48 hour sprint, then polished in the ' +
        'open. The source is on GitHub under the MIT license, with the commit history kept as ' +
        'the build log.',
    ],
    image: 'open.webp',
    link: { label: 'Play', to: 'play' },
  },
];
