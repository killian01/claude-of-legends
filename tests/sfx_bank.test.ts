// Structural gate for the recorded sound bank (src/game/sfx_bank.ts over
// public/sfx/). The manifest degrades silently in both directions: a
// listed file that is not on disk plays the synthesis forever, and a
// rendered file that is not listed ships for nothing. Both are caught
// here, along with the palette coverage (every cast and attack sound a
// forged creator can pick has a recording) and the size budget.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SFX_BANK } from '../src/game/sfx_bank';
import { ERUPTION_MS } from '../src/render/vfx/dain_fx';
import { OVERGROWTH_MS } from '../src/render/vfx/sylra_fx';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { ATTACK_SOUNDS, CAST_SOUNDS } from '../src/sim/content/sounds';

const DIR = join(process.cwd(), 'public', 'sfx');
const FILE_MAX_KB = 80;
const BANK_MAX_KB = 3000;

describe('the recorded sound bank', () => {
  it('lists exactly the recordings on disk', () => {
    const listed = Object.values(SFX_BANK).flat().sort();
    const onDisk = readdirSync(DIR)
      .filter((f) => f.endsWith('.ogg'))
      .sort();
    expect(listed).toEqual(onDisk);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('covers the whole palette a forged creator picks from', () => {
    for (const s of CAST_SOUNDS) expect(SFX_BANK[`cast_${s.id}`]?.length ?? 0).toBeGreaterThan(0);
    for (const s of ATTACK_SOUNDS) expect(SFX_BANK[s.id]?.length ?? 0).toBeGreaterThan(0);
    // The combat sounds every match plays.
    for (const id of ['hit', 'impact', 'towershot', 'cast']) {
      expect(SFX_BANK[id]?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('stays inside the size budget', () => {
    let total = 0;
    for (const file of Object.values(SFX_BANK).flat()) {
      const size = statSync(join(DIR, file)).size;
      expect(size, file).toBeLessThan(FILE_MAX_KB * 1024);
      total += size;
    }
    expect(total).toBeLessThan(BANK_MAX_KB * 1024);
    expect(existsSync(join(DIR, 'CREDITS.md'))).toBe(true);
  });

  it('has a recording for every sound an effect plays on its beat', () => {
    const dir = join(process.cwd(), 'src', 'render', 'vfx');
    const played = new Map<string, string>();
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const text = readFileSync(join(dir, f), 'utf8');
      for (const m of text.matchAll(/onSound\(\s*'([a-z_]+)'/g)) played.set(m[1]!, f);
    }
    // Blazing Jab's burst where Dain stops.
    expect(played.get('firefist_hit')).toBe('dain_fx.ts');
    // Emberfall's comet landing, from its detonation in the catalog.
    expect(played.get('emberfall_impact')).toBe('catalog.ts');
    // Overgrowth's roots tearing up where Sylra's seed bursts.
    expect(played.get('wildroot_burst')).toBe('sylra_fx.ts');
    for (const [id, file] of played)
      expect(SFX_BANK[id]?.length ?? 0, `${id} in ${file}`).toBeGreaterThan(1);
  });

  it("gives a made spell's own sound to no other roster spell", () => {
    const owners = (id: string) =>
      CHAMPION_LIST.flatMap((c) =>
        Object.entries(c.abilities)
          .filter(([, a]) => a.sound === id)
          .map(([key]) => `${c.id}_${key}`),
      );
    expect(owners('firefist')).toEqual(['dain_Q']);
    expect(SFX_BANK.cast_firefist?.length ?? 0).toBeGreaterThan(1);
    expect(owners('emberfall')).toEqual(['dain_R']);
    expect(SFX_BANK.cast_emberfall?.length ?? 0).toBeGreaterThan(1);
    expect(owners('wildroot')).toEqual(['sylra_R']);
    expect(SFX_BANK.cast_wildroot?.length ?? 0).toBeGreaterThan(1);
  });

  // A made ultimate's call ends before its fuse, so the impact lands clean,
  // and what stays behind runs with the eruption, and no longer.
  it.each([
    ['dain', 'emberfall', 'emberfall_impact', ERUPTION_MS],
    ['sylra', 'wildroot', 'wildroot_burst', OVERGROWTH_MS],
  ])('fits %s R to its beats: %s before the fuse, %s with the eruption', (id, cast, hit, ms) => {
    // An Ogg file's last page (its end-of-stream flag, 0x04, set) carries
    // its length in samples (its granule).
    const seconds = (file: string) => {
      const bytes = readFileSync(join(DIR, file));
      let at = bytes.lastIndexOf(Buffer.from('OggS'));
      while (at > 0 && (bytes[at + 5]! & 0x04) === 0)
        at = bytes.lastIndexOf(Buffer.from('OggS'), at - 1);
      expect(at, file).toBeGreaterThan(0);
      const rate = bytes.readUInt32LE(bytes.indexOf(Buffer.from('vorbis')) + 11);
      return Number(bytes.readBigUInt64LE(at + 6)) / rate;
    };
    const spec = CHAMPION_LIST.find((c) => c.id === id)?.abilities.R.spec;
    const fuse = spec?.kind === 'zone' ? (spec.detonateDelay ?? 0) : 0;
    expect(fuse).toBeGreaterThan(1);
    const casts = SFX_BANK[`cast_${cast}`] ?? [];
    const hits = SFX_BANK[hit] ?? [];
    expect(casts.length * hits.length).toBeGreaterThan(1);
    for (const file of casts) {
      expect(seconds(file), file).toBeGreaterThan(fuse * 0.8);
      expect(seconds(file), file).toBeLessThan(fuse);
    }
    for (const file of hits) {
      expect(seconds(file), file).toBeGreaterThan(ms / 1000 - 0.2);
      expect(seconds(file), file).toBeLessThanOrEqual(ms / 1000 + 0.01);
    }
  });
});
