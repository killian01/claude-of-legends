# Local development

The runbook for a working copy: what runs where, what each surface needs, and how to
tell a healthy stack from a broken one. `CONTRIBUTING.md` covers the first clone;
`CLAUDE.md` holds the invariants; this page is the operational detail both point at.
The agent's versions of these procedures are the project skills under
`.claude/skills/` (`dev-server`, `academy`, `verify`, `browser-e2e`).

## The pieces

| Piece | Command | Needs | Serves |
|---|---|---|---|
| Client | `pnpm dev` | Node 22, pnpm | The page on `:5173`; proxies `/api` and `/ws` to the server. Alone, it runs the offline practice match and local sparring. |
| Server | `pnpm server` | Node 22 (`node:sqlite`) | Accounts, sessions, queues, the Academy, the Forge, the Arena on `:8787`. State under `data/`. |
| Environment | `pnpm env` | Node 22 | The headless match over NDJSON on stdio (`headless/README.md`). |
| Gates | `pnpm check`, `pnpm lint`, `pnpm test` | Node 22 | What CI runs. |

Node 22 is a requirement, not a preference: the server's stores are built on
`node:sqlite` (22.5 and up) and Vitest 4 does not start on 18. `nvm use` reads `.nvmrc`;
in a shell that has not loaded nvm, source `.claude/skills/dev-server/node_env.sh`.

## One script for the stack

`.claude/skills/dev-server/stack.sh up|status|log|links|down` builds and starts the
server and the client in the background, waits until both answer on `localhost` (where
Vite listens, possibly as `::1` alone, so ask the client by that name rather than
`127.0.0.1`), and keeps pids and logs under `.dev/` (gitignored); `down` stops only the
processes `up` started. Its state directory defaults to `.dev/data`, so a
testing session never writes into `data/`; `DATA_DIR=data` opts back in. `PORT` and
`CLIENT_PORT` move it off the defaults when another checkout holds them.

The boot lines tell you what is configured:

```
suggestions: off (no ANTHROPIC_API_KEY set)
mail: log only (no MAIL_API_KEY set): links are printed, not sent, links point at http://localhost:8787
arena: worker thread
discord: off (no DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET set)
```

`dist/index.html not found` on boot is expected while the client is served by Vite.

## Accounts without mail

Registration takes a name and a password (an email address is optional), and opens a session at once;
the confirmation link only claims the address. Without `MAIL_API_KEY` every mail is
printed in the server log under `[mail:log-only]`, so a developer follows the link from
there (`stack.sh links` extracts them). A new account holds the four starter champions
(`STARTER_COLLECTION` in `server/laurels.ts`); a bot or a ranked pick outside them is
refused with a plain message.

Sessions are cookies (ADR 0006). From the shell, keep a jar:

```bash
J=.dev/cj; B=http://localhost:5173
curl -s -c $J -H 'content-type: application/json' \
  -d '{"name":"tester","password":"correct horse battery","email":"tester@example.com"}' $B/api/register
curl -s -b $J $B/api/bots
```

## A server with people on it

A fresh state directory holds your one account and nothing else, so the home's panels,
the ladder page, the Arena pool and the gallery all show their empty states, which is the
wrong thing to look at while working on any of them. `scripts/seed_home.mjs` fills a
state directory with what a small server looks like after a few weeks: eight accounts
placed by hand with a match log behind them, six ranked bots with Arena play in their
Records, seven sealed forged champions with likes. Nothing goes through generation: the
champions are the roster's twins under new names with placeholder splashes, and every
row is written straight into the stores through their own classes. Run it with the server
down (the registry loads `accounts.json` at boot), against the directory the stack will
use; it defaults to the stack's `.dev/data` and never touches `data/` unless told to:

```bash
node scripts/seed_home.mjs                # into .dev/data
.claude/skills/dev-server/stack.sh up
```

Sign in with any seeded name and the password `seed-home-shots`:

| Account | What it shows |
|---|---|
| `Marrow` | Rank 1 by hand, the top Arena bot, one forged champion |
| `Halloway` | Still placing (2 of 3 rated matches), no bot, one forged champion |
| `Quillon`, `Ashvale`, `Tessaly`, `Bramble`, `Orrin`, `Vexley` | Placed lower, a bot or a champion each |

A browser given the cookie `loc_guest=seed-home-guest` is the seeded Guest `Thornwick`:
named, 340 points and a Respawn best of 9, so the landing's own panel reads a Guest with points.

