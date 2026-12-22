// What a Thornfray's game tells as it happens (docs/design/thornfray.md,
// Every score is told): the own takedown ("+1"), a point taken or lost, the
// lead changing, a new hunter, thirty seconds left. FrayWatch reads the
// round's state a tick at a time and answers what is new; FrayLines keeps
// them to one line at a time, the pressing ones first, and lets go of one
// that waited too long to be news. The last five seconds are counted by the
// screen itself (ui/fray_screen.ts). Pure; ui/fray_hud.ts draws and plays.

import type { SfxName } from '../game/sfx';
import { HUNTER } from '../sim/content/bouts/hunter';
import type { FrayGoal, FrayTone } from './fray_goals';

export interface FrayTold {
  text: string;
  // What it is worth, in small under it; null for a line that says it all.
  sub: string | null;
  // Said large: something won, a new role of the viewer's own, a danger.
  big: boolean;
  // The champion it names, which the line stands clear of.
  about: number | null;
  tone: FrayTone;
  sfx: SfxName | null;
  gain: number;
  // How long it stays up, seconds; or until when, for one that stands while
  // something is on its way.
  holdS: number;
  until?: number;
  // Who hunts and what to do about it: the next such line takes its place.
  role?: true;
  // The higher goes first when two wait.
  rank: number;
}

// A round as the watch reads it.
export interface FrayTick {
  // Seconds on the round's clock, and how many are left.
  time: number;
  left: number;
  // The viewer's own count, null where a takedown is no point.
  own: number | null;
  // Blue's and red's numbers, null where the round has none.
  mine: number | null;
  theirs: number | null;
  // Red's name, null where red is the other side.
  rival: string | null;
  // How far apart the two must be for the lead to be told, their numbers
  // rising a point at a time where every second counts.
  leadBy: number;
  // The ground's edge is closing in.
  closing: boolean;
  goals: readonly FrayGoal[];
  // The giant's name, null when the round has none; `coming`, when it starts
  // to hunt, while it is only named.
  hunter: { unitId: number; name: string; coming?: number | null } | null;
  // The giant is after the viewer.
  chased?: boolean;
  selfId: number;
}

const HOLD_S = 1.8;
const PLUS_S = 1.1;
const HELP_S = 1.5;
const RUN_S = 1.2;
// Two changes of the lead closer than this are one see-saw: the second is
// told when it lasted.
export const LEAD_QUIET_S = 8;
export const LEFT_S = 30;

const told = (
  text: string,
  tone: FrayTone,
  sfx: SfxName | null,
  rank: number,
  holdS = HOLD_S,
  gain = 1,
  more: Partial<Pick<FrayTold, 'sub' | 'big' | 'about' | 'until' | 'role'>> = {},
): FrayTold => ({
  text,
  sub: null,
  big: text.startsWith('+'),
  about: null,
  ...more,
  tone,
  sfx,
  gain,
  holdS,
  rank,
});

// What the role is worth, to who has it and to the rest: said each time it
// passes, so nobody has to know the rules.
const { caught, felled } = HUNTER.points;
export const HUNTER_SUB = `Catch them: +${caught} each`;
export const HUNTED_SUB = `Bring it down: +${felled}`;
// While the first hunter is only named, and each time it comes for the
// viewer.
export const RUN = 'Run';
// How many times a round the seven are told what the giant is worth.
export const WORTH_TIMES = 2;
// A chase lost for less than this goes on: it is not said again.
export const CHASE_GAP_S = 3;
const HUNTER_S = 2.6;

// The own takedown where it is no point: what it did.
export function downLine(name: string): FrayTold {
  return told(`${name} is down`, 'mine', null, 1, 1.4);
}

export class FrayWatch {
  private own: number | null = null;
  private readonly holders = new Map<string, FrayTone>();
  private hunter: number | null = null;
  private chasedAt = Number.NEGATIVE_INFINITY;
  private coming = false;
  private worth = 0;
  // Who the last line said was ahead: 1 the viewer, -1 the rival, 0 nobody.
  private lead = 0;
  private leadAt = Number.NEGATIVE_INFINITY;
  private saidLeft = false;
  private closing = false;
  private left: number | null = null;

