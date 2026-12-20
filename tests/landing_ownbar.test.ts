// The landing's own strip (src/ui/landing_preview/preview.css): under 940 px
// the name takes a row of its own and the Ladder, Level and Best tiles the
// next, so a phone held sideways (844 px) cuts neither the name nor a value.
// The landing's own flex rule (src/ui/landing.ts) is scoped under
// .pg-ownbar, so the narrow rule has to be too, or it never applies.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/landing_preview/preview.css', 'utf8');
const landing = readFileSync('src/ui/landing.ts', 'utf8');

function mediaBlock(query: string): string {
  const at = css.indexOf(`@media ${query} {`);
  expect(at).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf('{', at); i < css.length; i++) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(at, i + 1);
    }
  }
  return css.slice(at);
}

describe("the landing's own strip on a narrow screen", () => {
  it('gives the name a whole row, outweighing the landing flex rule', () => {
    expect(landing).toContain('.pg.land .pg-ownbar .own-who { flex:');
    const narrow = mediaBlock('(max-width: 940px)');
    expect(narrow).toMatch(
      /\.pg\.land\.landing-preview \.pg-ownbar \.own-who \{\s*flex-basis: 100%;/,
    );
  });
});
