// Structural gate for the recorded sound bank (src/game/sfx_bank.ts over
// public/sfx/). The manifest degrades silently in both directions: a
// listed file that is not on disk plays the synthesis forever, and a
// rendered file that is not listed ships for nothing. Both are caught
// here, along with the palette coverage (every cast and attack sound a
// forged creator can pick has a recording) and the size budget.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { castSoundOf } from '../src/game/champion_sounds';
import { SFX_BANK } from '../src/game/sfx_bank';
import { beatFallback, trailEnd } from '../src/game/spell_audio';
import { RISE_MS as DOME_RISE_MS, RIPPLE_MS } from '../src/render/stillward_dome';
import { spellVisualOf } from '../src/render/vfx/catalog';
import { ERUPTION_MS } from '../src/render/vfx/dain_emberfall';
import { CLASH_AT_MS, CLASH_MS, SHARDS_MS } from '../src/render/vfx/dain_flurry';
import { LANDING_MS, WARD_SINK_MS, WARD_THROW_MS } from '../src/render/vfx/dain_guard';
import { OVERGROWTH_MS } from '../src/render/vfx/sylra_fx';
import { CLASP_MS, OPEN_MS, RISE_MS } from '../src/render/vfx/ysmer_stead';
import { CHAMPION_LIST } from '../src/sim/content/champions';
import { ATTACK_SOUNDS, CAST_SOUNDS } from '../src/sim/content/sounds';
import { STILLWARD_SECONDS } from '../src/sim/content/stillward';

const DIR = join(process.cwd(), 'public', 'sfx');
const FILE_MAX_KB = 80;
// The bank loads at low priority behind the map and the bodies; a champion's
// casts add about 100 KB of it.
const BANK_MAX_KB = 3200;

// Duration in the Ogg end-of-stream granule, without a decoder.
function seconds(file: string) {
  const bytes = readFileSync(join(DIR, file));
  let at = bytes.lastIndexOf(Buffer.from('OggS'));
  while (at > 0 && (bytes[at + 5]! & 0x04) === 0)
    at = bytes.lastIndexOf(Buffer.from('OggS'), at - 1);
  expect(at, file).toBeGreaterThan(0);
  const rate = bytes.readUInt32LE(bytes.indexOf(Buffer.from('vorbis')) + 11);
  return Number(bytes.readBigUInt64LE(at + 6)) / rate;
}

describe('the recorded sound bank', () => {
  it('gives each roster cast distinct takes and leaves explicit picks in control', () => {
    const calls = new Set<string>();
    const recordings = new Set<string>();
    for (const c of CHAMPION_LIST) {
      for (const [key, ability] of Object.entries(c.abilities)) {
        const tag = `${c.id}_${key}`;
        const call = castSoundOf(ability, tag);
        expect(castSoundOf({ ...ability, sound: 'ward' }, tag)).toBe('ward');
        expect(calls.has(call), tag).toBe(false);
        calls.add(call);
        const takes = SFX_BANK[`cast_${call}`] ?? [];
        expect(takes.length, tag).toBeGreaterThanOrEqual(2);
        for (const file of takes) {
          const hash = createHash('sha256')
            .update(readFileSync(join(DIR, file)))
            .digest('hex');
          expect(recordings.has(hash), file).toBe(false);
          recordings.add(hash);
          if (ability.windup) expect(seconds(file), file).toBeLessThanOrEqual(ability.windup);
        }
        if (ability.windup) {
          const firing = spellVisualOf(tag)?.releaseSfx;
          expect(firing && SFX_BANK[firing]?.length, tag).toBeGreaterThan(0);
        }
        expect(!!trailEnd(tag), tag).toBe(ability.spec.kind === 'skillshot');
      }
    }
    for (const beat of Object.keys(beatFallback)) expect(SFX_BANK[beat], beat).toBeDefined();
    expect(trailEnd('ashvyn_A')).toBeUndefined();
    expect(trailEnd(null)).toBeUndefined();
  });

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
    // Cinder Guard's three beats, as his guard comes and goes.
    for (const id of ['guard_land', 'cinder_break', 'guard_sink'])
      expect(played.get(id), id).toBe('embers.ts');
    // Overgrowth's roots tearing up where Sylra's seed bursts.
    expect(played.get('wildroot_burst')).toBe('sylra_fx.ts');
    // Ember Flurry's cinder breaking on the struck body, and In My Stead's
    // lanterns coming up and opening.
    expect(played.get('flurry_blow')).toBe('dain_flurry.ts');
    for (const id of ['stead_rise', 'stead_open'])
      expect(played.get(id), id).toBe('ysmer_stead.ts');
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

  // Cinder Guard's beats: the landing outlasts its wall of flame while the
  // ground cools, the slabs land with the throw, and the sink ends with them.
  // Ember Flurry's cast covers the clash and the kindling, its blow the thrown
  // rock. A lantern rings on past the moment it shuts, and opens until its
  // iron is gone. The Stillward shuts well before its dome is spent, and one
  // shot's break is short enough to hear the next.
  it.each([
    ['guard_land', LANDING_MS + 400, 2 * LANDING_MS + 100],
    ['cinder_break', WARD_THROW_MS - 50, WARD_THROW_MS + 10],
    ['guard_sink', WARD_SINK_MS - 50, WARD_SINK_MS + 10],
    ['cast_ember_flurry', CLASH_AT_MS + CLASH_MS, CLASH_AT_MS + CLASH_MS + 300],
    ['flurry_blow', SHARDS_MS, SHARDS_MS + 250],
    ['stead_rise', RISE_MS + CLASP_MS, RISE_MS + CLASP_MS + 250],
    ['stead_open', OPEN_MS, OPEN_MS + 250],
    ['still_raise', 2 * DOME_RISE_MS, 1000 * STILLWARD_SECONDS * 0.4],
    ['still_break', RIPPLE_MS * 0.5, RIPPLE_MS],
  ])('fits %s to its beat, with two takes', (id, least, most) => {
    const takes = SFX_BANK[id] ?? [];
    expect(takes.length).toBeGreaterThan(1);
    for (const file of takes) {
      expect(1000 * seconds(file), file).toBeGreaterThanOrEqual(least);
      expect(1000 * seconds(file), file).toBeLessThanOrEqual(most);
    }
  });

  // A made ultimate's call ends before its fuse, so the impact lands clean,
  // and what stays behind runs with the eruption, and no longer.
  it.each([
    ['dain', 'emberfall', 'emberfall_impact', ERUPTION_MS],
    ['sylra', 'wildroot', 'wildroot_burst', OVERGROWTH_MS],
  ])('fits %s R to its beats: %s before the fuse, %s with the eruption', (id, cast, hit, ms) => {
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

describe('the game mix', () => {
  it('covers every event and cast with a mono take', () => {
    const source = readFileSync('src/game/sfx.ts', 'utf8');
    const names = source.slice(
      source.indexOf('export type SfxName'),
      source.indexOf('export interface AudioBus'),
    );
    for (const [, name] of names.matchAll(/\| '([a-z_]+)'/g)) {
      expect(SFX_BANK[name!], name).toBeDefined();
    }
    for (const file of Object.values(SFX_BANK).flat()) {
      const bytes = readFileSync(join(DIR, file));
      const info = bytes.indexOf(Buffer.from('vorbis'));
      expect(info, file).toBeGreaterThan(0);
      expect(bytes[info + 10], file).toBe(1);
    }
  });
});
