// The server decides what struck. The HUD only joins results from one
// target and one life, never two enemies caught in the same crowd.
import { type CaughtBy, type CombatNote, DAMAGE_TYPES } from '../net/combat_notes';
import type { Contact } from '../sim/combat/contact';
import type { ChipFace } from './chip_text';

export type CueStyle = 'miss' | 'hit' | 'skill' | 'combo' | 'escape' | 'kill';
export interface DuelCall {
  text: string;
  style: CueStyle;
  targetId: number;
  follow?: 'W' | 'Q';
  lesson?: true;
}
const PRIORITY: Record<CueStyle, number> = {
  miss: 0,
  hit: 1,
  skill: 2,
  escape: 3,
  combo: 4,
  kill: 5,
};
const LABELS: Record<Contact, [string, CueStyle]> = {
  longShot: ['Q · Long shot bonus', 'skill'],
  pin: ['E · Pinned', 'skill'],
  slow: ['E · Slowed', 'hit'],
  twin: ['Twinshot', 'skill'],
  volley: ['Q · Volley', 'hit'],
  jab: ['Q · Half cooldown back', 'skill'],
  hotJab: ['Hot Jab · Half cooldown back', 'combo'],
  reset: ['Q · Reset', 'combo'],
  heat: ['Heat · +25%', 'skill'],
  center: ['R · Direct hit', 'combo'],
  rim: ['R · Slowed', 'hit'],
  crush: ['E · Wall stun', 'skill'],
  grip: ['E · Pulled', 'hit'],
  lift: ['R · Airborne', 'combo'],
  slam: ['R · Slowed', 'hit'],
  bash: ['Q · Shield Slam', 'hit'],
  missQ: ['Q · Miss', 'miss'],
  missE: ['E · Miss', 'miss'],
  missR: ['R · Miss', 'miss'],
  dodge: ['Dodged', 'escape'],
  guard: ['W · Damage blocked', 'skill'],
  revenge: ['Revenge · 2× score', 'combo'],
  block: ['Shielded', 'hit'],
};

// Teach each glancing result once per match. A better play can still
// replace it immediately, even during the first explanation.
const LESSON: Partial<Record<Contact, string>> = {
  slow: 'Slowed · Long shots pin',
  grip: 'Pulled · Grip near a wall to stun',
  rim: 'Slowed · The center stuns',
  slam: 'Slowed · The center knocks up',
};

export function meter(champion: string | null, stacks: number): ChipFace | null {
  if (champion === 'ashvyn')
    return {
      glyph: 'Twinshot',
      sub: stacks >= 2 ? 'Ready' : `${stacks}/2`,
      tip: "Two hits or Hunter's Step prime a double shot on your next attack.",
    };
  if (champion === 'dain')
    return {
      glyph: 'Heat',
      sub: stacks >= 4 ? 'Ready' : `${stacks}/4`,
      tip: 'At full Heat your next damaging ability deals 25% more damage.',
    };
  return null;
}

type Hurt = Extract<CombatNote, { e: 'hurt' }>;
const COUNTERPLAY: Record<CaughtBy, string> = {
  pin: 'Sidestep the long arrow to avoid the root.',
  crush: 'Stay clear of walls to avoid the grip stun.',
  center: 'Leave the center of Emberfall before it bursts.',
  lift: 'Move off the center of Earthbreak to avoid the knockup.',
};
export const RECAP_S = 6;
export class DuelFeedback {
  private readonly taught = new Set<Contact>();
  private setup: { target: number; cue: 'pin' | 'crush'; at: number } | null = null;
  private hits: { at: number; damage: Hurt }[] = [];
  private holdUntil = 0;
  private priority = -1;
  private last = -Infinity;
  private dead = false;
  recap = '';

  reset(): void {
    this.taught.clear();
    this.clearLife();
  }

  private clearLife(): void {
    this.setup = null;
    this.hits.length = 0;
    this.recap = '';
    this.holdUntil = 0;
    this.priority = -1;
    this.last = -Infinity;
    this.dead = false;
  }

