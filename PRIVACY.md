# Privacy

This is the whole of it. Every claim below points at the file that makes
it true, because on an open repository a privacy page is checkable and one
that is merely reassuring is worth nothing.

## No third party sees you

The site loads no script, font or pixel from anyone else's server, and no
advertising or tag manager of any kind. It does count its audience, with
Umami, an open source counter that runs on the same machine as the game
and is reached through the game's own address: `server/stats_tag.ts` puts
its tag on the page, `docker-compose.yml` runs it beside the game. Nothing
about your visit is sent anywhere but to that machine, and nothing it
records is sent on to anyone; the counter's own usage report is switched
off. There is nobody else in the room.

The Donate link leaves the site for Ko-fi, the way the Discord and GitHub
links leave it for theirs (`src/ui/links.ts`). A donation is paid there,
under Ko-fi's own terms, and the game is told nothing about it: not who
gave, not how much.

## Three cookies

`loc_session`, set when you sign in and cleared when you sign out. It holds
a random session id and nothing else, and it exists so the server knows
which account is talking to it (`server/cookies.ts`, `server/sessions.ts`,
ADR 0006).

`loc_guest`, set when the landing opens without an account. It holds a
random token and nothing else, and it exists so the server knows which
Guest is talking to it: it shows you your name and your line of the ladder
when the landing opens, gives you your seat back if the page reloads
mid-match, puts you back on your side of a private lobby after its match,
and keeps your line when you come back. It lasts a year, and is set again
on each visit and each time you press Play, or open or join a private
lobby. Until you exchange a friend request, write in the chat, complete a public match, score a point or choose a name (on the ladder, on the
invitation to a lobby or in the lobby: it is one name), the server keeps
what it points at, a handed-out name like `Wanderer 4821`, in memory only,
for a day after you last used it, and a restart forgets it. Once you do,
the server keeps, on disk in `guests.json`: the name, your points, your
best in Respawn (the most takedowns you scored in one seat), a SHA-256 hash
of the token (never the token itself, so the file cannot be used to play as
you), the game progress described below and when the record was made
and last seen. The record expires a year after you were last seen. Making an account in the same browser moves the
points, progress and the best onto it, and your place in any lobby you are in, and
deletes that record (`server/guests.ts`, ADR 0024, ADR 0027, ADR 0033,
ADR 0036).

`col_visit`, set on your first page here. It holds one random number, 32
characters, minted on the server and meaning nothing anywhere else. Its
whole purpose is to tell a browser coming back from one arriving for the
first time, because the counter's own way of recognising a browser is a
hash that is thrown away and remade every month (below), which leaves the
one question worth asking, does anybody come back, with no answer past four
weeks. It lasts thirteen months, it is never read by anything but the
audience counter, it is never sent anywhere off this machine, and it is not
attached to your account even when you have one
(`server/visit_cookie.ts`).

That is the whole bargain this site takes: first party, this site only,
audience measurement and nothing else, nothing shared with anybody, an
opt-out that works, and a life capped at thirteen months. No consent banner
is asked for on that basis.

## Nothing else stored, and the way out

`?stats=off` opens the site once and this browser is out for good: nothing
is counted for it on any day. The choice is kept in two places so that
neither can quietly lose it, the `col_visit` cookie, which then holds the
word `off` instead of a number and no longer identifies anything, and the
`umami.disabled` key in your browser's storage, which the tracker checks
before it sends anything (`src/net/stats.ts`). `?stats=on` undoes both, and
mints a new number, since the old one was given up.

Earlier builds kept one line under `col.visit`, a date and at most two
words. This one deletes it on sight, and a browser that had asked out under
the old name is put on the new one.

## Match progress

The server keeps your public match and win counts by champion, your
takedowns with each champion, the champions whose earned skin is yours and
what your last match added to that count, best
takedowns by mode, first kill, assist and victory milestones, current
mission counters, earned stars and portrait frames. The last result keeps
its time, mode, champion, record flag, milestones and points and stars
earned. Guests keep this on their guest record and accounts on their
account record. You can see this progress on the home and result screens.

