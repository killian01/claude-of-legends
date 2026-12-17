// Points and Respawn bests are banked in memory and reach disk on the
// flush (ADR 0027). A flush that meets a full disk must keep them waiting:
// the next flush, the timer's or the shutdown's, writes them once there is
// room again, instead of treating them as saved.

import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const full = vi.hoisted(() => ({ on: false }));

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>();
  const writeFileSync: typeof real.writeFileSync = (file, data, options) => {
    if (!full.on) return real.writeFileSync(file, data, options);
    throw Object.assign(new Error('ENOSPC: no space left on device, write'), {
      code: 'ENOSPC',
    });
  };
  return { ...real, default: { ...real, writeFileSync }, writeFileSync };
});

const { AccountRegistry } = await import('../server/accounts');
const { GuestStore } = await import('../server/guests');

const dirs: string[] = [];
function tmpFile(name: string): string {
  const d = fs.mkdtempSync(path.join(tmpdir(), 'loc-flush-full-'));
  dirs.push(d);
  return path.join(d, name);
}

afterEach(() => {
  full.on = false;
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function quiet(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => lines.push(a.map(String).join(' ')));
  vi.spyOn(console, 'log').mockImplementation((...a) => lines.push(a.map(String).join(' ')));
  return lines;
}

describe('a flush on a full disk', () => {
  it("keeps an account's banked points waiting until the disk has room", () => {
    const lines = quiet();
    const file = tmpFile('accounts.json');
    const reg = new AccountRegistry(file);
    const made = reg.register('Torvald', 'a good password', '', 0);
    if (!made.ok) throw new Error('register failed');
    const id = made.value.id;
    full.on = true;
    reg.addPoints(id, 40);
    reg.raiseBest(id, 12);
    reg.flush();
    // Every flush on the full disk fails again, and says so once.
    reg.flush();
    reg.flush();
    expect(lines.filter((l) => l.includes('account registry persist failed'))).toHaveLength(1);
    full.on = false;
    reg.flush();
    expect(lines.some((l) => /account registry saved again after 3 failed save/.test(l))).toBe(
      true,
    );
    const back = new AccountRegistry(file).findById(id);
    expect(back?.points).toBe(40);
    expect(back?.royaleBest).toBe(12);
  });

  it("keeps a Guest's banked points waiting until the disk has room", () => {
    const lines = quiet();
    const file = tmpFile('guests.json');
    let n = 0;
    const store = new GuestStore({ file, tokenGen: () => `token-${n++}` });
    const { guest } = store.issue(0);
    store.addPoints(guest.id, 5, 1);
    store.flush();
    full.on = true;
    store.addPoints(guest.id, 30, 2);
    store.flush();
    store.flush();
    expect(lines.filter((l) => l.includes('guest store persist failed'))).toHaveLength(1);
    full.on = false;
    store.flush();
    expect(lines.some((l) => /guest store saved again after 2 failed save/.test(l))).toBe(true);
    expect(new GuestStore({ file }).findById(guest.id)?.points).toBe(35);
  });
});
