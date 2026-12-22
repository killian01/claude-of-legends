// The maintainer's tool on the chat's store (scripts/chat_admin.mjs), run as
// they run it, beside a service that has the store open.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CommonsService } from '../server/commons';

const SCRIPT = path.resolve('scripts/chat_admin.mjs');
let dir = '';
let s: CommonsService;
const run = (...args: string[]): string =>
  execFileSync(process.execPath, ['--no-warnings', SCRIPT, dir, ...args], { encoding: 'utf8' });

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'chat-admin-'));
  writeFileSync(
    path.join(dir, 'accounts.json'),
    JSON.stringify({ accounts: [{ id: 1, name: 'Rain' }] }),
  );
  writeFileSync(
    path.join(dir, 'guests.json'),
    JSON.stringify({ guests: [{ id: -5, name: 'Ash' }] }),
  );
  s = new CommonsService(path.join(dir, 'community.sqlite3'), {
    find: (id) => ({ id, name: `p${id}` }),
    profile: (id) => ({ ref: `ref${id}`, avatar: '♜' }),
    blocked: () => false,
    blockMark: () => 0,
    open: () => [],
    callable: ['classic'],
    writing: true,
  });
});
afterAll(() => {
  s.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('the maintainer tool of the chat', () => {
  it('lists, hides, puts back, mutes and unmutes, and open pages follow', () => {
    const now = Date.now();
    expect(run()).toContain('nobody wrote yet');
    s.say(1, 'hello there', 'a', now);
    s.say(-5, 'something awful', 'b', now + 1);
    s.call(1, 'classic', 'a', now + 5000);
    const [, awful] = s.read(3, null, now)!.rows;
    const id = String(awful!.id);
    expect(run('list')).toMatch(/Rain @1: hello there\n.*Ash @-5: something awful\n.*5v5|classic/);
    expect(run('list', '1')).not.toContain('hello');

    s.report(3, awful!.id, 'c', now);
    expect(run('reports')).toMatch(/something awful {2}\[1 report\]\n +reported .* by unknown @3/);

    const { cursor } = s.read(4, null, now)!;
    expect(run('hide', id)).toContain('hidden');
    const after = s.read(4, cursor, now)!;
    expect(after.full).toBe(true);
    expect(after.rows.map((r) => r.text)).not.toContain('something awful');
    run('show', id);
    expect(s.read(3, null, now)!.rows.map((r) => r.text)).toContain('something awful');
    expect(run('reports')).toContain('nothing reported');

    expect(run('mute', id, '2')).toContain('Ash @-5 cannot write until');
    expect(s.read(-5, null, now)!.mutedUntil).toBeGreaterThan(now + 7_100_000);
    expect(() => s.say(-5, 'let me', 'b', now + 60_000)).toThrow(/cannot write/);
    expect(run('reports')).toContain('the maintainer');
    run('unmute', '@-5');
    s.say(-5, 'thank you', 'b', now + 60_000);
  });

  it('refuses what it cannot find, and a directory with no store', () => {
    for (const args of [
      [dir, 'hide', '999'],
      [dir, 'hide'],
      [dir, 'mute', 'Rain'],
      [dir, 'mute', '@1', 'x'],
      [dir, 'erase'],
      [tmpdir()],
      [],
    ])
      expect(spawnSync(process.execPath, [SCRIPT, ...args]).status).toBe(2);
  });
});