In Solo Respawn, the server also keeps a private list of champions with
which you have earned a crest. A credited kill after a live action can
add a champion even if you leave before the result. Three different
champions unlock the Prism portrait frame. This list stays on your guest
or account record and is visible to you on the champion picker.

When a Solo Respawn connection drops, the server can hold your place for
up to 60 seconds while that match is running. Your private progress reply
then includes the champion, remaining time and a temporary ticket for
that seat. The home screen keeps the ticket in memory. Choosing Resume
Solo sends it over the game connection. It only works with your existing
guest or account session and stays out of URLs, saved progress, seat
reports and replays. Leaving through the menu releases your place.

## What an account holds

Your name, a scrypt hash of your password, your rating and match counts,
your points on the ladder, and when you signed up and were last seen
(`server/accounts.ts`).

Optionally, if you gave them: an email address, kept so a forgotten
password can be recovered, and the id of the Discord account that signs you
in (ADR 0009). Neither is required to play.

What leaves the server to another player is a strict subset: id, name,
signup date, rating, rated games. The password hash, the email and the
Discord link are absent from it by construction rather than by deletion,
and `tests/architecture.test.ts` fails if that ever stops being true. The
ladder of every human, which anyone can read on the landing, shows a name,
its points and whether it is a Guest's or an account's, and no id
(`server/points_ladder.ts`).

## Playing together

The social panel works for Guests and accounts. The game stores a random
profile reference, the chosen avatar and banner, badges, honors and clan
membership. A new account created from a Guest takes over its social profile.
The social database (`community.sqlite3`) also links encounters and requests
to internal player numbers. The game displays names and public profiles,
including rank, points, most played champions, milestones, results and honors.

The panel lists recent teammates and opponents. Each pair can see their
head-to-head totals and last five outcomes from public 5v5 matches and
accepted challenges. These records expire 90 days after the last encounter.
We keep up to 20 public finishes per player for up to 90 days. The profile
shows the last five. The panel's Events tab shows public scores, personal
bests, first victories and event badges from the last 48 hours; the chat
below shows them for seven days.

Friend requests and friendships last until declined, cancelled or removed.
Friends can see each other's online status. Recent activity and pending
match invitations are held in memory. If you choose to be available for 5v5, other players can see your name and challenge you for up to five minutes. A challenge lasts 90 seconds.
Accepting it opens a private 5v5 lobby. Clan invitations expire after a week.

Ordinary chat goes to the team in 5v5 and Crews. In solo modes and
Thornfray it goes to the match. Quick greetings and `/all` messages go
to everyone playing in the same match. The game does not archive match
chat. The server stores private messages between friends for up to seven
days, with a limit of 50 per direction. Removing or blocking a friend
clears the conversation. Blocking also stops messages and invitations
until unblocked. Reports record the people involved, category, time and,
when available, the encounter reference for up to 30 days. Expired records
are removed in periodic cleanup. Calendar reminders are downloaded locally.
If you choose a Discord reminder for an event, the server stores your
account number and the event time until delivery or cancellation. Ten
minutes before the event the bot uses your linked Discord identity to
send one direct message. It never includes game chat or other players'
names. You can cancel from Events before the ten-minute window.

## The chat on the site

The chat on the landing and the home (`server/commons.ts`) is public:
anyone who opens the site can read it, without an account. It shows your
name, a picture of a champion you play, what you write there, and what you
do in public: a match started, won or played, a personal best, a badge, a
private lobby opened (never its code). While you wait for a 5v5 or a Thornfray, are
open to a 5v5, or play in a battle royale or a 5v5 that others may still
join, it can show your name with a button to join you. That last part is
held in memory only.

What is written is kept for seven days in `community.sqlite3`, with your
internal player number and the time, and then deleted. So are the lines
about what you did. A Guest who writes is kept on disk like one who played
(above). Your lines go when your account or your Guest does, and a new
account takes over the lines of the Guest it was made from.

