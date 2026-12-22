// What may be written in the Commons (CONTEXT.md): a line as somebody typed
// it, cleaned, or why it is refused, in the few words the page shows them.
// Pure: no store, no clock, no idea who writes.

import { MESSAGE_MAX } from '../src/net/commons';
import { lineBlocked } from './word_filter';

export const REFUSED = {
  empty: 'Write something first.',
  words: 'Please keep it friendly.',
  link: 'No links here, only words.',
  email: 'Keep email addresses private.',
  phone: 'Keep phone numbers private.',
} as const;

export type LineRead = { ok: true; text: string } | { ok: false; why: string };

// Endings that are web addresses and hardly ever the start of a sentence
// after a full stop somebody forgot to follow with a space.
const ENDINGS =
  'com|net|org|gg|io|tv|xyz|ru|fr|uk|eu|br|cn|jp|kr|pl|nl|info|biz|app|dev|site|' +
  'online|shop|store|link|club|website|space|tech|cc|ws|ly|gl|gle|co|page|porn|xxx|bet|casino';
// The same, where a space or the word "dot" stands in the address: only the
// ones nobody writes after a pause.
const SPOKEN = 'com|net|org|xyz|io|ru|fr|tv|info|biz|site|online|link|co\\.uk';

const LINKS: readonly RegExp[] = [
  /\b(?:https?|ftp|wss?)\s*:/i,
  /:\/\//,
  /\bwww\b/i,
  // name.com, and name.anything/ with a path, a port or a query behind it.
  new RegExp(`[\\p{L}\\p{N}_-]\\.(?:${ENDINGS})(?![\\p{L}\\p{N}])`, 'iu'),
  /[\p{L}\p{N}_-]\.\p{L}{2,24}(?:\/\S|:\d|\?\S)/iu,
  new RegExp(`[\\p{L}\\p{N}]\\s*\\.\\s*(?:${SPOKEN})(?![\\p{L}\\p{N}])`, 'iu'),
  /\bdisc?ord\W{0,3}(?:gg|com)\b/i,
  // A bare address of a machine.
  /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/,
];

const EMAIL = /[^\s@]@[^\s@]*[\p{L}\p{N}]\s*(?:\.|$|\s)/u;
const MAILBOX = /\b(?:gmail|hotmail|outlook|yahoo|icloud|proton(?:mail)?)\s*\.\s*\p{L}{2,}/iu;

// "name (dot) com" as "name.com", "name [at] mail" as "name@mail".
function spokenOut(text: string): string {
  return text
    .replace(/\s*[([{<]\s*(?:dot|point|punkt|punto)\s*[)\]}>]\s*/gi, '.')
    .replace(/\s+dot\s+/gi, '.')
    .replace(/\s*[([{<]\s*at\s*[)\]}>]\s*/gi, '@')
    .replace(/[。．｡•·]/g, '.');
}

function phoneLike(text: string): boolean {
  for (const [run] of text.matchAll(/\+?\p{Nd}(?:[\s.\-()/_]{0,3}\p{Nd})+/gu)) {
    const digits = run.match(/\p{Nd}/gu)!.length;
    if (run.startsWith('+') && digits >= 7) return true;
    if (digits >= 9) return true;
    // Eight in one or two pieces; three pieces are a date.
    if (digits === 8 && run.split(/[^\p{Nd}+]+/u).length <= 2) return true;
  }
  return false;
}

// Shouting is lowered, never refused.
function calm(text: string): string {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const capitals = text.match(/\p{Lu}/gu)?.length ?? 0;
  return letters > 12 && capitals * 3 > letters ? text.toLowerCase() : text;
}

// What two lines are compared on: the same words said again.
export function foldLine(text: string): string {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '') || text
  );
}

// Control and formatting characters become spaces, as everywhere somebody
// types (server/social.ts clean), a stack of accents is cut to two, and a
// run of spaces to one.
export function cleanLine(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw
    .slice(0, MESSAGE_MAX * 8)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}]/gu, ' ')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return [...text].slice(0, MESSAGE_MAX).join('').trim();
}

export function readLine(raw: unknown): LineRead {
  const text = cleanLine(raw);
  // Nothing to see: letters that draw nothing count for nothing.
  if (!/[^\s\u2800\u3164\u115f\u1160\uffa0\p{M}]/u.test(text)) {
    return { ok: false, why: REFUSED.empty };
  }
  // A character that draws nothing, dropped inside a word, hides it from the
  // eye and not from here.
  const typed = String(raw).replace(/[\p{Cc}\p{Cf}]/gu, '');
  const plain = spokenOut(text.normalize('NFKC'));
  if (EMAIL.test(plain) || MAILBOX.test(plain)) return { ok: false, why: REFUSED.email };
  if (LINKS.some((l) => l.test(plain))) return { ok: false, why: REFUSED.link };
  if (phoneLike(plain)) return { ok: false, why: REFUSED.phone };
  if (lineBlocked(text) || lineBlocked(typed)) return { ok: false, why: REFUSED.words };
  return { ok: true, text: calm(text) };
}
