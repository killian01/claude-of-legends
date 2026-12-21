// On a held target Dain can spend E before the next swing. A second
// confirmed strike makes the jab worth offering once more, with or
// without the buff. Neither step issues an order.
import { canFollow } from '../game/cast_window';
import { dist } from '../sim/geo';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';
import { LOW_HEALTH } from './first_steps';
import type { DuelInput, OpeningFrame } from './opening_duel';

export function followStrike(
  world: Pick<IWorld, 'time' | 'flightRefused' | 'selfDashEnd'>,
  u: Readonly<Unit>,
  foe: Readonly<Unit>,
  frame: OpeningFrame,
  input: DuelInput,
  second: boolean,
) {
  frame.follow = 'hold';
  frame.hint = 'Combo landed';
  frame.qReady = false;
  if (u.activeDash || (world.selfDashEnd ?? 0) > world.time || u.hp < LOW_HEALTH * u.maxHp) return;
  const reach = dist(u.pos, foe.pos);
  if (second) {
    if (
      !canFollow(u, 'Q', world.time) ||
      reach > u.champion!.abilities.Q.castRange ||
      world.flightRefused?.(u.id, 'Q', foe.pos)
    )
      return;
    frame.follow = 'Q';
    frame.qReady = true;
    frame.hint =
      input === 'tap' ? 'Tap Q, then the foe' : input === 'thumbs' ? 'Tap Q again' : 'Aim Q again';
    return;
  }
  // E lasts three seconds. Wait for the same edge-to-edge range as an
  // attack instead of spending the buff during a chase.
  if (reach - u.radius - foe.radius > u.stats.attackRange || !canFollow(u, 'E', world.time)) return;
  frame.follow = 'E';
  frame.hint =
    input === 'tap'
      ? 'Tap E, then tap ground'
      : input === 'thumbs'
        ? 'Tap E · Boost next hit'
        : 'E · Boost next hit';
}