You can report or block whoever wrote a message. A report keeps who made
it, about which message, and when. A message reported by three people from
three connections is hidden from everyone and its writer cannot write for
an hour; five hidden in a week make it seven days. A hidden message, with
its reports, stays on this machine for 30 days so the maintainer can review
it (`scripts/chat_admin.mjs`), then it is deleted. People who block each
other never see each other's lines.

Links, email addresses and phone numbers are refused, to keep yours out of
a public page. To slow down floods the server counts messages per player
and per internet address, and compares the addresses reports come from.
Those addresses stay in memory, for about a day at most, and are never
written with a message or a report. The web server's own log (below) has its
ordinary line for each request, never what was written.

## What a private lobby holds

A private lobby lives in the server's memory and is never written to disk
(`server/lobby.ts`, `server/matchmaker.ts`, ADR 0036). It holds its code;
for each of the people who have been in it, twenty at most, the name they
joined under, the side they play, whether they played its last match, and
the id of their account or Guest, which is how it knows them again after a
match or a reload; who hosts it; and the connection its opener opened it
from, for the limits below. When the host removes a member, nothing of
theirs stays in it but the id of their account or Guest, twenty such ids at
most, the oldest dropped first, which its code refuses; a Guest removed
this way can come back as a new Guest. Whoever has its code or its link
reads, before joining, the name of the person who opened it, how many are
in it, and whether they are queued or playing, and never another name
(`server/landing_page.ts`); everyone in it sees the others' names and
sides. It is forgotten at the latest thirty minutes after the last person
left it or after two hours in which nothing happened in it, and by every
restart.

To keep codes from being guessed, the server keeps, for each connection
(the address a request comes from, or for IPv6 its first half, which the
devices of one network share), the wrong codes it asked, each with the time
it was asked, for ten minutes, so that each is counted once; when it opened
lobbies in the last ten minutes; and when it changed a Guest's name in the
last hour (`server/code_guess.ts`). It also keeps the codes it handed out
in the last day, with the time each was handed out and nothing else, so an
old link reads as a closed lobby rather than as a wrong code. All of it is
in memory, against the address alone: it is never written to a file or to
the log, it is dropped when it runs out, and a restart forgets it.

Your browser keeps two codes for a lobby, in the tab's own session storage,
which the browser empties when the tab closes (`src/game/lobby_memory.ts`).
Under `col.lobby`, the lobby the tab is in, so a reload, the one a deploy
asks for included, takes it back in rather than to the front page; it is
removed when you leave the lobby. Under `col.pendingJoin`, while a sign-in
through Discord takes the page away, the code of the invitation it was
opened with and when it was put down, read once on the way back and
ignored past fifteen minutes. Either code is only ever sent back to this
server, as the code to join.

## What is counted

What the counter keeps. `src/net/stats.ts` is everything this site adds to
it, and everything it takes away before a record leaves your browser.

- A page view: the path and the section you are looking at (`/`,
  `/#ladder`), and when. Never the query of the address, except the `utm_`
  words an announcement's link carries: an invite code, a confirmation
  flag, anything else in the address is stripped before the view leaves
  (`scrubUrl`), so a link somebody sent you is not in the record.
