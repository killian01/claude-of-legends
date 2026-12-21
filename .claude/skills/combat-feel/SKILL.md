---
name: combat-feel
description: Improve or debug how Claude of Legends combat feels to play, including input delay, targeting, hit timing, dodge feedback, champion combos and death clarity. Use for sensations de combat, réactivité, esquives or impacts. For a general connection or frame-rate issue, diagnose the relevant network or rendering path separately.
---

# Claude of Legends combat feel

Start at the repository root. Read the current kit and the closest regression test. The local checkout and the match server may be on different revisions. Check which behavior actually exists before changing it.

## Follow one real action

Identify the player, target, kit rank, mode and input device. Write the expected outcome for a success and its closest failure. For example, an aimed spell can cost mana yet be interrupted before it resolves. Separate these points in the trace.

| Question | Where to check |
| --- | --- |
| Did the press reach the game and what point was released? | `src/game/input.ts`, `touch.ts`, `thumb_cast.ts`, `boot.ts`, `cast_window.ts` |
| Which position did the player see? | `src/net/self_predict.ts`, `client_world.ts` and the tracked body in `src/render/renderer.ts` |
| What did the simulation accept, pay for and resolve? | `src/sim/sim.ts`, `combat/casting.ts`, the champion definition, then the relevant attack, dash, projectile or zone system |
| Which seat was allowed to learn it? | `server/snapshot.ts`, `server/royale_snapshot.ts`, `src/net/combat_notes.ts` and the offline and online paths in `src/main.ts` |
| Which cue won and when? | `src/ui/duel_feedback.ts`, `duel_view.ts`, `hud.ts`, `Renderer.onCombatNotes` and the existing VFX and sound catalog |

A local acknowledgement may be immediate. Make a reward depend on the resolved outcome. An online send can succeed while a server cast fails. The attack note starts a windup that a move can cancel. A pre-existing root, broken shield, overkill, another attack in a batched snapshot or a dead target leaving vision can all mislead an inferred result.

## Design one readable improvement

For a held input, test press, interruption, release and the next fresh press through the real handlers. Cover Stop, Escape, chat, blur, death and a new bout. A pure cooldown test misses a stale release. Use the Node EventTarget setup in `tests/cast_key_interrupt.test.ts` and the browser key rules in `tests/browser_keys.test.ts`.

For two fast casts, deliver the second before the first snapshot, during the confirmed action, then after resolution. Include an unacknowledged order, a rejected cast, an instant follow-up and an intentional recast. Inspect mana, cooldown, pending spell, dash payload and what entered the replay. Check both human command paths in `server/match.ts` and `server/royale_match.ts`. See `tests/cast_overlap.test.ts`. For ally targeting, check the match-specific kit including Solo, Crews and 5v5.

- State the decision the player should make next. Try to make it readable from the motion, aim shape, cooldown or existing button before adding text. Keep a strong result legible when several weaker hits arrive. Include the defender's response.
- Use the live rank's spec and the sim's range, collision and targeting rules. World points on the planet carry y. Use `src/sim/geo.ts` and project into the renderer's local chart only at the rendering boundary.
- Keep gameplay deterministic. Keep presentation effects out of the sim and never spend extra actions, change balance or predict damage to make a cue appear. Match control effects to this hit, the same victim, the current life and the current bout.
- Preserve visibility, player-only information, spectator and replay behavior. Prefer existing notes and pooled effects. Inspect recurring wire cost if adding a field to a snapshot. Check reduced effects, camera comfort and touch controls.
- Reproduce the failure headlessly. Pair it with a success and test the actual seam that failed. Useful starting cases are Ashvyn's long E and W echo, Dain's Q refund and mode-specific W, and Korrath's wall grip, slam and landing. Use `tests/duel_*.test.ts`, `tests/cast_window.test.ts`, `tests/attack_windup.test.ts` or `tests/dash_blocked.test.ts` as appropriate.

On the shared production host never open the map in a browser. Use Node 22+, Vitest with one or two workers, and scene objects without WebGL. Separate what the tests proved from the timing, sound and readability that still need a PC. See `docs/design/combat-feedback.md` for current player scenarios.