An account you register yourself shows the fresh career beside a full ladder. The seed
refuses to run twice into the same directory; delete it to start over. Once the server is
up the Arena runner plays the seeded bots on its own, so their numbers move.

## What each surface needs

| Surface | Without any `.env` | To turn on |
|---|---|---|
| Practice match, local sparring, the test drive | Works in the browser alone | nothing |
| Sign-in, queues, lobbies, parties, replays, ladders | The server | nothing |
| The Academy: bots, the play list editor, versions, deposit | The server | nothing |
| The Academy's coach, the Forge conversations, the night coach | Answers "not configured" | `ANTHROPIC_API_KEY` in `.env` (`BOT_COACH_MODEL`, `SUGGEST_MODEL` optional) |
| The Forge's generation | Finalize answers "not configured" | `GENERATION_PROVIDER=mock` for placeholders, or `TRIPO_API_KEY` |
| Mail | Links printed to the log | `MAIL_API_KEY` and `MAIL_FROM` |
| Continue with Discord | Button hidden | `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` |
| A Thornfray game in progress (ADR 0035) | Refused: only the released games may be entered | `THORNFRAY_UNRELEASED=1` in the server's environment: every game whose kind is registered, released or not (`server/thornfray_pool.ts`) |

Every knob is documented in `.env.example`. `.env` is gitignored and never committed.

## Testing the Academy

From cheapest to most complete:

1. **Vitest**, no server: the playbook language and interpreter (`tests/playbook*.test.ts`,
   `tests/bots*.test.ts`), sparring (`tests/sparring.test.ts`), the API and store
   (`tests/bots_api.test.ts`), the coach against a fake streaming Messages API
   (`tests/playbook_suggest.test.ts`), the Arena and the night (`tests/arena.test.ts`,
   `tests/night_coach.test.ts`).
2. **The API** with the stack up and a cookie jar, as above: `/api/bots`,
   `/api/bots/create`, `/api/bots/save`, `/api/bots/suggest` (NDJSON when a key is set).
3. **The browser**: the Academy card on the home screen; local sparring needs nothing
   else and shows the active-play overlay in the replay.
4. **The click-through**: `scripts/e2e_academy.mjs` with `CHROME` set to a Chrome binary.
5. **A coach seat**: `scripts/e2e_coach.mjs` makes a bot, seats it in the classic queue and
   coaches it (`PHONE=1` at 844x390 with touch, `SCHEME=tap`, `SHOT=path`). Restart the
   stack between runs: a match left running takes the next account in as a drop-in.
   Software WebGL draws the match at a frame or two a second and the page falls behind the
   snapshots, so the script waits for each answer with the match tab behind another.

## Browser scripts

`scripts/e2e_*.mjs` and `scripts/smoke_browser.mjs` drive headless Chrome with
puppeteer-core against the stack on the default ports. They are not part of `pnpm test`.
`CHROME` names the binary (the default is the Windows install path); `SHOT_DIR` collects
screenshots where a script supports it. `scripts/e2e_thornfray.mjs` plays a Thornfray as a
Guest from the menu's tile to the end screen (`GAME=points`, `SHOTS=<dir>`); a whole run takes
several minutes on software WebGL. The Thornfray's screens alone, with no server, are the planet
demo's: `/planet.html?fray=points&moment=play` (every game; the moments are `countdown`, `call`,
`play`, `last`, `outside`, `down`, `won`, `lost` and `end`, and in The Hunt `warn`,
`chased` and `burning`;
`__planetDemo.world.giant = 1` makes the viewer the hunter, and `__planetDemo.world.stature[0] = 3`
makes the viewer three steps strong).

`scripts/photo_shoot.mjs` takes pictures and short films of the game with nothing of the
interface in them, from any height: each shot of `scripts/photo_shots.mjs` is a scene of the
match's own sim and renderer (`photo.html`, `src/dev/photo.ts`) on a clock of its own, so a
software-rendered browser still gives whole frames at 1920x1080. It needs the Vite client
alone (`CLIENT_PORT`, 5178 by default) and ffmpeg; `--proof` puts every take of a shot on one
small sheet before the kept one is drawn in full.

