import { describe, expect, it } from 'vitest';
import { cleanLine, foldLine, REFUSED, readLine } from '../server/commons_words';
import { lineBlocked } from '../server/word_filter';
import { MESSAGE_MAX } from '../src/net/commons';

const why = (text: unknown) => {
  const r = readLine(text);
  return r.ok ? null : r.why;
};

describe('what may be written in the Commons', () => {
  it('lets ordinary talk through, untouched', () => {
    for (const line of [
      'hello, anyone up for a 5v5?',
      "let's hold the points, I have 10 min",
      'gg wp! that was close...',
      'Good game.It was fun',
      'nice one . gg',
      'I scored 1200 points in 15 minutes',
      'see you on 22/12/2026 at 20:00',
      'scores: 10 15 20 25',
      'who re-queues with me',
      'a bit chilly, a bit cheap, each inkling, tech in Kansas',
      'let s hit mid then push it',
      'the pen is on the table, I assess the classic bass in Scunthorpe',
      'my cockatoo likes shiitake and shitake',
      'fire retardant armor',
      'salut les gars, une partie ?',
      'oui.ca va, trop bien.de rien',
      'привет, кто играет?',
      '你好 \u{1F44B}\u{1F525}',
      'Dain is 2.5x better, v1.2',
      'GG',
      'WAIT WHAT GG',
      'who is @Rain',
    ])
      expect([line, readLine(line)]).toEqual([line, { ok: true, text: line }]);
  });

  it("refuses the word filter's words however they are dressed", () => {
    for (const line of [
      'fuck this',
      'what the FUCK!',
      'fucking noob',
      'f.u.c.k',
      'f u c k you',
      'fu ck you',
      'fuuuuck',
      'fuuck',
      'FuckYou',
      'you-bitch,really',
      'sh!t',
      '$h1t team',
      'bullshit',
      'fück',
      'fuсk', // a Cyrillic letter inside
      'fu\u200bck',
      'n i g g e r',
      'ni gger',
      'n1gg3rs',
      'xxniggaxx',
      'nazis',
    ])
      expect([line, why(line)]).toEqual([line, REFUSED.words]);
  });

  it("refuses other languages' insults, and a wish that somebody dies", () => {
    for (const line of [
      'sale pute',
      'espèce de connard',
      'enculé',
      'p u t e',
      'puuuute',
      'fdp va',
      'nique ta mère',
      'gros pédé',
      'hijo de puta',
      'du hurensohn',
      'kurwa',
      'иди нахуй',
      'сука',
      'kys',
      'kill yourself',
      'go die noob',
      'va te pendre',
      'suicide toi',
    ])
      expect([line, why(line)]).toEqual([line, REFUSED.words]);
    for (const line of [
      'je dispute une partie, bonne réputation',
      'quelle merde ce lag, putain',
      'ele pede ajuda',
      'el equipo negro gana',
      'techniquement on peut gagner',
      'you die too fast, go again',
      'dying to play, hope you win',
      'je vais mourir contre ce boss',
      'send a pic of the map',
      'я играю за синих',
    ])
      expect([line, readLine(line)]).toEqual([line, { ok: true, text: line }]);
  });

  it('reads a whole word, never the middle of an innocent one', () => {
    for (const line of ['snigger', 'cucumber', 'analysis', 'grape', 'Ashkenazi', 'raccoon'])
      expect([line, lineBlocked(line)]).toEqual([line, false]);
  });

  it('refuses links and anything that looks like a web address', () => {
    for (const line of [
      'https://example.com',
      'http : //example',
      'www example',
      'come to example.com now',
      'EXAMPLE.COM',
      'discord.gg/abcdef',
      'discord gg abcdef',
      'example dot com',
      'example (dot) com',
      'example . com',
      'example。com',
      't.me/room',
      'youtu.be/xyz',
      'example.zone/page',
      '192.168.10.12',
      'ｅｘａｍｐｌｅ．ｃｏｍ',
    ])
      expect([line, why(line)]).toEqual([line, REFUSED.link]);
  });

  it('refuses addresses and numbers a person should not post', () => {
    for (const line of ['me@example.com', 'me @ gmail.com', 'me [at] gmail (dot) com', 'rain@home'])
      expect([line, why(line)]).toEqual([line, REFUSED.email]);
    for (const line of [
      '06 12 34 56 78',
      '+65 9123 4567',
      '91234567',
      '9123-4567',
      '(555) 123-4567',
      'call 555.123.4567',
      '+1234567',
    ])
      expect([line, why(line)]).toEqual([line, REFUSED.phone]);
  });

  it('lowers a line shouted, and only that one', () => {
    expect(readLine('HELLO EVERYONE, WHO PLAYS?')).toEqual({
      ok: true,
      text: 'hello everyone, who plays?',
    });
    expect(readLine('Rain and Ash WON it')).toEqual({ ok: true, text: 'Rain and Ash WON it' });
  });

  it('cleans what draws nothing or draws over its neighbours', () => {
    expect(cleanLine('  a\u0000b\u202e\n\tc  ')).toBe('a b c');
    expect(cleanLine(`e${'\u0301'.repeat(30)}!`)).toBe('e\u0301\u0301!');
    expect([...cleanLine('x'.repeat(900))]).toHaveLength(MESSAGE_MAX);
    for (const nothing of ['', '   ', '\u200b\u200d', '\u3164\u2800', undefined, 12, {}])
      expect(why(nothing)).toBe(REFUSED.empty);
  });

  it('hears the same thing said twice', () => {
    expect(foldLine('Hello!!')).toBe(foldLine('  hel lo'));
    expect(foldLine('\u{1F44B}')).not.toBe(foldLine('\u{1F525}'));
  });
});
