---
name: game-design
description: Evaluate or design tactical decisions, champion identity, counterplay, learning and replay value in Claude of Legends. Use for game design, plaisir de jeu, progression or envie de relancer. Distinguish a request for design advice from an implementation request.
---

# Claude of Legends game design

## Find the decision worth repeating

Start from one situation a player can describe after a loss or a win. Identify the mode, how many humans it actually needs, the player's available kit at that moment and what a returning player could try differently. If the audience is sparse, check whether a lone newcomer can experience the proposed payoff with house bots or in practice.

Read the relevant part of `docs/design/game-definition.md`, `docs/design/roster.md` or `docs/design/thornfray.md`. Verify the promise against `src/sim/content/champions/`, `src/sim/stats.ts`, the mode rules and the first actions available in `src/ui/first_steps.ts`. Check the real starting rank, resource costs, control scheme and whether the opponent is a bot. A successful level-six demonstration says little about an opening with one learned ability.

Trace a fresh browser from `src/ui/landing_preview/modes.ts` through the actual selection and spawn. For Battle Royale check `FIRST_ROYALE_CHAMPION` in `src/ui/royale_pick_rules.ts`, `src/ui/royale_pick.ts` and `src/ui/royale_steps.ts`. Check drop-in, Solo and Crews independently. Landing grants Q, W and E. A new lane champion may still need to spend the first skill point. Check Practice access against the collection and rotation in `src/main.ts` and `server/laurels.ts`. Test with a fresh account and without a remembered pick.

Check existing mechanics before proposing more. Look for Burr in Respawn, the current bout in Thornfray and the feedback already in `src/ui/duel_feedback.ts`. Use `docs/design/combat-feedback.md` for starting scenarios. For balance, compare the same seeds, stages, roles and opponents in `scripts/royale_duel.ts`. Report unresolved fights and median duration alongside wins. A bot can waste resources pressing a new ability. Inspect its policy before tuning champion stats.

For a new mechanic or a significant redesign, compare plausible options against the same questions. A small bug fix may need only a counterexample.

- **Recognition.** What will an uncoached player notice before acting? What will be visible on a phone?
- **Agency.** What two viable choices create a trade-off? If the suggested action is always correct, check whether a timing, spacing or targeting choice is missing.
- **Counterplay.** What can the opponent perceive and do in time? Check both the failed and successful attempt at realistic latency.
- **Mastery.** What useful adjustment can the player name after a failure? What changes on a second attempt with the same champion?
- **Cost.** Check solo, team and battle royale rules as applicable, bot decisions, balance, performance and onboarding cost. Avoid splitting a sparse queue without a reason.

A useful combat design test is whether Ashvyn can choose between a safe position and spending W for a double shot, whether Dain can risk a pass-through punch for the refund, and whether Korrath can set up terrain that the opponent has time to leave. Verify the current definitions before relying on these examples.

## Deliver the smallest complete experiment

For advice, recommend an option, state the strongest reason it might fail, and describe a concrete first and second attempt. For authorized implementation, follow the decision through input, the authoritative result, feedback and a regression test. Retain the existing combat numbers unless changing them is part of the task. Recheck for a dominant strategy or an unanswerable combo after changes.

Choose an observable signal and a failure criterion before testing. For example, record how often a newcomer deliberately changes aim on the next shot, alongside actual hits and mistaken explanations. Voluntary re-entry, next-day play and simultaneous human opponents are separate questions. Mark predictions as such. Avoid claiming retention gains from bot wins or unit tests.

On the shared Claude of Legends server, use headless checks only. The map is played on a PC.