`scripts/draw_cost.mjs` says what a 5v5 costs to draw: the triangles and the draws of one
picture, and the shader programs linked after the first seconds, each a possible freeze
mid-fight (`draw_cost.html`, `src/dev/draw_cost.ts`; the Vite client alone, one browser on a
quiet machine). A change that shows through a whole match is measured with it on the branch and
on `main`: the match and the numbers are the same every time but the milliseconds.

Three things a Linux machine with a recent Chrome will meet:

- **No WebGL under `--use-gl=swiftshader`.** Newer builds refuse that flag and every
  Three.js surface then throws `Error creating WebGL context` (the champion portraits, the
  replay player, the workshop), which reads like a client bug. Launch with
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`
  instead and software WebGL comes back. `e2e_academy.mjs` and `e2e_nav.mjs` do; the older
  one-off scripts still pass the flag that fails.
- **Chrome as root wants `--no-sandbox`.** The one-off scripts pass it, the `e2e_*` ones do
  not (they were written against a desktop Chrome). Point `CHROME` at a two-line wrapper
  that adds it rather than editing each script.
- **A port already answering.** `e2e_academy.mjs` and `e2e_nav.mjs` read `URL` from the
  environment for exactly this; `stack.sh up` takes `PORT` and `CLIENT_PORT`.

Every browser and client of a local stack comes from one address, so the per-connection limits
on private lobbies (`server/code_guess.ts`, ADR 0036) count them together: ten lobbies opened in
ten minutes, twenty different wrong codes in ten minutes, five Guest name changes in an hour.
Past one, the page shows a refusal that says "from this connection", which a script reports as
a failed check; the counts live in memory, so `stack.sh down` and `up` clears them.

What is NOT a quirk of this machine: a seek check that reports a clock which did not move.
Those checks used to wait on the absence of the `.replay-time.seeking` class, which the seek
itself adds and removes, so they answered before the seek began and read the old time. They
wait for the clock to change now. A failure there is the player, not the harness.

Stills for a PR are taken on a seeded state directory (above), at 1500 pixels wide and
again at 2200 for anything that centers, then converted to WebP under `docs/screenshots`.
The `.pg` page scrolls inside its own element, so a full-page screenshot captures the
viewport alone: use a tall viewport rather than `fullPage`.

## Load: ten clients, no browser

`scripts/load_match.mjs` is the server under a full match of connected
players without a single browser: each client is an account on a WebSocket
speaking the wire protocol, with a bot of its own (a new bot is the house
Laner), sitting in one lobby and locking the bot into its seat, so the server
plays a real house bot on every connection. It measures what a client
receives, snapshots per second, their size, the longest gap between two, how
far its champion walked, and reads the server's own numbers off `/healthz`
(the tick meter, `server/tick_meter.ts`, which also logs a line every five
seconds while a match is on). One line every five seconds, a verdict at the
end. `HAND=1` plays a plain hand from the client instead (walks at the enemy
base, fights what it sees, casts, levels, buys), which exercises the order
path too; `PING_MS=2000` adds the round trip of a map ping, seen by the whole
team, so off by default.

```bash
. .claude/skills/dev-server/node_env.sh
.claude/skills/dev-server/stack.sh up
URL=http://localhost:8787 node scripts/load_match.mjs          # ten clients, three minutes
URL=http://localhost:8787 N=9 TOTAL=10 node scripts/load_match.mjs   # nine, a seat for you
```

With a seat for a person the script prints the lobby code and starts the match
when the tenth player is in; join it from the home screen, or open
`/?join=CODE` in any browser: one with no account joins from the invitation
card as a Guest (ADR 0036). `CODE=ABCDEF` joins a lobby a person already
opened instead, and they press Start. Every run registers its own accounts
(`load-<run>-<n>`), each with one bot, on the server it points at, so pointing
it at a public server leaves those behind. `DURATION` (seconds of play, 180),
`WAIT` (seconds for the lobby to fill, 600) and `ORDER_MS` (between a hand's
orders, 250) are the knobs.

"Held" means every client kept its twenty snapshots a second with no gap over
300 ms, pings (when on) answered under 150 ms at the 99th percentile, and no
server tick over the 50 ms it has. Anything else is named in the verdict.

## Reading a red test run

The suite gives each test 60 seconds because the heaviest ones step whole matches; on a
loaded machine `tests/kit.test.ts` and the objectives and pacing tests can time out in a
full run and pass alone. Rerun the file by itself before treating it as a regression.
`does not provide an export named styleText` at startup means the wrong Node.
