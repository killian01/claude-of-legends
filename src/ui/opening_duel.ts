// The first exchange in Solo Respawn. One strike and a direct Q hit on
// the same champion, in either order. The clock starts on this seat's
// landing, not when the match started. No orders, rewards or extra stats.
import { canFollow } from '../game/cast_window';
import { targetable } from '../game/picking';
import type { HitNote } from '../net/combat_notes';
import type { AbilityDef } from '../sim/combat/casting';
import { dist } from '../sim/geo';
import { CACHE_OPEN_S } from '../sim/royale/types';
import type { Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';
import { followStrike } from './dain_follow';
import { foeTarget } from './royale_foe_arrow';

export const OPENING_S = 30;
export const LINK_S = 6;
// The thumb button can order a chase to this distance from a foe's edge.
export const ATTACK_REACH = 14;
// Local guide flag, cleared with the other steps. Never sent as a command.
export const OPENING_LEARNED = 'solo_combo';
// Kept with the guide so its reset also clears the champion's reminder.
export function championComboStep(id: string): string {
  return `${OPENING_LEARNED}_${id}`;
}

export type DuelInput = 'mouse' | 'right' | 'tap' | 'thumbs';
const FINISH_S = 2.2;
// Only a second attack within the original finish window earns more time.
const FOLLOW_S = 3.6;
type Move = 'strike' | 'q';

// The exchange is a strike and a Q hit. A crack in the ground raises the
// dead and hits nobody, so a kit whose Q is one is not asked for it.
export function teachesOpening(q: AbilityDef): boolean {
  return q.spec.kind !== 'crack';
}
interface Link {
  first: Move;
  at: number;
}
export interface OpeningFrame {
  targetId: number;
  need: Move | 'either' | 'done';
  qReady: boolean;
  through?: boolean;
  // Keep the existing attack on Dain's combo target. No new order.
  follow?: 'hold' | 'E' | 'Q';
  hint: string;
  left: number;
}

type View = Pick<IWorld, 'units' | 'time' | 'isVisible' | 'flightRefused' | 'selfDashEnd'>;
type Fall = { unitId: number; killerId: number; n?: string };

// An alternative during a quiet landing. Use the same three rows and
// the same cache as the blue arrow. The player supplies every order.
export function cacheWords(input: DuelInput, opening: boolean) {
  const find =
    input === 'thumbs'
      ? 'Steer to a cache or tap its arrow'
      : input === 'right'
        ? 'Right-click a glowing cache'
        : input === 'tap'
          ? 'Tap a glowing cache'
          : 'Click a glowing cache';
  return {
    title: 'Gear up at a cache',
    lines: [
      opening ? 'Stay by the cache' : find,
      opening
        ? 'A hit can interrupt you'
        : input === 'thumbs'
          ? 'Look for the blue glow'
          : 'Or use its blue arrow',
      opening ? 'Stand still until it opens' : `Stand still beside it for ${CACHE_OPEN_S}s`,
    ],
  };
}

// Keep the existing landing card's three lines. The two diamonds
// follow actual hits, even when Q lands before the basic attack.
export function openingWords(frame: OpeningFrame) {
  const { need, hint } = frame;
  return {
    title: 'Opening combo',
    lines: [
      need === 'q' || need === 'done' ? 'Basic attack landed' : 'Basic attack',
      need === 'strike' || need === 'done'
        ? 'Q landed'
        : need === 'q' && frame.qReady && frame.through
          ? 'Punch through that foe'
          : 'Hit the same foe with Q',
      openingLine(frame) ?? hint,
    ],
  };
}

export function openingLine(frame: OpeningFrame): string | null {
  if (frame.need === 'either') return null;
  if (frame.need === 'done') return frame.hint;
  return `${frame.hint} · ${Math.max(1, Math.ceil(frame.left))}s`;
}

export function availableFoe(world: View, u: Readonly<Unit>, id: number): boolean {
  const other = world.units.get(id);
  return (
    !!other &&
    other.kind === 'champion' &&
    other.team !== u.team &&
    !other.dead &&
    world.isVisible(u.team, id) &&
    targetable(other, world.time)
  );
}

// The attack button keeps the marked champion even on the first tap.
// A newer explicit attack can precede its snapshot. A drag still aims freely.
export function openingTap(
  world: View,
  u: Readonly<Unit>,
  from: Vec2,
  frame: OpeningFrame | null,
  move: Move,
  reach: number,
  selectedId = u.attackTargetId,
): Readonly<Unit> | null {
  if (!frame || u.dead) return null;
  let id = frame.targetId;
  if (frame.need === 'done') {
    if (!frame.follow || u.attackTargetId !== frame.targetId) return null;
  } else if (move === 'strike' && (frame.need === 'either' || frame.need === 'strike')) {
    if (selectedId !== null && availableFoe(world, u, selectedId)) id = selectedId;
  } else if (frame.need !== move || (move === 'q' && !frame.qReady)) return null;
  const foe = world.units.get(id);
  if (!foe || !availableFoe(world, u, id)) return null;
  // Match nearestEnemy for Attack. The Q hint still checks the aim point.
  if (dist(from, foe.pos) - (move === 'strike' ? foe.radius : 0) > reach) return null;
  return foe;
}

function advice(
  world: View,
  u: Readonly<Unit>,
  foe: Readonly<Unit>,
  need: OpeningFrame['need'],
  input: DuelInput,
) {
  const distance = dist(u.pos, foe.pos);
  const attack =
    input === 'mouse'
      ? 'Click to attack'
      : input === 'right'
        ? 'Right-click to attack'
        : input === 'thumbs'
          ? distance - foe.radius <= ATTACK_REACH
            ? 'Tap Attack'
            : 'Move closer to attack'
          : 'Tap foe to attack';
  const chasing = u.attackTargetId === foe.id;
  const q = u.champion!.abilities.Q;
  const near = distance <= q.castRange;
  const ready = canFollow(u, 'Q', world.time);
  const blocked = near && ready && world.flightRefused?.(u.id, 'Q', foe.pos);
  const qReady = need !== 'strike' && near && ready && !blocked;
  let hint: string;
  if (need === 'strike') hint = chasing ? 'Stay in reach' : attack;
  else if (qReady) {
    if (input === 'tap') hint = 'Tap Q, then the foe';
    else if (input === 'thumbs') hint = need === 'q' ? 'Tap Q now' : 'Slide Q at the foe';
    else hint = 'Hold Q, aim, release';
  } else if (blocked) hint = 'Move past the wall';
  else if (need === 'either' && !chasing) hint = attack;
  else if (!near) hint = 'Get closer for Q';
  else if (u.mana < q.manaCost) hint = 'Low mana';
  else hint = 'Wait for Q';
  return { hint, qReady, through: u.championId === 'dain' };
}

export class OpeningDuel {
  private readonly links = new Map<number, Link>();
  private completedAt: number | null = null;
  private second = false;
  private focus: number | null = null;
  frame: OpeningFrame | null = null;
  connected = false;

  // Returns the target on the single tick earning the combo. The result
  // can outlive a foe only when the public feed credits us with its kill.
  step(
    world: View,
    u: Readonly<Unit>,
    age: number,
    hits: readonly HitNote[],
    falls: readonly Fall[],
    input: DuelInput,
    rival: number | null = null,
  ): number | null {
    if (this.connected && !this.frame && (age >= OPENING_S || this.completedAt !== null))
      return null;
    const time = world.time;
    if (u.dead || age < 0 || !u.champion || falls.some((f) => f.unitId === u.id)) {
      this.clear();
      return null;
    }
    const seen = (id: number) => availableFoe(world, u, id);
    const killed = (id: number) =>
      falls.some((f) => f.unitId === id && f.killerId === u.id && f.n !== undefined);
    if (
      !this.connected &&
      hits.some((h) => h.amount > 0 && (seen(h.targetId) || killed(h.targetId)))
    )
      this.connected = true;
    if (!teachesOpening(u.champion.abilities.Q)) {
      this.clear();
      return null;
    }
    if (this.completedAt !== null || age >= OPENING_S) {
      const frame = this.frame;
      const window = this.second && frame?.follow ? FOLLOW_S : FINISH_S;
      if (this.completedAt === null || time >= this.completedAt + window) this.clear();
      else if (frame?.follow) {
        const id = frame.targetId;
        if (
          falls.some((f) => f.unitId === id) ||
          hits.some((h) => h.targetId === id && h.q && h.amount > 0) ||
          (frame.follow === 'Q' && (u.cooldowns.Q ?? 0) > time)
        ) {
          this.clear();
        } else if (u.attackTargetId !== id || !seen(id)) {
          delete frame.follow;
          frame.hint = 'Combo landed';
          frame.qReady = false;
        } else {
          this.second ||= hits.some((h) => h.targetId === id && !!h.strike && h.amount > 0);
          followStrike(world, u, world.units.get(id)!, frame, input, this.second);
        }
      }
      return null;
    }
    for (const [id, link] of this.links) {
      if (time - link.at > LINK_S || (!seen(id) && !killed(id))) this.links.delete(id);
    }
    let firstHit: number | null = null;
    for (const hit of hits) {
      const id = hit.targetId;
      if (hit.amount <= 0 || (!seen(id) && !killed(id))) continue;
      const move = hit.q ? 'q' : hit.strike ? 'strike' : null;
      if (!move) continue;
      const previous = this.links.get(id);
      if (previous && previous.first !== move) {
        this.completedAt = time;
        this.links.clear();
        this.frame = { targetId: id, need: 'done', qReady: false, hint: 'Combo landed', left: 0 };
        if (u.championId === 'dain' && u.attackTargetId === id && !killed(id) && seen(id))
          followStrike(world, u, world.units.get(id)!, this.frame, input, false);
        return id;
      }
      this.links.set(id, { first: move, at: time });
      firstHit ??= id;
    }
    for (const fall of falls) this.links.delete(fall.unitId);
    // A volley can hit several champions in unit order. Check the original
    // mark only once all its hits have arrived.
    const marked = this.focus !== null && this.links.has(this.focus) ? this.focus : firstHit;
    const held = u.attackTargetId;
    const preferred =
      held !== null && seen(held)
        ? held
        : marked !== null && this.links.has(marked)
          ? marked
          : rival;
    const target = foeTarget(world.units.values(), u, false, seen, preferred);
    this.focus = target?.unitId ?? null;
    if (!target) {
      this.frame = null;
      return null;
    }
    const foe = world.units.get(target.unitId)!;
    const link = this.links.get(foe.id);
    const need = link ? (link.first === 'q' ? 'strike' : 'q') : 'either';
    const left = Math.min(OPENING_S - age, link ? link.at + LINK_S - time : LINK_S);
    this.frame = { targetId: foe.id, need, left, ...advice(world, u, foe, need, input) };
    return null;
  }

  private clear() {
    this.links.clear();
    this.frame = null;
    this.focus = null;
  }
}
