// The browser scripts under scripts/ open pages the Vite client serves from
// the repository root (index.html, present.html, ...). A script that names a
// page nobody ships fails at its first step on every run, and nobody sees it
// until someone needs the script: this scan keeps each named page real.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const scriptsDir = join(root, 'scripts');

/** Each `/<page>.html` a script names, with the script that names it. */
function namedPages(): { script: string; page: string }[] {
  const out: { script: string; page: string }[] = [];
  for (const name of readdirSync(scriptsDir)) {
    if (!/\.(mjs|ts)$/.test(name)) continue;
    const text = readFileSync(join(scriptsDir, name), 'utf8');
    for (const m of text.matchAll(/\/([A-Za-z0-9_-]+\.html)\b/g)) {
      if (m[1]) out.push({ script: name, page: m[1] });
    }
  }
  return out;
}

describe('the pages the browser scripts open', () => {
  it('finds the scripts that open a page', () => {
    // The scan must see at least the presenting scripts, or it checks nothing.
    expect(namedPages().some((p) => p.page === 'present.html')).toBe(true);
  });

  it('names only pages the client serves', () => {
    const missing = namedPages().filter((p) => !existsSync(join(root, p.page)));
    expect(missing).toEqual([]);
  });
});
