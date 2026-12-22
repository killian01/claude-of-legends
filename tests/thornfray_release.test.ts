// The Thornfray opened to players (ADR 0035; docs/design/thornfray.md): the
// games released, so a server opens them by itself; its door on the home
// (the landing's are tests/landing_modes.test.ts and
// tests/guest_route.test.ts); ADR 0031 pointing to the record.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { thornfrayGames } from '../server/thornfray_pool';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

describe('the release', () => {
  it('opens every game, with no knob set', () => {
    expect(thornfrayGames({}).map((g) => g.id)).toEqual([
      'team_takedowns',
      'hunt',
      'points',
      'last_standing',
    ]);
  });

  it('offers it on the home, beside the battle royale', () => {
    const tiles = read('src/ui/royale_tiles.ts');
    expect(tiles).toContain("variant('thornfray',");
    expect(tiles).toContain('button.dataset.royale = id');
    expect(tiles).toContain("button.addEventListener('click', () => onPick(id));");
    const home = read('src/ui/home_screen.ts');
    expect(home).toContain("? { name: accountName, mode: 'thornfray' }");
  });

  it('is pointed to from the battle royale record', () => {
    const adr = read('docs/adr/0031-battle-royale-on-the-wanderseed.md');
    expect(adr).toMatch(/^## Amended: Thornfray \(2026-10-20\)$/m);
    expect(adr.slice(adr.indexOf('## Amended: Thornfray'))).toContain('ADR 0035');
  });
});
