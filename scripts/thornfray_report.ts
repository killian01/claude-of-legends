// What a Thornfray of house bots looks like (ADR 0035;
// docs/design/thornfray.md): plays whole matches of a game headless on the
// shipped Wanderseed, each built the way the server builds one nobody
// joined, and prints per game:
// - a match's length (the countdowns, the rounds, their results) and a
//   round's, from its landing to the tick that decides it;
// - what decided the rounds: the count that ends it, one champion standing,
//   its clock, or the report's own cap;
// - the first fall, the takedowns, the falls to the burn alone, the margin
//   (the first seat's count over the second's);
// - the mean place and the wins of each bot skill, and the stand-in's;
// - of the seconds a bot had an enemy in its sight within ENGAGE_M, the
//   share it spent fighting (it dealt a champion damage in the last
//   ENGAGED_S), royale_report.ts's yardstick;
// - what the bots decided (the brain's labels, through decide's trace) and
//   the cost of a tick.
//
//   node scripts/thornfray_report.mjs [--game <id>] [--seeds 12] [--from 1]
//     [--standin] [--slow] [--plain] [--dump out.json] [--merge a.json,b.json] [--quiet]
//
// --game <id> plays one game, released or not; without it, every released
// one. --standin seats seat 0 with no bot and no person behind it: a seat
// that gives no order. --slow plays every hunter of The Hunt as a slow person
// would (thornfray_slow_hunter.ts). --plain plays the games with nobody made
// stronger by a takedown, to measure what that changes. --dump writes what was played, and
// --merge prints the summary of dumps written before (a run split over
// several processes, each its own --from and --seeds). Bundled and run by
// scripts/thornfray_report.mjs; what it plays and the figures it prints are
// scripts/thornfray_measure.ts.

import { readFileSync, writeFileSync } from 'node:fs';
import { planet } from '../server/planet';
import { royaleFactory } from '../server/royale_build';
import {
  type Dump,
  formatSummary,
  gamesOf,
  kindsOf,
  type MatchRow,
  matchLine,
  mergeDumps,
  playMatch,
  readArgs,
  roundLine,
} from './thornfray_measure';

function main(): void {
  const args = readArgs(process.argv.slice(2));
  if (args.merge.length > 0) {
    const dumps = args.merge.map((f) => JSON.parse(readFileSync(f, 'utf8')) as Dump);
    console.log(formatSummary(mergeDumps(dumps)));
    return;
  }
  const factory = royaleFactory(planet, kindsOf(args.plain));
  const matches: MatchRow[] = [];
  for (const game of gamesOf(args.game)) {
    for (let seed = args.from; seed < args.from + args.seeds; seed++) {
      const m = playMatch(
        seed,
        game,
        factory,
        args.standin ? 0 : null,
        (row) => {
          if (!args.quiet) console.log(roundLine(row));
        },
        args.slow,
        kindsOf(args.plain),
      );
      matches.push(m);
      console.log(matchLine(m));
    }
  }
  const dump: Dump = { matches };
  if (args.dump !== '') writeFileSync(args.dump, JSON.stringify(dump));
  console.log(`\n${formatSummary(dump)}`);
}

main();
