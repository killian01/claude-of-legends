// How fast one person, and one place, may write in the Commons
// (CONTEXT.md). A place is an internet connection, keyed as the private
// lobby's budgets are (server/code_guess.ts budgetKey): it bounds together
// the Guests who come from it, and the accounts that never finished a
// match, since a browser can come back as a new one at will. All of it
// lives in this process's memory and is written nowhere. Pure and
// clock-free: the caller passes the time.

import { foldLine } from './commons_words';

export interface Rate {
  gapMs: number;
  perMinute: number;
  perHour: number;
}
const MINUTE = 60_000;
const HOUR = 3_600_000;

export const WRITER_RATE: Rate = { gapMs: 4000, perMinute: 8, perHour: 40 };
// A Guest who never finished a match: half of it.
export const NEWCOMER_RATE: Rate = { gapMs: 8000, perMinute: 4, perHour: 20 };
// Every Guest of one connection together, and everyone of it who never
// finished a match, a new account too.
export const PLACE_RATE: Rate = { gapMs: 0, perMinute: 16, perHour: 80 };
export const NEWCOMERS_PLACE_RATE: Rate = { gapMs: 0, perMinute: 8, perHour: 40 };
// How long the same words from the same writer, or from the Guests and the
// newcomers of one connection, count as said twice.
export const SAME_WORDS_MS = HOUR;
// From one connection, only words too many to be said twice by chance: two
// people of one house may both say hello.
const BY_CHANCE = 12;

export interface Writer {
  id: number;
  guest: boolean;
  // Never finished a match.
  newcomer: boolean;
  // The connection's key.
  place: string;
}

export class CommonsPace {
  private readonly wrote = new Map<string, number[]>();
  private readonly said = new Map<string, { fold: string; at: number }>();
  // Connections somebody muted wrote from, until when their newcomers wait.
  private readonly quiet = new Map<string, number>();

  private rates(w: Writer): [string, Rate][] {
    const rates: [string, Rate][] = [
      [`w${w.id}`, w.guest && w.newcomer ? NEWCOMER_RATE : WRITER_RATE],
    ];
    if (w.guest) rates.push([`p${w.place}`, PLACE_RATE]);
    if (w.newcomer) rates.push([`n${w.place}`, NEWCOMERS_PLACE_RATE]);
    return rates;
  }

  // Milliseconds this writer has to wait before the next message; 0 for none.
  waitMs(w: Writer, now: number): number {
    let wait = w.newcomer ? Math.max(0, (this.quiet.get(w.place) ?? 0) - now) : 0;
    for (const [key, rate] of this.rates(w)) {
      const at = this.wrote.get(key) ?? [];
      const last = at.at(-1);
      if (last !== undefined) wait = Math.max(wait, last + rate.gapMs - now);
      // The oldest of the last n leaves its window before the next one fits.
      const minute = at.at(-rate.perMinute);
      if (minute !== undefined) wait = Math.max(wait, minute + MINUTE - now);
      const hour = at.at(-rate.perHour);
      if (hour !== undefined) wait = Math.max(wait, hour + HOUR - now);
    }
    return wait;
  }

  private voices(w: Writer): string[] {
    return w.guest || w.newcomer ? [`w${w.id}`, `p${w.place}`] : [`w${w.id}`];
  }

  // Whether these are the writer's last words again, or the last ones of
  // the Guests and newcomers of the same connection.
  repeats(w: Writer, text: string, now: number): boolean {
    const fold = foldLine(text);
    return this.voices(w).some((key) => {
      if (key.startsWith('p') && [...fold].length <= BY_CHANCE) return false;
      const last = this.said.get(key);
      return !!last && last.fold === fold && now - last.at < SAME_WORDS_MS;
    });
  }

  // A message went through. text: its words, none for a call to play.
  note(w: Writer, text: string | null, now: number): void {
    for (const [key] of this.rates(w)) {
      const at = (this.wrote.get(key) ?? []).filter((t) => now - t < HOUR);
      at.push(now);
      this.wrote.set(key, at);
    }
    if (text === null) return;
    const said = { fold: foldLine(text), at: now };
    for (const key of this.voices(w)) this.said.set(key, said);
  }

  // Someone was muted: the newcomers of the connection they wrote from wait
  // too, or a cleared cookie would lift it.
  quieten(place: string, until: number): void {
    this.quiet.set(place, Math.max(until, this.quiet.get(place) ?? 0));
  }

  // The Guest became an account (server/social.ts claim).
  claim(guest: number, account: number): void {
    const wrote = this.wrote.get(`w${guest}`);
    if (wrote) this.wrote.set(`w${account}`, wrote);
    const said = this.said.get(`w${guest}`);
    if (said) this.said.set(`w${account}`, said);
    this.wrote.delete(`w${guest}`);
    this.said.delete(`w${guest}`);
  }

  prune(now: number): void {
    for (const [key, at] of this.wrote) if (now - (at.at(-1) ?? 0) >= HOUR) this.wrote.delete(key);
    for (const [key, s] of this.said) if (now - s.at >= SAME_WORDS_MS) this.said.delete(key);
    for (const [place, until] of this.quiet) if (until <= now) this.quiet.delete(place);
  }

  get tracked(): number {
    return this.wrote.size + this.said.size + this.quiet.size;
  }
}
