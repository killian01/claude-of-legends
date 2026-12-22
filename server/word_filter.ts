// The word filter on names and card texts (plan-forge phases 4 and 8):
// every authored string on a forged champion passes through here before
// it is stored. Deliberately narrow: it blocks slurs and hard profanity
// after normalization (case, separators, digit-for-letter swaps), and
// nothing else; creative names are the point of the Forge and a filter
// that overreaches kills more good names than bad ones. Moderation depth
// beyond this (reports, takedowns) is the gallery's job (phase 7).

import { CHAT_PHRASES, CHAT_WORDS } from './chat_words';

// Substring terms: blocked wherever they appear, since padding a slur
// with letters is the oldest trick. Keep this list to terms with no
// innocent containing word, short of the few named in INNOCENT_HOSTS; a
// term that lives inside many ordinary words (spic in spicy, despicable,
// auspicious) belongs with the word terms instead.
const SUBSTRING_TERMS: readonly string[] = [
  'nigger',
  'nigga',
  'faggot',
  'wetback',
  'chink',
  'tranny',
  'raghead',
  'porchmonkey',
];

// The ordinary words that hold a substring term, read past before the
// substring scan, so they pass while the term padded any other way does
// not.
const INNOCENT_HOSTS: readonly string[] = ['snigger', 'chinkapin', 'chinking', 'chinked'];

// Whole-word terms: blocked only as words, because they live inside
// innocent ones (Scunthorpe holds classes about this).
const WORD_TERMS: readonly string[] = [
  'spic',
  'spics',
  'kike',
  'kikes',
  'fuck',
  'fucker',
  'motherfucker',
  'shit',
  'bitch',
  'cunt',
  'whore',
  'slut',
  'rape',
  'rapist',
  'nazi',
  'hitler',
  'retard',
  'fag',
  'dyke',
  'coon',
  'penis',
  'vagina',
  'dick',
  'cock',
  'anal',
  'cum',
];

// Digit and symbol stand-ins the normalization folds back into letters.
const LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
};

// Lowercase, fold leet, keep letters only. "F.u_c-k" and "FUCK" squeeze
// to the same string.
function squeeze(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) {
    const folded = LEET[ch] ?? ch;
    if (/[a-z]/.test(folded)) out += folded;
  }
  return out;
}

// The first blocked term found across the given texts, null when clean.
// Returning the term (not just a boolean) lets the refusal say why.
// Substring terms scan the whole squeezed text; word terms must equal a
// whole whitespace-delimited token after squeezing, so a word hiding
// inside an innocent one (the Scunthorpe rule) never trips it.
export function findBlockedWord(texts: readonly string[]): string | null {
  for (const text of texts) {
    let squeezedAll = squeeze(text);
    // A separator in the host's place, so the letters around it never join.
    for (const host of INNOCENT_HOSTS) squeezedAll = squeezedAll.split(host).join('|');
    for (const term of SUBSTRING_TERMS) {
      if (squeezedAll.includes(term)) return term;
    }
    const tokens = new Set(text.split(/\s+/).map(squeeze));
    for (const term of WORD_TERMS) {
      if (tokens.has(term)) return term;
    }
  }
  return null;
}

// Shapes from other alphabets that read as Latin letters.
const LOOK_ALIKE: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  с: 'c',
  ԁ: 'd',
  е: 'e',
  ё: 'e',
  һ: 'h',
  н: 'h',
  і: 'i',
  ї: 'i',
  ӏ: 'l',
  к: 'k',
  м: 'm',
  п: 'n',
  о: 'o',
  р: 'p',
  ѕ: 's',
  т: 't',
  ц: 'u',
  у: 'y',
  х: 'x',
  ѵ: 'v',
  α: 'a',
  β: 'b',
  ε: 'e',
  η: 'n',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  ı: 'i',
  ł: 'l',
  ø: 'o',
  ђ: 'h',
};

// Terms no ordinary word contains, read inside a longer one in a line of
// chat, and the ones ordinary words do contain, read at a word's start.
const LINE_INSIDE = /fuck|bitch|whore|slut|bullshit|dipshit|cocksuck|dickhead/;
const LINE_START = /^(?:shit(?!ak|tah)|cunt|nazi|retard(?:s|ed)?$|rap(?:ed|ing|ists|es)$)/;
// Terms read across one space, where no two ordinary words make them.
const SPLIT_TERMS: ReadonlySet<string> = new Set([
  ...SUBSTRING_TERMS,
  'fuck',
  'fucker',
  'bitch',
  'cunt',
  'slut',
]);

function wordBlocked(squeezed: string): boolean {
  if (squeezed.length < 3) return false;
  // "fuuuuck": a letter held down reads as one, or as two.
  const once = squeezed.replace(/(.)\1{2,}/g, '$1');
  const twice = squeezed.replace(/(.)\1{2,}/g, '$1$1');
  for (const w of new Set([squeezed, once, twice])) {
    if (WORD_TERMS.includes(w) || CHAT_WORDS.has(w)) return true;
    if (LINE_INSIDE.test(w) || LINE_START.test(w)) return true;
    let read = w;
    for (const host of INNOCENT_HOSTS) read = read.split(host).join('|');
    if (SUBSTRING_TERMS.some((t) => read.includes(t))) return true;
  }
  return /fuck|bitch/.test(squeezed.replace(/(.)\1+/g, '$1'));
}

// Whether a line of public chat holds a blocked term. Longer and freer than
// a name, so it is read word by word (the substring terms too, or "each
// inkling" would trip one), with the ways round a filter read through:
// letters of other alphabets, accents, a letter held down, marks between
// the letters, letters spaced out, a word cut in two, words run together.
// The other languages' words are server/chat_words.ts's.
export function lineBlocked(text: string): boolean {
  const typed = text.normalize('NFKC').toLowerCase();
  if (CHAT_PHRASES.some((p) => p.test(typed))) return true;
  const cased = [...text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '')]
    .map((ch) => {
      const twin = LOOK_ALIKE[ch.toLowerCase()];
      return twin === undefined ? ch : ch === ch.toLowerCase() ? twin : twin.toUpperCase();
    })
    .join('');
  const words = cased.split(/\s+/).filter(Boolean);
  let spaced = '';
  let before = '';
  for (const word of [...words, '']) {
    const whole = squeeze(word);
    if (whole.length === 1) spaced += whole;
    else {
      if (spaced.length >= 4 && WORD_TERMS.some((t) => t.length > 3 && spaced.includes(t)))
        return true;
      if (wordBlocked(spaced)) return true;
      spaced = '';
    }
    if (SPLIT_TERMS.has(before + whole)) return true;
    before = whole;
    const parts = word
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[^A-Za-z0-9@$]+/)
      .map(squeeze);
    if (wordBlocked(whole) || parts.some(wordBlocked)) return true;
  }
  return false;
}
