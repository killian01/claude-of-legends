// What the data directory holds on disk, by part, and what the volume
// under it has left: one line at boot and once a day, so a disk that
// fills is read in the server log as the game's own data growing (and
// which part) or as something else on the volume (images, build cache).
// A full disk refuses every save (accounts, points, replays), so the
// line warns before it gets there.
//
// Synchronous, on the thread that steps matches: each part's walk is
// capped in entries so a huge tree costs a bounded hitch (a single huge
// directory is still listed whole), and the line says when it stopped
// short. Sizes are the space files take on disk (blocks), not their
// length, so the total compares with the volume's own count. A volume can
// also refuse writes with free bytes left when it runs out of inodes, so
// both are read.

import { type Dirent, lstatSync, readdirSync, statfsSync } from 'node:fs';
import path from 'node:path';

export interface DiskPart {
  // A top-level entry of the data directory: a file, or a directory with
  // everything under it.
  name: string;
  bytes: number;
  files: number;
  // This part's walk met its cap: its numbers are a floor.
  partial: boolean;
}

export interface DiskUse {
  parts: DiskPart[];
  bytes: number;
  files: number;
  // The walk met its entry cap: the totals are a floor.
  partial: boolean;
  // The volume the directory sits on, or null when it cannot be read.
  freeBytes: number | null;
  totalBytes: number | null;
  // Inodes, the same way: null when the volume does not count them.
  freeInodes: number | null;
  totalInodes: number | null;
}

// Entries visited in one part before its walk stops: a data directory
// holds a few hundred files (replays are capped), so this is far above
// normal. Each top-level part has its own, so one big part never hides
// another.
export const WALK_CAP = 20_000;
// Below this share of the volume free, the line is a warning.
export const LOW_FREE_SHARE = 0.1;

export function measureDataDir(dir: string, cap = WALK_CAP): DiskUse {
  const parts: DiskPart[] = [];
  let top: Dirent[] = [];
  try {
    top = readdirSync(dir, { withFileTypes: true });
  } catch {
    // A missing data directory holds nothing yet.
  }
  for (const e of top) {
    const part: DiskPart = { name: e.name, bytes: 0, files: 0, partial: false };
    addEntry(path.join(dir, e.name), part, { left: cap });
    parts.push(part);
  }
  parts.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  let freeBytes: number | null = null;
  let totalBytes: number | null = null;
  let freeInodes: number | null = null;
  let totalInodes: number | null = null;
  try {
    const fs = statfsSync(dir);
    freeBytes = Number(fs.bavail) * Number(fs.bsize);
    totalBytes = Number(fs.blocks) * Number(fs.bsize);
    if (Number(fs.files) > 0) {
      freeInodes = Number(fs.ffree);
      totalInodes = Number(fs.files);
    }
  } catch {
    // Not there, or a platform without statfs: the line says so.
  }
  return {
    parts,
    bytes: parts.reduce((s, p) => s + p.bytes, 0),
    files: parts.reduce((s, p) => s + p.files, 0),
    partial: parts.some((p) => p.partial),
    freeBytes,
    totalBytes,
    freeInodes,
    totalInodes,
  };
}

// Sizes by lstat: a link is counted as itself and never followed, so a
// link back up the tree cannot send the walk round in circles.
function addEntry(file: string, part: DiskPart, budget: { left: number }): void {
  if (budget.left <= 0) {
    part.partial = true;
    return;
  }
  budget.left -= 1;
  let st: ReturnType<typeof lstatSync>;
  try {
    st = lstatSync(file);
  } catch {
    return; // Gone between the listing and the look.
  }
  if (!st.isDirectory()) {
    part.bytes += onDisk(st);
    part.files += 1;
    return;
  }
  let names: string[];
  try {
    names = readdirSync(file);
  } catch {
    return;
  }
  for (const name of names) addEntry(path.join(file, name), part, budget);
}

// The space a file takes: its blocks (512 bytes each, whatever the
// volume's block size), or its length where blocks are not counted.
function onDisk(st: { size: number; blocks: number }): number {
  return Number.isFinite(st.blocks) && st.blocks > 0 ? st.blocks * 512 : st.size;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

// The line, and whether it is a warning: the data directory's total and
// its biggest parts (a directory with its file count), then the volume.
export function diskLine(use: DiskUse, top = 5): { line: string; low: boolean } {
  const shown = use.parts
    .slice(0, top)
    .map((p) => `${p.name} ${formatBytes(p.bytes)}${p.files === 1 ? '' : ` in ${p.files} files`}`);
  const rest = use.parts.length - shown.length;
  if (rest > 0) shown.push(`${rest} more`);
  const data =
    `data ${use.partial ? 'at least ' : ''}${formatBytes(use.bytes)} in ${use.files} files` +
    (shown.length > 0 ? ` (${shown.join(', ')})` : '');
  if (use.freeBytes === null || use.totalBytes === null || use.totalBytes <= 0) {
    return { line: `disk: ${data}, volume unknown`, low: false };
  }
  const share = use.freeBytes / use.totalBytes;
  const inodeShare =
    use.freeInodes !== null && use.totalInodes !== null ? use.freeInodes / use.totalInodes : null;
  const low = share < LOW_FREE_SHARE || (inodeShare !== null && inodeShare < LOW_FREE_SHARE);
  // Floored, so a line marked low never prints a share at the line.
  const pct = (x: number) => `${Math.floor(x * 100)}%`;
  const volume =
    `volume ${formatBytes(use.freeBytes)} free of ${formatBytes(use.totalBytes)} (${pct(share)})` +
    (inodeShare === null ? '' : `, inodes ${pct(inodeShare)} free`);
  return { line: `disk${low ? ' low' : ''}: ${data}, ${volume}`, low };
}

// Measures and logs: a warning goes to the error stream when the volume
// is nearly full. Never throws: a log line is not worth a crash.
export function logDiskUse(
  dir: string,
  log: { info: (line: string) => void; warn: (line: string) => void } = {
    info: (line) => console.log(line),
    warn: (line) => console.error(line),
  },
  measure: (dir: string) => DiskUse = measureDataDir,
): void {
  try {
    const { line, low } = diskLine(measure(dir));
    (low ? log.warn : log.info)(line);
  } catch (err) {
    log.warn(`disk: could not be measured (${(err as Error).message})`);
  }
}
