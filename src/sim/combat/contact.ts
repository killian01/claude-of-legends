// Private combat feedback. Read the effects that actually resolved, including
// the branches the live kit picked. No new targeting or damage decisions.
import { dist, segmentDist } from '../geo';
import type { CombatCtx } from '../sim_context';
import type { Vec2 } from '../types';
import type { Unit } from '../unit';
import { isUntargetable } from './status';

export type Contact =
  | 'longShot'
  | 'pin'
  | 'slow'
  | 'twin'
  | 'volley'
  | 'jab'
  | 'hotJab'
  | 'reset'
  | 'heat'
  | 'center'
  | 'rim'
  | 'crush'
  | 'grip'
  | 'lift'
  | 'slam'
  | 'bash'
  | 'missQ'
  | 'missE'
  | 'missR'
  | 'dodge'
  | 'guard'
  | 'revenge'
  | 'block';

export interface ContactEvent {
  type: 'contact';
  unitId: number;
  targetId: number;
  cue: Contact;
}

export function contact(ctx: CombatCtx, unitId: number, targetId: number, cue: Contact): void {
  ctx.events.push({ type: 'contact', unitId, targetId, cue });
}

export function duelTarget(target: Unit): boolean {
  return target.kind === 'champion' || target.kind === 'post';
}

// Only a status added by THIS impact counts. Another champion's root or
// stun should never turn a glancing blow into a perfect one.
export function lastControl(target: Unit) {
  for (let i = target.statuses.length - 1; i >= 0; i--) {
    const s = target.statuses[i];
    if (s?.kind === 'stun' || s?.kind === 'root' || s?.kind === 'airborne') return s;
  }
  return undefined;
}

export function spellContact(
  ctx: CombatCtx,
  tag: string | null,
  sourceId: number,
  target: Unit,
  before?: ReturnType<typeof lastControl>,
): void {
  if (!duelTarget(target) || isUntargetable(target, ctx.time)) return;
  const after = lastControl(target);
  const applied = before === after ? undefined : after?.kind;
  let cue: Contact;
  switch (tag) {
    case 'ashvyn_E':
      cue = applied === 'root' ? 'pin' : 'slow';
      break;
    case 'korrath_E':
      cue = applied === 'stun' ? 'crush' : 'grip';
      break;
    case 'korrath_R':
      cue = applied === 'airborne' ? 'lift' : 'slam';
      break;
    case 'dain_R':
      cue = applied === 'stun' ? 'center' : 'rim';
      break;
    case 'korrath_Q':
      cue = 'bash';
      break;
    case 'ashvyn_Q':
      cue = 'volley';
      break;
    default:
      return;
  }
  contact(ctx, sourceId, target.id, cue);
}

// At launch, remember who would be struck standing still. Only an
// unobstructed shot that flew its full line can count as a dodge.
export function inLine(
  ctx: CombatCtx,
  caster: Unit,
  from: Vec2,
  to: Vec2,
  radius: number,
): number[] {
  const ids: number[] = [];
  for (const u of ctx.units.values()) {
    if (
      u.kind !== 'champion' ||
      u.team === caster.team ||
      u.dead ||
      ctx.dead.has(u.id) ||
      isUntargetable(u, ctx.time)
    )
      continue;
    if (segmentDist(u.pos, from, to).d <= radius + u.radius) ids.push(u.id);
  }
  return ids;
}

export function dodged(
  ctx: CombatCtx,
  ids: Iterable<number>,
  sourceId: number,
  from: Vec2,
  to: Vec2,
  radius: number,
): void {
  for (const id of ids) {
    const u = ctx.units.get(id);
    if (!u || u.dead || ctx.dead.has(id) || isUntargetable(u, ctx.time)) continue;
    const d = from === to ? dist(u.pos, to) : segmentDist(u.pos, from, to).d;
    if (d > radius + u.radius) contact(ctx, id, sourceId, 'dodge');
  }
}