- The page that linked you here, as your browser reports it in the
  referrer header, which is how a Reddit thread can be told from a search
  result. Its query is stripped the same way. When your browser sent none
  but the link names the site it was posted on (`?utm_source=` with a
  domain, as an assistant's answer tags its links), that site stands in
  for it, so the visit is filed under it rather than under no source.
- Four events, each at most once per page: `stayed` (still here 30
  seconds later), `played` (a match started in this browser: practice, test
  drive or live game, never a replay, which is watching rather than
  playing), `form` (the register tab opened) and `account` (an account
  created here). And one when a match ends for this browser: `finished`
  (the match had a winner) or `left` (you walked out, or closed the page,
  before one), carrying how many minutes it had run and whether it was
  practice, an online 5v5, or a battle royale (and then which rule set,
  Respawn or One life). A battle royale's also carries `held`, how many
  seconds the match was on your screen, and `dropIn`, whether you joined
  it already running. Each match start also sends `match_start` with its mode
  and rule set, and pressing Play again on the end card sends `again`
  with the same fields. This includes Thornfray and 5v5.
  Solo Respawn also counts the result card on a visible page (`solo_card`),
  its replay click (`solo_again`) and a drawn match on a visible page
  (`solo_shown`). The latter records how you entered, through champion
  selection, Play again, switching modes or returning to a held seat.
  It includes a yes or no flag for a direct replay shown within two
  minutes of that click. The click time stays in page memory. These
  events use the same counter and opt-out.
  For a shared replay, the replay count and timer start when both
  players agree and the result closes. Asking alone adds no replay.
  Nothing about who won or what you played.
- What every counter of this kind reads off the request: the browser and
  operating system, the kind of device, the screen size, the language, and
  the country, region and city your address resolves to. Not the address.

A browser driven by a program is not counted at all. The page reads two
signs in the browser itself, the flag such a browser carries and a name its
own engine contradicts, and on either one nothing is sent (`driven`). The
signs are read in the page and go nowhere.

What ties one view to the next is a visitor id that Umami computes from
your address and your browser's identification string under a salt that
changes with the month. The id is what is stored; the address is not, the
id cannot be turned back into it, and next month the same browser is a new
visitor. No name and no account id go anywhere near it: the counter does
not know the game has accounts.

The record is a database on this machine, read by the maintainer and by
nobody else, and it exists so that an announcement can be told apart from a
front page that loses people. One count is taken out of it for the automated
sessions that run here each night (see "Who reads these files" below): how
many visits came through the links the game posts on X, by day and by post,
and how many of those visits went on to play or made an account. Counts
only, read without changing anything: never a visit, a visitor id, a
browser or a place.

## What a practice match sends

A practice match runs in your browser against the house bots; the server
never sees it played. When it ends, or when you leave it, your browser sends
the server one thing (`/api/practice/report`, `src/net/practice_report.ts`):
the scoreboard. The ten champions, their team, level, kills, deaths,
assists, minions and items, which seat was yours, whether you won, lost or
left, how many minutes it ran, whether it was played by touch, and whether
an account was signed in. No name, no account id, no address: the line
lands in a file on this machine (`practice.jsonl`) with the time it arrived
and nothing else, read by the maintainer with `scripts/practice.mjs`, and it
exists so the bots can be tuned to the strength of the people who meet them
first.

## What an online match notes about your seat

You can invite one person from the Solo Respawn champion picker. Anyone
with the link can accept it first within two minutes. Share it privately.
The host then has 30 seconds to start a public match together. You join
as opponents. While you wait, the server holds your choices and a random
code in memory. Accepting uses up the code. Leaving or losing the
connection ends the wait for both people.

The Solo Respawn menu during play lets you copy a link to this public match. It has a
random code in the URL fragment. Anyone with the link can ask to play in
that match while you are connected and it accepts players. Opening a link
shows champion selection. Choosing Join friend sends the code to the game
server over the play connection. The seat report marks a successful
join by link without identifying the inviter. For the guest it notes
whether admission followed a picker invitation, a live match invitation
or a shared replay, and
the furthest step reached with that inviter. It distinguishes joining,
a duel becoming available, both players accepting it, damage between them
during that duel and a reply within five seconds. The code stays out of the audience
counter, seat reports and replays. A disconnect retires the link.

If you started together from champion selection, the server remembers the
two seats in memory until the match ends. If both connections are still
present, each player can request another public Solo match for 45 seconds
on the result screen. The other player can see that request. Both must
agree and load the joining screen within ten seconds of agreement.
Cancellation, blocking or disconnection ends the offer. Its temporary
ticket stays out of links, saved progress, audience events and replays.
Each new duel requires a separate choice.

If you both choose the invite duel marked “Use both positions once”, the
server uses your two champions' positions at the second acceptance to
choose a fixed public meeting point. Each player may infer the other's
general area from the choice. The marker stays put as you move. The public
duel option uses the center of the lit area and ignores player positions.
Joining a friend alone gives no permission to use this shortcut.

Solo Respawn notes the first time another person was connected, the
first damage between two seats occupied by people and the first time one
returned damage to the other within five seconds. These are elapsed times.
The report contains no opponent identity, meeting point or link between seats.
It also notes how long it took the server to accept your first Graft
choice during this connection. The seat report leaves out the card name
and ignores choices made by a bot covering your absence.

For Solo Respawn, the seat report also notes whether the game accepted a
return point during your first wait after a death. It distinguishes leaving
before you returned, a shorter observation, falling again and staying alive
for five seconds after returning. In those first five seconds or until the
next fall or end of the connection, it records yes or no for a movement,
attack or spell order passed to the game, dealing damage to a champion,
damaging your marked rival and opening a cache. It saves no target or
position for this. A reconnect starts a new report.

When you leave a match played on the server, or it ends, the server writes
one line about the seat you held (`src/net/protocol.ts`, `server/seat_report.ts`):
in a Thornfray which of its games it was,
how long you held it, how long the match took to show in your browser (to
its first picture, and how long you waited for it by your page's own clock
from the moment you were sent to wait), how
many orders you gave and when the first one came, how far your champion
walked, the points it banked, its level, kills, deaths, assists and
minions, how the seat ended (the menu, a closed tab, the inactivity rule, or
the match's end), which of the first steps you did in that match and
whether you hid them (`src/ui/first_steps.ts`), whether it was a Guest's,
the round trip between your
browser and the server as the game measured it (a small message the server
sends every five seconds and the page answers, more often for a moment
when an answer came back late), the longest your page stood still between
two pictures (so a page that froze is told from a line that stalled), how
many frames a second
the page drew and how finely it drew them (the same answer carries it: the
step it stood on in its quality ladder and the deepest it went, the size
of the picture in pixels, how many pixels it drew for each one of the
page's, whether it drew shadows, whether it smoothed edges and let
spells light the ground, whether your browser said it draws 3D without a
graphics card (a yes or a no, which is all the page asks it), and the
graphics setting you chose if you chose one; never the name of your
graphics card), when the
seat's first moments came (the first blow your champion gave and took, its
first takedown, its first fall, the first cache it opened, in seconds from
the seat's start), the country Cloudflare names for the connection,
whether your browser says it is a phone, and which family of browser and
of system it says it is (Firefox on Windows, say; never a version, never
the rest of what it sends). No name, no account id, no address. The line lands in a file on this machine (`seats.jsonl`) with the
time it was written, read by the maintainer with `scripts/seat_report.mjs`,
and it exists to tell a slow connection, a slow load or a browser the
game draws badly in from a match that gave a newcomer nothing to do. The country is the coarsest place there is,
and it is only ever read beside the round trip it explains.

If you leave a live Solo Respawn match through the menu, this page remembers
the champion, skin and sigils you played for the next pick. Reloading clears
that suggestion. Accepting it unchanged leaves your saved preference alone.

In Solo Respawn your browser keeps the latest positive personal score for
each champion you played, even if you left before the result. It uses this
number to suggest a target on the home screen and in champion selection. Each
`col.solo.<champion>` entry in local storage holds just that number. This
copy stays on the device. People sharing a browser share the targets,
including across accounts. Clearing site data clears them. The game's
guide remembers which champions have landed an opening combo on this
browser. These reminders stay with the other completed steps in
`loc-settings`. You can reset those steps in Settings.

Your browser also keeps, in its own storage and for itself alone, for each
kind of match whether the next one lets spells light the ground and smooths
edges, for how many matches it has drawn that way, and how many in a row
drew far too slowly, and the rate your screen refreshes at: one line under
`col.quality` (`src/game/quality_memory.ts`), so that a machine too slow
for the effects starts its next match lighter rather than learning it
again. How finely a match was drawn is not kept: every match starts at
your screen's best. It is never sent anywhere; the step the match stands
on is what the seat line above carries.

## What you write in the feedback box

At the end of a match, and in the pause menu, there is a box that asks what
to improve. It is the only place on this site where you write something
that is kept, and it is entirely optional: leaving it alone sends nothing.

What is sent when you press Send (`/api/feedback`,
`src/ui/feedback_box.ts`): the words you typed, at most a thousand
characters, and the shape of the match you wrote them in, which is practice
or online, how many minutes it had run, whether it had a winner, and
whether an account was signed in. No name, no account id, no address. The
line lands in a file on this machine (`feedback.jsonl`) with the time it
arrived, and it is read by the maintainer with `scripts/feedback.mjs`.

So do not put anything in it you would not hand to a stranger: it is a
message to one person, not a private channel, and there is no way to take
it back afterwards. If you want an answer, the Discord is the place.

## Who reads these files

The three files above (the practice scoreboards, the seat lines and the
feedback box) are read on this machine by the maintainer, and by automated
sessions that run here each night and choose what to work on in the game
next. They run on Anthropic's Claude, through its API. They read the same
name-free reports the maintainer reads (`scripts/practice.mjs`,
`scripts/seat_report.mjs`), never the files themselves. The words typed
into the feedback box are first handed to the same model in a separate
call that can do nothing but answer and keeps no transcript, which groups
them into themes with counts; the sessions see only those themes. A call
of the same kind reads the reports again a few days after a change lands,
to say whether it helped. The reports and the words go to that model for
this and to nothing else, and none of it is published.

## What is not counted

No clicks beyond the five events above, no session recordings, no heat
maps, no fingerprinting, no cross-site anything, no profile, no export to
anyone beyond the model named above, and nothing that follows a browser
from one month into the next.

## Logs

The server prints operational lines to its log: matches starting and
ending, errors, and refusals such as a rate limit.

Each night a digest of that log, its errors, restarts and timings with
addresses, emails and Guest names taken out, goes to the same model so a
session can fix what broke, and a deploy keeps a copy of the replaced
server's log on this machine for two weeks so its errors are not lost.

The web server in front of it writes an access log, in the ordinary way
that any web server does: one line per page or API request, holding the
method, the path, the status, your address, the browser and referrer
headers your browser sent, and the routing headers the proxy in front adds
to them. Assets are not logged, so a page load is one line rather than
four hundred. Lines roll off at 20 MiB and about a week, whichever comes
first. An invite link carries its lobby's code in the address (`/?join=`),
so the line for the page it opens holds that code for as long as the line
is kept; the page takes the code off the address at once (`src/main.ts`),
and from then on it travels only in the body of the landing's request and
on the socket, neither of which the access log keeps.

Two things are dropped before a line is written. The cookies, all of them,
because a log that can resume a session is a store of credentials rather
than a log. And the country header the proxy attaches to every request:
this log exists to tell a scanner sweep from an announcement landing, and
where you live is not part of that question.

It exists because a scanner walking a list of admin panels never runs the
page, so the counter above never sees it, and knowing whether a quiet day
was quiet or swept is the difference between fixing the front page and
fixing nothing. Neither log is joined to an account, and neither feeds the
counter.

## Getting your data out, or deleted

The maintainer can locate records across the account or Guest store,
the social database, match history and any active lobby. Open an issue, say hello on
[Discord](https://discord.gg/uURYY5qYJE), or write to the address in
`SECURITY.md` if it is sensitive.

## Self-hosting

If you run your own instance, all of the above describes your server and
your players, not this one. The counter is optional: with
`STATS_WEBSITE_ID` unset the page goes out without its tag and nothing is
counted, and with the `stats` profile off in `.env` the counter is not even
running (`docs/deploy.md`, "The audience counter").
