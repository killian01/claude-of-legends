// Give a lone newcomer time to line up a first attack. A healthy house
// bot with no other fight keeps its distance, then steps to the side at
// intervals. Only a long Grace in sight qualifies. No remembered position
// or path to an unseen player.
import { CALL_HP } from '../../content/bots/royale_skills';
import { dirTo, dist, rotate, type Vec3 } from '../../geo';
import type { Action } from '../../policy';
import { ARRIVAL_GRACE_MAX_S, ARRIVAL_GRACE_S } from '../grace';
import { along } from '../layout';
import { p3, type Sense } from './sense';
import { beatDusk, moveTo, safeGround } from './travel';

const WATCH_S = 8;
// Within the original landing band. Keeping outside a gentle bot's
// usual chase reach gives someone walking away a head start.
const STANDOFF_M = 9.5;
const REACH_M = 12;

export function faceArrival(sense: Sense): Action | null {
  const { r, s, obs, enemies } = sense;
  if (
    !r.graced ||
    r.variant !== 'respawn' ||
    r.anchor !== undefined ||
    r.bout ||
    enemies.length !== 1 ||
    r.arriving ||
    r.opening ||
    sense.struck ||
    s.hpFrac < CALL_HP ||
    (s.attackSwingUntil != null && s.attackSwingUntil > obs.time)
  )
    return null;

  const enemy = enemies[0]!;
  const grace = r.graced.find((g) => g.id === enemy.id);
  if (!grace) return null;
  const left = grace.until - obs.time;
  // A normal return has at most three seconds of Grace. Leave a long
  // arrival alone as well once the first eight seconds have elapsed.
  if (left <= ARRIVAL_GRACE_S || left <= ARRIVAL_GRACE_MAX_S - WATCH_S) return null;
  const foe = p3(enemy);
  if (dist(foe, sense.me) > REACH_M || beatDusk(sense)) return null;
  const radial = dirTo(foe, sense.me);
  if (!radial) return null;
  // Settle for two seconds before the first sidestep. During a half
  // second out of every two the bot aims about three metres to the side.
  const step = left < ARRIVAL_GRACE_MAX_S - 2 && left % 2 < 0.5;
  const heading = step ? rotate(radial, 0.31, foe) : radial;
  const at = along(foe, heading as Vec3, STANDOFF_M, sense.layout.radius);
  return safeGround(sense, at) ? moveTo(sense, at) : null;
}
