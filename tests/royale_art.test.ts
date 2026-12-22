// The Wanderseed's pictures, mode icons and launch news (ADR 0031).
// The buttons themselves are exercised in landing_modes.test.ts.

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRAY_GAMES } from '../src/sim/content/bouts/games';
import { newestOf } from '../src/ui/news';
import { NEWS } from '../src/ui/news_entries';
import { emblems } from '../src/ui/planet_emblem';
import { globeArt, ROYALE_ART, royaleArtUrl, viewArt } from '../src/ui/royale_modes';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe("the Wanderseed's pictures", () => {
  it('ship under public/art/royale, small, at a versioned address', () => {
    for (const art of ROYALE_ART) {
      expect(royaleArtUrl(art)).toBe(`/art/royale/${art}.webp`);
      const file = path.join(ROOT, 'public', 'art', 'royale', `${art}.webp`);
      const size = statSync(file).size;
      // A landing that waits on a picture is a landing a phone leaves.
      expect(`${art}: ${size < 60_000}`).toBe(`${art}: true`);
      expect(readFileSync(file).subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });

  it('wear the globe in daylight for Respawn and fallen into the Dusk for One life', () => {
    expect(globeArt('respawn')).toBe('globe');
    expect(globeArt('one_life')).toBe('globe_dusk');
    expect(viewArt('respawn')).toBe('view');
    expect(viewArt('one_life')).toBe('view_dusk');
  });

  it('has a distinct vector icon for each Wanderseed mode and each game of the Thornfray', () => {
    const paths = Object.values(emblems);
    expect(new Set(paths).size).toBe(2 + FRAY_GAMES.length);
    for (const d of paths) expect(d).toMatch(/^M[0-9].*Z$/);
  });

  it("has a picture for each of the Thornfray's games, light enough for a phone", () => {
    for (const g of FRAY_GAMES) {
      const file = path.join(ROOT, 'src/ui/fray_art', `${g.id}.webp`);
      expect(readFileSync(file).subarray(8, 12).toString('ascii')).toBe('WEBP');
      expect(`${g.id}: ${statSync(file).size < 90_000}`).toBe(`${g.id}: true`);
    }
  });

  it('uses the same Star Orchard and Wanderseed artwork for visitors and signed-in players', () => {
    const read = (file: string) => readFileSync(path.join(ROOT, 'src/ui', file), 'utf8');
    for (const file of ['landing_preview/modes.ts', 'play_tiles.ts']) {
      expect(read(file)).toContain('orchardCard()');
      expect(read(file)).toContain('buildRoyaleTiles(');
    }
    expect(read('royale_tiles.ts')).toContain('wanderseedCard()');
    for (const name of ['orchard', 'wanderseed']) {
      const file = `landing_preview/${name}.webp`;
      expect(read('map_cards.ts')).toContain(file);
      expect(
        readFileSync(path.join(ROOT, 'src/ui', file))
          .subarray(8, 12)
          .toString('ascii'),
      ).toBe('WEBP');
    }
  });

  it('keeps the mode emblem on champion select and in the Thornfray queue', () => {
    const gather = readFileSync(path.join(ROOT, 'src/ui/thornfray_gather.ts'), 'utf8');
    expect(gather).toContain('planetEmblem(game.id)');
    const pick = readFileSync(path.join(ROOT, 'src/ui/royale_pick.ts'), 'utf8');
    expect(pick).toContain('planetEmblem(opts.fray?.id ?? opts.variant)');
  });
});

describe('the news of the battle royale', () => {
  const entry = NEWS.find((e) => e.day === '2026-10-03');

  it('was the newest entry on its day, so the landing showed it', () => {
    expect(entry).toBeDefined();
    const byThen = NEWS.filter((e) => e.day <= '2026-10-03');
    expect(newestOf(byThen, Date.parse('2026-10-03T12:00:00Z'))).toBe(entry);
    expect(entry?.image).toBe('wanderseed.webp');
    expect(entry?.link?.to).toBe('play');
  });

  it('says the bots are named and marked, never hidden', () => {
    const text = (entry?.body ?? []).join(' ');
    expect(text).toMatch(/bot mark/);
    expect(text).toMatch(/Respawn/);
    expect(text).toMatch(/One life/);
    expect(text).not.toMatch(/invisible|indistinguishable|cannot tell|can't tell/i);
  });
});
