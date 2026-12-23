// Every door that takes a skin refuses a locked one (CONTEXT.md: Earned
// skin). The battle royale's is pinned in royale_service.test.ts.

import { describe, expect, it } from 'vitest';
import { fillWithBots } from '../server/bot_fill';
import { BotStore } from '../server/bot_store';
import { type BotDeps, createBot, saveBot } from '../server/bots';
import type { MatchPick } from '../server/match';
import { Matchmaker } from '../server/matchmaker';
import { royaleSeats } from '../server/royale_seats';
import { skinDoor } from '../server/skin_door';
import { repaintSkin, zoneRecord } from '../server/snapshot';
import { earnedSkinIndex } from '../src/sim/content/skins';
import type { Unit } from '../src/sim/unit';
import { thornfrayHarness } from './thornfray_harness';

const door = skinDoor((owner) =>
  owner === 7 ? { champions: {}, skins: ['dain'] } : { champions: {} },
);

describe('the doors', () => {
  it('5v5 select and private lobbies: a locked skin falls back to the default', () => {
    const picked: MatchPick[][] = [];
    const mm = new Matchmaker(
      () => {},
      (picks) => picked.push(picks),
      undefined,
      { resolveSkin: (clientId, champion, skin) => door(clientId, champion, skin) },
    );
    mm.addToQueue(1, 'ash', 0);
    mm.addToQueue(7, 'bea', 0);
    mm.startNow(1, 0);
    mm.pick(1, 'dain', ['riftstep', 'sear'], 4);
    mm.pick(7, 'dain', ['riftstep', 'sear'], 4);
    expect(picked[0]!.find((p) => p.clientId === 1)!.skin).toBe(0);
    expect(picked[0]!.find((p) => p.clientId === 7)!.skin).toBe(4);
  });

  it('a matchmaker with nobody to ask wears nothing earned', () => {
    const picked: MatchPick[][] = [];
    const mm = new Matchmaker(
      () => {},
      (picks) => picked.push(picks),
    );
    mm.addToQueue(7, 'bea', 0);
    mm.startNow(7, 0);
    mm.pick(7, 'dain', ['riftstep', 'sear'], 4);
    expect(picked[0]!.find((p) => p.clientId === 7)!.skin).toBe(0);
  });

  it('a bot is dressed in what its owner earned, made or saved', () => {
    let n = 0;
    const deps: BotDeps = {
      store: new BotStore(':memory:'),
      newId: () => `bot_${(++n).toString(16).padStart(16, '0')}`,
      wearable: door,
    };
    const make = (owner: number) => {
      const out = createBot(deps, owner, { name: 'Vigil', championId: 'dain', skin: 4 });
      if (!out.ok) throw new Error(out.error);
      return out.bot;
    };
    const locked = make(1);
    expect(locked.skin).toBe(0);
    expect(make(7).skin).toBe(4);
    const saved = saveBot(deps, 1, { id: locked.id, skin: 4 });
    expect(saved.ok && saved.bot.skin).toBe(0);
  });

  it('Thornfray', () => {
    const skinSeated = (wearable?: typeof door) => {
      const h = thornfrayHarness({ wearable });
      const a = h.connect(7, 'bea');
      h.say(a, {
        t: 'thornfray',
        game: 'last_standing',
        championId: 'dain',
        sigils: ['zephyr', 'sear'],
        skin: 4,
      });
      for (let i = 0; i < 1200 && !h.fake.picks.length; i++) h.step(1);
      return h.fake.picks[0]!.find((p) => p.name === 'bea')!.skin;
    };
    expect(skinSeated()).toBe(0);
    expect(skinSeated(door)).toBe(4);
  });
});

describe('house bots', () => {
  it('wear an earned skin now and then, and the free ones as before', () => {
    let earned = 0;
    let bots = 0;
    for (let seed = 1; seed <= 40; seed++)
      for (const s of royaleSeats([], seed)) {
        bots++;
        if (s.skin === earnedSkinIndex(s.championId)) earned++;
        else expect(s.skin).toBeLessThan(4);
      }
    expect(earned / bots).toBeGreaterThan(0.05);
    expect(earned / bots).toBeLessThan(0.12);

    earned = 0;
    bots = 0;
    for (let seed = 1; seed <= 200; seed++)
      for (const p of fillWithBots([], seed)) {
        bots++;
        if (p.skin === earnedSkinIndex(p.championId)) earned++;
        else expect(p.skin).toBeLessThan(3);
      }
    expect(earned / bots).toBeGreaterThan(0.05);
    expect(earned / bots).toBeLessThan(0.12);
  });
});

describe('the wire', () => {
  const caster = (championId: string, skin: number) => ({ championId, skin }) as unknown as Unit;

  it('names a skin only when it repaints what the caster throws', () => {
    expect(repaintSkin(caster('dain', 4))).toBe(4);
    expect(repaintSkin(caster('dain', 1))).toBeUndefined();
    expect(repaintSkin(undefined)).toBeUndefined();
    const zone = { id: 4, team: 0, pos: { x: 1, z: 3 }, radius: 2, vfx: null } as never;
    expect(zoneRecord(zone, repaintSkin(caster('dain', 4))).sk).toBe(4);
    expect('sk' in zoneRecord(zone, repaintSkin(caster('dain', 0)))).toBe(false);
  });
});