  private breakdown(): string {
    if (!this.hits.length) return '';
    const totals = { physical: 0, magic: 0, true: 0 };
    let tip = '';
    for (const { at, damage } of this.hits) {
      for (const kind of DAMAGE_TYPES) totals[kind] += damage[kind];
      if (damage.caught && this.last - at <= 2.5) tip = COUNTERPLAY[damage.caught];
    }
    const parts = DAMAGE_TYPES.filter((k) => Math.round(totals[k]) > 0).map(
      (k) => `${Math.round(totals[k])} ${k}`,
    );
    return parts.length
      ? `Last ${RECAP_S}s  ·  ${parts.join('  /  ')}${tip ? `\n${tip}` : ''}`
      : '';
  }

  step(
    time: number,
    dead: boolean,
    notes: readonly CombatNote[],
    kill: number | null,
    opening: number | null = null,
  ): DuelCall | null {
    if (time < this.last) this.reset();
    else if (this.dead && !dead) this.clearLife();
    this.last = time;
    if (this.dead) return null;
    while (this.hits[0] && time - this.hits[0].at > RECAP_S) this.hits.shift();
    if (this.setup && time - this.setup.at > 2.5) this.setup = null;
    let best: DuelCall | null = null;
    let chosen: Contact | null = null;
    let power = -1;
    for (const note of notes) {
      if (note.e === 'hurt') {
        this.hits.push({ at: time, damage: note });
        continue;
      }
      const { cue, targetId } = note;
      let [text, style] = LABELS[cue];
      if (cue === 'pin' || cue === 'crush') this.setup = { target: targetId, cue, at: time };
      if (this.setup?.target === targetId) {
        if (cue === 'twin' && this.setup.cue === 'pin') {
          text = 'Pin + Twinshot';
          style = 'combo';
          this.setup = null;
        } else if (cue === 'bash' && this.setup.cue === 'crush') {
          text = 'Wall stun + Slam';
          style = 'combo';
          this.setup = null;
        }
      }
      if (PRIORITY[style] > power || (PRIORITY[style] === power && targetId === kill)) {
        best = { text, style, targetId };
        chosen = cue;
        power = PRIORITY[style];
      }
    }
    if (dead) {
      this.dead = true;
      this.recap = this.breakdown();
      return null;
    }
    // Let the same priority and hold clock protect the opening as any
    // other combo. A kit-specific combo or a follow-up takes precedence.
    if (opening !== null && power < PRIORITY.combo && chosen !== 'pin' && chosen !== 'crush') {
      best = { style: 'combo', targetId: opening, text: 'Opening combo · Attack + Q' };
      power = PRIORITY.combo;
      chosen = null;
    }
    if (kill !== null) {
      // The announcer already says who fell. A short confirmation keeps
      // the earned follow-up or reset visible through the kill.
      let text = best?.style === 'combo' && best.targetId === kill ? best.text : 'Takedown';
      if (notes.some((n) => n.e === 'contact' && n.targetId === kill && n.cue === 'revenge')) {
        const reset = notes.some(
          (n) => n.e === 'contact' && n.targetId === kill && n.cue === 'reset',
        );
        text = reset ? 'Revenge · 2× score + Q reset' : LABELS.revenge[0];
      }
      best = { text, style: 'kill', targetId: kill };
      power = PRIORITY.kill;
    }
    if (!best || (time < this.holdUntil && power <= this.priority && kill === null)) return null;
    if (chosen && kill === null) {
      if (chosen === 'pin') best.follow = 'W';
      if (chosen === 'crush') best.follow = 'Q';
      const lesson = LESSON[chosen];
      if (lesson && !this.taught.has(chosen)) {
        this.taught.add(chosen);
        best.text = lesson;
        best.lesson = true;
      }
    }
    this.holdUntil = time + (power >= PRIORITY.skill ? 0.54 : 0.22);
    this.priority = power;
    return best;
  }
}
