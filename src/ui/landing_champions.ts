// The champions the landing stands in a row (ui/landing.ts): the first of
// the roster, in the roster's own order, each under its name and its
// epithet. The portraits are the illustrations every card wears
// (ui/champion_art.ts), so the row costs the page no art of its own.
// Pure, so a test reads it without a browser.

import { CHAMPION_LIST } from '../sim/content/champions';

export const CHAMPIONS_TITLE = 'Pick your champion';
// How many stand in the row: seven fills a laptop's width with portraits
// still wide enough to read; a narrow screen folds them three to a row and
// leaves the seventh out, so no portrait stands alone.
export const CHAMPIONS_SHOWN = 7;

export interface LandingChampion {
  id: string;
  name: string;
  // What follows the name in the roster: "the Bulwark", "Emberfist".
  epithet: string;
}

// A roster name is "Korrath, the Bulwark": the name, then the epithet,
// which leads with a capital under a portrait. A name with no comma is
// all name.
export function splitName(full: string): { name: string; epithet: string } {
  const at = full.indexOf(',');
  if (at < 0) return { name: full.trim(), epithet: '' };
  const epithet = full.slice(at + 1).trim();
  return {
    name: full.slice(0, at).trim(),
    epithet: epithet.charAt(0).toUpperCase() + epithet.slice(1),
  };
}

export function landingChampions(
  roster: readonly { id: string; name: string }[] = CHAMPION_LIST,
  count = CHAMPIONS_SHOWN,
): LandingChampion[] {
  return roster.slice(0, count).map((c) => ({ id: c.id, ...splitName(c.name) }));
}

const WORDS = [
  'No',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
  'Twenty',
];

// The line beside the heading: how many the roster holds, in a word while
// one fits.
export function championsLine(total: number = CHAMPION_LIST.length): string {
  const count = WORDS[total] ?? String(total);
  return `${count} champions, each with a kit of its own.`;
}
