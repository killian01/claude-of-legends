import { lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type DiskUse,
  diskLine,
  formatBytes,
  logDiskUse,
  measureDataDir,
} from '../server/disk_use';

const dirs: string[] = [];
function dataDir(): string {
  const d = mkdtempSync(path.join(tmpdir(), 'col-disk-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function fill(dir: string): void {
  mkdirSync(path.join(dir, 'replays'));
  for (let i = 1; i <= 3; i++)
    writeFileSync(path.join(dir, 'replays', `${i}.json`), 'x'.repeat(4000));
  mkdirSync(path.join(dir, 'assets', 'f1'), { recursive: true });
  writeFileSync(path.join(dir, 'assets', 'f1', 'model.glb'), 'm'.repeat(40000));
  writeFileSync(path.join(dir, 'accounts.json'), 'a'.repeat(100));
}

describe('measureDataDir', () => {
  it('sizes each top-level part with everything under it, biggest first', () => {
    const dir = dataDir();
    fill(dir);
    const use = measureDataDir(dir);
    // The space on disk, by blocks: never less than the files' length.
    const onDisk = (...files: string[]) =>
      files.reduce((s, f) => s + lstatSync(path.join(dir, f)).blocks * 512, 0);
    expect(use.parts).toEqual([
      { name: 'assets', bytes: onDisk('assets/f1/model.glb'), files: 1, partial: false },
      {
        name: 'replays',
        bytes: onDisk('replays/1.json', 'replays/2.json', 'replays/3.json'),
        files: 3,
        partial: false,
      },
      { name: 'accounts.json', bytes: onDisk('accounts.json'), files: 1, partial: false },
    ]);
    expect(use.parts[1]?.bytes).toBeGreaterThanOrEqual(12000);
    expect(use.bytes).toBe(use.parts.reduce((s, p) => s + p.bytes, 0));
    expect(use.files).toBe(5);
    expect(use.partial).toBe(false);
    expect(use.freeBytes).toBeGreaterThanOrEqual(0);
    expect(use.totalBytes).toBeGreaterThanOrEqual(use.freeBytes ?? 0);
  });

  it('stops a part at its entry cap, says it is a floor, and still names every part', () => {
    const dir = dataDir();
    fill(dir);
    const use = measureDataDir(dir, 3);
    expect(use.partial).toBe(true);
    expect(use.parts.find((p) => p.name === 'replays')).toMatchObject({ files: 2, partial: true });
    // The cap is each part's own: the parts after a capped one are walked whole.
    expect(use.parts.map((p) => p.name).sort()).toEqual(['accounts.json', 'assets', 'replays']);
    expect(use.parts.find((p) => p.name === 'assets')).toMatchObject({ files: 1, partial: false });
  });

  it('is whole when a part holds exactly its cap', () => {
    const dir = dataDir();
    fill(dir);
    // replays: the directory and its three files.
    expect(measureDataDir(dir, 4).partial).toBe(false);
  });

  it('counts a link as itself and never follows one back up the tree', () => {
    const dir = dataDir();
    fill(dir);
    symlinkSync(dir, path.join(dir, 'replays', 'up'));
    const use = measureDataDir(dir);
    expect(use.partial).toBe(false);
    expect(use.parts.find((p) => p.name === 'replays')?.files).toBe(4);
  });

  it('reads a missing data directory as empty', () => {
    const use = measureDataDir(path.join(dataDir(), 'never'));
    expect(use.parts).toEqual([]);
    expect(use.bytes).toBe(0);
    expect(use.freeBytes).toBeNull();
    expect(diskLine(use).line).toBe('disk: data 0 B in 0 files, volume unknown');
  });
});

describe('diskLine', () => {
  const GB = 1024 ** 3;
  const part = (name: string, bytes: number, files = 1) => ({
    name,
    bytes,
    files,
    partial: false,
  });
  const use = (freeBytes: number, freeInodes: number | null = 2_000_000): DiskUse => ({
    parts: [
      part('replays', 600 * 1024 ** 2, 412),
      part('bots.sqlite3', 120 * 1024 ** 2),
      part('a', 3),
      part('b', 2),
      part('c', 1),
      part('d', 0),
    ],
    bytes: 720 * 1024 ** 2 + 6,
    files: 417,
    partial: false,
    freeBytes,
    totalBytes: 38 * GB,
    freeInodes,
    totalInodes: freeInodes === null ? null : 2_500_000,
  });

  it('names the biggest parts and the volume', () => {
    const { line, low } = diskLine(use(5.9 * GB));
    expect(low).toBe(false);
    expect(line).toBe(
      'disk: data 720.0 MB in 417 files (replays 600.0 MB in 412 files, bots.sqlite3 120.0 MB, ' +
        'a 3 B, b 2 B, c 1 B, 1 more), volume 5.9 GB free of 38.0 GB (15%), inodes 80% free',
    );
  });

  it('skips inodes where the volume does not count them', () => {
    expect(diskLine(use(5.9 * GB, null)).line.endsWith('38.0 GB (15%)')).toBe(true);
  });

  it('warns when inodes run out with bytes to spare', () => {
    const { line, low } = diskLine(use(20 * GB, 100_000));
    expect(low).toBe(true);
    expect(line.startsWith('disk low: ')).toBe(true);
    expect(line.endsWith('(52%), inodes 4% free')).toBe(true);
  });

  it('warns when under a tenth of the volume is free', () => {
    const { line, low } = diskLine(use(3 * GB));
    expect(low).toBe(true);
    expect(line.startsWith('disk low: ')).toBe(true);
    expect(line.endsWith('volume 3.0 GB free of 38.0 GB (7%), inodes 80% free')).toBe(true);
  });

  it('never prints a low share as the line itself', () => {
    // 9.6% free: low, and printed under the 10% line.
    const { line, low } = diskLine(use(0.096 * 38 * GB));
    expect(low).toBe(true);
    expect(line).toContain('(9%)');
  });

  it('says a stopped walk is a floor', () => {
    expect(diskLine({ ...use(5 * GB), partial: true }).line).toContain('data at least 720.0 MB');
  });
});

describe('logDiskUse', () => {
  const sink = () => {
    const info: string[] = [];
    const warn: string[] = [];
    return {
      info,
      warn,
      log: { info: (l: string) => info.push(l), warn: (l: string) => warn.push(l) },
    };
  };
  const measured = (freeBytes: number): DiskUse => ({
    parts: [{ name: 'replays', bytes: 4096, files: 1, partial: false }],
    bytes: 4096,
    files: 1,
    partial: false,
    freeBytes,
    totalBytes: 100 * 1024 ** 3,
    freeInodes: null,
    totalInodes: null,
  });

  it('measures the real directory into one line', () => {
    const dir = dataDir();
    fill(dir);
    const s = sink();
    logDiskUse(dir, s.log);
    // The test box's volume may be nearly full itself; either way one line.
    expect(s.info.length + s.warn.length).toBe(1);
    expect([...s.info, ...s.warn][0]).toMatch(/^disk( low)?: data [\d.]+ KB in 5 files \(assets /);
  });

  it('logs a roomy volume as information', () => {
    const s = sink();
    logDiskUse('/data', s.log, () => measured(50 * 1024 ** 3));
    expect(s.warn).toEqual([]);
    expect(s.info).toEqual([
      'disk: data 4.0 KB in 1 files (replays 4.0 KB), volume 50.0 GB free of 100.0 GB (50%)',
    ]);
  });

  it('logs a nearly full volume as a warning', () => {
    const s = sink();
    logDiskUse('/data', s.log, () => measured(5 * 1024 ** 3));
    expect(s.info).toEqual([]);
    expect(s.warn).toHaveLength(1);
    expect(s.warn[0]?.startsWith('disk low: ')).toBe(true);
  });

  it('never throws: a failed measure is one warning', () => {
    const s = sink();
    logDiskUse('/data', s.log, () => {
      throw new Error('EIO');
    });
    expect(s.info).toEqual([]);
    expect(s.warn).toEqual(['disk: could not be measured (EIO)']);
  });
});

describe('formatBytes', () => {
  it('reads in the unit that fits', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5.5 * 1024 ** 3)).toBe('5.5 GB');
  });
});
