// PRIVACY.md makes promises about what the site does and does not load.
// On an open repository those are checkable, so they are checked here: a
// privacy page that quietly stops being true is worse than none at all,
// because it is the one document a reader has no way to verify by playing.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WRONG_CODE_WINDOW_MS } from '../server/code_guess';
import {
  BAR_MS,
  HIDDEN_KEPT_MS,
  HIDDEN_TO_BAR,
  LINE_KEPT_MS,
  MUTE_MS,
  REPORTS_TO_HIDE,
} from '../server/commons';
import { GUEST_COOKIE, GUEST_COOKIE_MAX_AGE_S, GUEST_KEPT_TTL_MS } from '../server/guests';
import { addMember, LOBBY_REMOVED, openLobby, removeFromLobby } from '../server/lobby';
import { STATS_SCRIPT, statsTag } from '../server/stats_tag';
import { VISIT_COOKIE } from '../server/visit_cookie';
import {
  CHOICE_PARAM,
  DISABLED_KEY,
  MATCH_ENDS,
  OLD_VISIT_KEY,
  STATS_STEPS,
} from '../src/net/stats';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('the promise that no third party sees a visitor', () => {
  it('is kept by the page that loads first', () => {
    // The entry document is the whole of the exposure: everything after it
    // is bundled from this repository. One absolute URL in here and a
    // company that is not us learns every visitor's address before a pixel
    // is drawn, which is exactly what the page says does not happen.
    const html = read('index.html');
    const external = [...html.matchAll(/(?:src|href)\s*=\s*"(https?:\/\/[^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(external).toEqual([]);
  });

  it('is kept by the tag the server adds to it', () => {
    // The one thing the deployment can put on the page names a path on
    // this origin, never a host: the counter is reached through the game's
    // own address (server/stats_tag.ts).
    const tag = statsTag('2b4f0a7e-3c1d-4e5f-8a9b-0c1d2e3f4a5b');
    expect(tag).not.toMatch(/https?:\/\//);
    expect(tag).toContain(`src="${STATS_SCRIPT}"`);
  });

  it('is kept by the client, which loads no tracker and no CDN', () => {
    // A denylist rather than an allowlist, because the client legitimately
    // names plenty of URLs in prose. These are the ones whose presence
    // would mean a request leaves for somebody else's server.
    const hosts = [
      'googletagmanager.com',
      'google-analytics.com',
      'connect.facebook.net',
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'cdn.jsdelivr.net',
      'unpkg.com',
      'cdnjs.cloudflare.com',
      'cloud.umami.is',
    ];
    const files = ['index.html', 'src/main.ts', 'src/ui/page.ts', 'src/net/stats.ts'];
    for (const file of files) {
      const text = read(file);
      for (const host of hosts) expect(`${file}: ${text.includes(host)}`).toBe(`${file}: false`);
    }
  });
});

describe('the opt-out', () => {
  it('is named on the page the way the client reads it', () => {
    // The page tells a reader how to be left out and which key that
    // writes. Renaming either without touching the page would leave the
    // reader doing something that no longer works, which is the same as
    // hiding it.
    const page = read('PRIVACY.md');
    expect(page).toContain(`\`?${CHOICE_PARAM}=off\``);
    expect(page).toContain(`\`${DISABLED_KEY}\``);
    expect(page).toContain(`\`${OLD_VISIT_KEY}\``);
  });
});

describe('the events the client sends', () => {
  it('are every one named on the page', () => {
    // The events are the part of the record this repository adds to what
    // the counter does on its own, so a fourth one must not be able to
    // appear in the code and stay off the page.
    const page = read('PRIVACY.md');
    for (const step of [...STATS_STEPS, ...MATCH_ENDS]) {
      expect(`${step}: ${page.includes(`\`${step}\``)}`).toBe(`${step}: true`);
    }
  });
});

describe('what a practice match sends', () => {
  it('is named on the page, route and file alike, and takes no session', () => {
    const page = read('PRIVACY.md');
    expect(page).toContain('`/api/practice/report`');
    expect(page).toContain('`practice.jsonl`');
    const main = read('server/main.ts');
    const route = main.slice(main.indexOf("url === '/api/practice/report'"));
    const body = route.slice(0, route.indexOf("url === '/api/public/stats'"));
    // Parsed, never trusted, and nothing about who sent it is kept.
    expect(body).toContain('parsePracticeReport');
    expect(body).not.toContain('accountForRequest');
    expect(body).not.toContain('address');
  });
});

describe('what the feedback box sends', () => {
  it('is named on the page, route and file alike, and takes no session', () => {
    const page = read('PRIVACY.md');
    expect(page).toContain('`/api/feedback`');
    expect(page).toContain('`feedback.jsonl`');
    const main = read('server/main.ts');
    const route = main.slice(main.indexOf("url === '/api/feedback'"));
    const body = route.slice(0, route.indexOf("url === '/api/public/stats'"));
    // Parsed, never trusted, and nothing about who sent it is kept.
    expect(body).toContain('parseFeedback');
    expect(body).not.toContain('accountForRequest');
    expect(body).not.toContain('address');
  });
});

describe('the Guest cookie', () => {
  it('is named on the page with its life, and with what the server keeps of a Guest', () => {
    const page = read('PRIVACY.md');
    expect(page).toContain(`\`${GUEST_COOKIE}\``);
    expect(page.replace(/\s+/g, ' ')).toContain('lasts a year');
    expect(page).toContain('`guests.json`');
    expect(page).toContain('SHA-256');
    // The page's year is the code's, for the cookie and for the record.
    expect(GUEST_COOKIE_MAX_AGE_S).toBe(365 * 24 * 60 * 60);
    expect(GUEST_KEPT_TTL_MS).toBe(365 * 24 * 60 * 60_000);
    // And the file is the one the page names.
    expect(read('server/main.ts')).toContain("path.join(DATA_DIR, 'guests.json')");
  });
});

describe('the visit cookie', () => {
  it('is named on the page with its life and its way out', () => {
    const page = read('PRIVACY.md');
    expect(page).toContain(`\`${VISIT_COOKIE}\``);
    expect(page).toContain('thirteen months');
    expect(page).toContain(`\`?${CHOICE_PARAM}=off\``);
    // A month is what it exists to outlast; the page has to say why.
    expect(page).toContain('every month');
  });

  it('carries a number and nothing about anybody', () => {
    // The module decides the cookie's next value out of the cookie it was
    // sent and the address, and nothing else: it imports nothing, so
    // there is no account, no session and no address within its reach.
    const source = read('server/visit_cookie.ts');
    expect(source).not.toMatch(/^import /m);
    for (const banned of ['accountId', 'email', 'registry', 'sessions']) {
      expect(`${banned}: ${source.includes(banned)}`).toBe(`${banned}: false`);
    }
    const main = read('server/main.ts');
    const at = main.indexOf('nextVisit(');
    const block = main.slice(at, at + 600);
    expect(block).toContain('randomBytes');
    expect(block).not.toContain('accountForRequest');
  });
});

describe('what the chat keeps', () => {
  it('is on the page as the server keeps it', () => {
    const page = read('PRIVACY.md').replace(/\s+/g, ' ');
    const chat = page.slice(page.indexOf('## The chat on the site'));
    expect(LINE_KEPT_MS).toBe(7 * 86_400_000);
    expect(chat).toContain('What is written is kept for seven days in `community.sqlite3`');
    expect(HIDDEN_KEPT_MS).toBe(30 * 86_400_000);
    expect(chat).toContain('stays on this machine for 30 days');
    expect([REPORTS_TO_HIDE, HIDDEN_TO_BAR]).toEqual([3, 5]);
    expect([MUTE_MS, BAR_MS]).toEqual([3_600_000, 7 * 86_400_000]);
    expect(chat).toContain('reported by three people from three connections');
    expect(chat).toContain('cannot write for an hour; five hidden in a week make it seven days');
    // The tables have no column an address could go in (tests/commons.test.ts
    // reads every row back after a report and a mute).
    expect(read('server/commons.ts')).not.toMatch(/address TEXT|ip TEXT/i);
  });
});

describe('what a private lobby keeps', () => {
  it('is named on the page as the server keeps it', () => {
    const page = read('PRIVACY.md').replace(/\s+/g, ' ');
    expect(LOBBY_REMOVED).toBe(20);
    expect(page).toContain('twenty such ids at most, the oldest dropped first');
    expect(page).toContain('can come back as a new Guest');
    expect(WRONG_CODE_WINDOW_MS).toBe(10 * 60_000);
    expect(page).toContain(
      'the wrong codes it asked, each with the time it was asked, for ten minutes',
    );
    expect(page).toContain('with the time each was handed out and nothing else');
  });

  it('keeps nothing of a removed member but their id', () => {
    const lobby = openLobby('QWERTY', { clientId: 1, accountId: 1, name: 'Mira' }, 0, null);
    const member = addMember(lobby, { clientId: 2, accountId: 7, name: 'Ashveil', team: 1 });
    removeFromLobby(lobby, member);
    expect(JSON.stringify(lobby)).not.toContain('Ashveil');
    expect(lobby.removed).toEqual([7]);
  });
});
