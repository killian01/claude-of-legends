import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attackSoundOf,
  castSoundOf,
  contactSoundOf,
  receivedDamageSound,
  windupSoundOf,
} from '../src/game/champion_sounds';
import { audioBus, playCastSfx, playSfx } from '../src/game/sfx';
import { preloadSfxBank, resetSfxBank, SFX_BANK } from '../src/game/sfx_bank';
import { CHAMPION_LIST } from '../src/sim/content/champions';

afterEach(() => {
  resetSfxBank();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('duel audio', () => {
  it('scales incoming hits with the share of maximum health lost', () => {
    expect(receivedDamageSound(39, 1000)).toBe('hurt_light');
    expect(receivedDamageSound(40, 1000)).toBe('hurt');
    expect(receivedDamageSound(119, 1000)).toBe('hurt');
    expect(receivedDamageSound(120, 1000)).toBe('hurt_heavy');
    expect(receivedDamageSound(120, 4000)).toBe('hurt_light');
    for (const id of ['hurt_light', 'hurt', 'hurt_heavy']) {
      expect(SFX_BANK[id]?.length).toBeGreaterThan(1);
    }
  });

  it('each weapon, contact and cast has a recorded voice', () => {
    for (const c of CHAMPION_LIST) {
      const weapon = attackSoundOf(c, false);
      expect(SFX_BANK[windupSoundOf(c, false).name], c.id).toBeDefined();
      expect(SFX_BANK[weapon], c.id).toBeDefined();
      expect(SFX_BANK[contactSoundOf(weapon)], c.id).toBeDefined();
      for (const [key, def] of Object.entries(c.abilities)) {
        const tag = `${c.id}_${key}`;
        expect(SFX_BANK[`cast_${castSoundOf(def, tag)}`], tag).toBeDefined();
      }
    }
  });

  it('keeps an explicit weapon choice and separates the swing from the blow', () => {
    expect(windupSoundOf({ id: 'ashvyn' }, false).name).toBe('cast_barb');
    expect(windupSoundOf({ id: 'fenn' }, false).name).toBe('weapon_air');
    expect(windupSoundOf({ id: 'fenn', attackSound: 'dagger' }, false).name).toBe('dagger');
    expect(windupSoundOf({ id: 'korrath' }, false).pitch).toBeLessThan(
      windupSoundOf({ id: 'fenn' }, false).pitch,
    );
  });

  it('uses the recordings with pan and pitch, protects local cues and alternates takes', async () => {
    const recordings: { buffer: string; playbackRate: { value: number } }[] = [];
    const pans: { value: number }[] = [];
    const node = () => ({
      connect() {},
      gain: { value: 0 },
      threshold: { value: 0 },
      ratio: { value: 0 },
      knee: { value: 0 },
      delayTime: { value: 0 },
      frequency: { value: 0 },
    });
    class Context {
      state = 'running';
      destination = {};
      createDynamicsCompressor = node;
      createGain = node;
      createDelay = node;
      createBiquadFilter = node;
      async decodeAudioData(data: ArrayBuffer) {
        return new TextDecoder().decode(data);
      }
      createBufferSource() {
        const src = {
          buffer: '',
          playbackRate: { value: 1 },
          connect() {},
          start() {
            recordings.push(src);
          },
        };
        return src;
      }
      createStereoPanner() {
        const pan = { value: 0 };
        pans.push(pan);
        return { pan, connect() {} };
      }
    }
    vi.stubGlobal('AudioContext', Context);
    vi.stubGlobal('window', { addEventListener() {} });
    vi.stubGlobal(
      'fetch',
      async (url: string) =>
        new Response(url, {
          status: /\/sfx\/(cut_hit|cast_twin|cast_eclipse|cast|still_raise|stead_rise)_\d/.test(url)
            ? 200
            : 404,
        }),
    );
    const b = audioBus()!;
    await preloadSfxBank(b);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(performance, 'now').mockReturnValue(40);
    playSfx('cut_hit', 0.3, { pan: -0.49 });
    playSfx('cut_hit', 0.26);
    playSfx('cut_hit', 1, { pitch: 1.2, pan: 0.55 });
    playCastSfx('twin', 0.43, -0.21);
    playCastSfx('twin');
    vi.mocked(performance.now).mockReturnValue(2000);
    playCastSfx('eclipse');
    expect(recordings.at(-1)?.playbackRate.value).toBe(1);
    expect(recordings.map((r) => r.buffer)).toEqual([
      '/sfx/cut_hit_1.ogg',
      '/sfx/cut_hit_2.ogg',
      '/sfx/cast_twin_1.ogg',
      '/sfx/cast_twin_2.ogg',
      '/sfx/cast_eclipse_1.ogg',
    ]);
    expect(recordings[1]?.playbackRate.value).toBeCloseTo(1.2 * 0.96);
    // Another's Stillward: the sigil's whoosh, of the same frame, does not
    // silence the dome's own sound. In My Stead's two lanterns are both heard.
    recordings.splice(0);
    vi.mocked(performance.now).mockReturnValue(4000);
    playSfx('cast', 0.7);
    playSfx('still_raise', 0.7);
    playSfx('stead_rise', 0.8);
    playSfx('stead_rise', 0.6);
    expect(recordings.map((r) => r.buffer)).toEqual([
      '/sfx/cast_1.ogg',
      '/sfx/still_raise_1.ogg',
      '/sfx/stead_rise_1.ogg',
      '/sfx/stead_rise_2.ogg',
    ]);
    // A dome raised at the edge of hearing never silences the one beside you,
    // while a second as near is still held back.
    vi.mocked(performance.now).mockReturnValue(6000);
    recordings.splice(0);
    playSfx('still_raise', 0.03);
    playSfx('still_raise', 0.7);
    playSfx('still_raise', 0.7);
    expect(recordings).toHaveLength(2);
    expect(pans.map((p) => p.value)).toEqual([-0.49, 0.55, -0.21]);
  });
});

it('bounds concurrent SFX loads, survives a missing take and exposes first takes immediately', async () => {
  let active = 0,
    peak = 0;
  let early = false;
  const { sfxBankReady, SFX_WORKERS } = await import('../src/game/sfx_bank');
  vi.stubGlobal('fetch', async (url: string) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (url.endsWith('warden_swing_1.ogg')) throw new Error('unavailable');
    if (url.endsWith('warden_swing_2.ogg')) early = sfxBankReady('gold');
    return new Response(url);
  });
  const bus = {
    ctx: { decodeAudioData: async (data: ArrayBuffer) => data },
  } as unknown as NonNullable<ReturnType<typeof audioBus>>;
  const loading = preloadSfxBank(bus);
  expect(preloadSfxBank(bus)).toBe(loading);
  await loading;
  expect(peak).toBe(SFX_WORKERS);
  expect(early).toBe(true);
  expect(sfxBankReady('warden_swing')).toBe(true);
});