  step(t: FrayTick): FrayTold[] {
    const out: FrayTold[] = [];
    const gain = this.own !== null && t.own !== null ? Math.max(0, t.own - this.own) : 0;
    this.own = t.own;
    // The hunter fell: what the viewer has of it is said with it.
    const passed = this.hunter !== null && t.hunter?.unitId !== this.hunter;
    const mine = passed && t.hunter?.unitId === t.selfId;
    if (gain > 0 && !mine) {
      // The takedown's own sound is played with the death that made it. The
      // role may go to another than who struck last.
      const helped = passed && this.hunter !== t.selfId && gain < felled;
      const line = helped ? `+${gain} for your help` : `+${gain}`;
      out.push(told(line, 'mine', null, passed ? 7 : 5, helped ? HELP_S : PLUS_S));
    }
    for (const g of t.goals) {
      if (g.kind !== 'point') continue;
      const was = this.holders.get(g.key);
      this.holders.set(g.key, g.tone);
      if (was === undefined || was === g.tone) continue;
      if (g.tone === 'mine') out.push(told(`We took ${g.word}`, 'mine', 'objective_won', 4));
      else if (g.tone === 'theirs')
        out.push(told(`They took ${g.word}`, 'theirs', 'objective_lost', 4));
      else if (was === 'mine') out.push(told(`We lost ${g.word}`, 'theirs', 'objective_lost', 4));
    }
    if (t.hunter && t.hunter.unitId !== this.hunter) {
      const first = this.hunter === null;
      const was = this.hunter === t.selfId;
      this.hunter = t.hunter.unitId;
      const until = t.hunter.coming != null ? { until: t.hunter.coming } : {};
      if (t.hunter.unitId === t.selfId) {
        const won = gain > 0 ? `+${gain} ` : '';
        const more = { sub: HUNTER_SUB, big: true, role: true as const, ...until };
        out.push(told(`${won}You are the hunter`, 'mine', 'objective_won', 6, HUNTER_S, 1, more));
      } else {
        const sfx = was ? 'objective_lost' : first ? null : 'gong';
        const sub = t.hunter.coming != null ? RUN : HUNTED_SUB;
        const more = { sub, about: t.hunter.unitId, role: true as const, ...until };
        out.push(told(`${t.hunter.name} is the hunter`, 'theirs', sfx, 6, HUNTER_S, 1, more));
      }
    }
    // It hunts now: what bringing it down is worth, the first times.
    const coming = t.hunter?.coming != null;
    const starts = this.coming && !coming && t.hunter && t.hunter.unitId !== t.selfId;
    if (starts && this.worth < WORTH_TIMES) {
      this.worth++;
      const more = { about: t.hunter?.unitId ?? null, role: true as const };
      out.push(told(HUNTED_SUB, 'none', null, 4, HOLD_S, 1, more));
    }
    this.coming = coming;
    if (t.chased && t.time - this.chasedAt > CHASE_GAP_S) {
      out.push(told(RUN, 'theirs', null, 6, RUN_S, 1, { big: true, role: true }));
    }
    if (t.chased) this.chasedAt = t.time;
    if (t.closing && !this.closing) out.push(told('The ring is closing', 'none', 'gong', 4));
    this.closing = t.closing;
    const lead = this.leadLine(t);
    if (lead) out.push(lead);
    if (!this.saidLeft && this.left !== null && this.left > LEFT_S && t.left <= LEFT_S) {
      this.saidLeft = true;
      out.push(told(`${LEFT_S} seconds left`, 'none', 'chime', 3));
    }
    this.left = t.left;
    return out;
  }

  private leadLine(t: FrayTick): FrayTold | null {
    if (t.mine === null || t.theirs === null) return null;
    const apart = t.mine - t.theirs;
    const now = Math.abs(apart) < t.leadBy ? 0 : Math.sign(apart);
    if (now === 0 || now === this.lead || t.time - this.leadAt < LEAD_QUIET_S) return null;
    this.lead = now;
    this.leadAt = t.time;
    return now > 0
      ? told(t.rival === null ? 'We lead' : 'You lead', 'mine', 'objective_won', 2, HOLD_S, 0.6)
      : told(
          `${t.rival ?? 'They'} ${t.rival ? 'leads' : 'lead'}`,
          'theirs',
          'objective_lost',
          2,
          HOLD_S,
          0.6,
        );
  }
}

// A line that waited this long is no longer news.
export const STALE_S = 4;

// One line at a time.
export class FrayLines {
  private waiting: { line: FrayTold; at: number }[] = [];
  private up: { line: FrayTold; until: number } | null = null;

  say(lines: readonly FrayTold[], now: number): void {
    if (lines.some((l) => l.role)) {
      // The role passed on, or its hunter comes: what was said of it is over.
      this.waiting = this.waiting.filter((w) => !w.line.role);
      if (this.up?.line.role) this.up = null;
    }
    for (const line of lines) this.waiting.push({ line, at: now });
  }

  // The line up now. `held` while something else has the line's place (the
  // way back inside, the wait of a fall): nothing new comes up meanwhile,
  // and what gets old goes unsaid.
  at(now: number, held = false): FrayTold | null {
    if (this.up && now >= this.up.until) this.up = null;
    this.waiting = this.waiting.filter(
      (w) => now - w.at <= STALE_S && (w.line.until === undefined || w.line.until > now),
    );
    if (held) return null;
    if (!this.up && this.waiting.length > 0) {
      let best = 0;
      for (let i = 1; i < this.waiting.length; i++) {
        if (this.waiting[i]!.line.rank > this.waiting[best]!.line.rank) best = i;
      }
      const [next] = this.waiting.splice(best, 1);
      if (next) this.up = { line: next.line, until: next.line.until ?? now + next.line.holdS };
    }
    return this.up?.line ?? null;
  }

  clear(): void {
    this.waiting = [];
    this.up = null;
  }
}
