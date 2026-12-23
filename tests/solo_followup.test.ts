// Compare one voluntary follow-up in a standing public Solo, using
// snapshots for orders and server events only for the outcome.
import { expect, it } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch } from '../server/royale_match';
import { ClientWorld } from '../src/net/client_world';
import { graftOfferKey } from '../src/net/graft_choice';
import type { Sim } from '../src/sim/sim';
import { DT, TICK_RATE } from '../src/sim/types';
import { availableFoe, OpeningDuel } from '../src/ui/opening_duel';
import { outsideLight } from '../src/ui/royale_text';
import type { Snap } from './royale_contract_fixture';
import { loadPlanet } from './royale_planet';

// The three paths are identical until a confirmed, nonlethal combo.
// Hold keeps auto-attacking. Jab responds only to the next Q prompt.
// Guide also presses E if offered. Neither chooses a new opponent.
type Choice = 'hold' | 'jab' | 'guide';

function run(seed: number, choice: Choice, delay = 6, pick = true) {
  const match = new RoyaleMatch(1, seed, 'respawn', [], royaleFactory(loadPlanet));
  while (match.sim.time < 40) match.tick();
  const p = match.takeBotSeat({
    clientId: 2,
    owner: -2,
    name: 'visitor',
    guest: true,
    newcomer: true,
    pick: { championId: 'dain', sigils: ['riftstep', 'mend'], skin: 0 },
  })!;
  const client = new ClientWorld(() => {}, (match.sim as unknown as Sim).map);
  client.applyServer({
    t: 'match_start',
    selfUnitId: p.unitId,
    team: p.team,
    dropIn: true,
    teams: 50,
    royale: { v: 'respawn', seats: 50 },
  });
  const guide = new OpeningDuel();
  const loaded = 3 * TICK_RATE;
  const start = delay * TICK_RATE;
  let last = -Infinity;
  let combo = -1;
  let focus: number | null = null;
  let held = false;
  let sent = -1;
  let seen = -1;
  let kill = -1;
  let lost = -1;
  let fall = -1;

  let second = -1;
  let targetHp = -1;
  let used = false;
  let again = -1;
  let ready = -1;
  let jab = false;
  let direct = false;
  let third = false;
  let advised = false;
  let extra = false;
  let damage5 = 0;
  let graft: string | null = null;
  for (let i = 1; i <= 30 * TICK_RATE; i++) {
    const events = match.tick();
    const snap = match.snapshotFor(2, events) as Snap;
    client.applyServer(snap);
    if (i === loaded) match.markLoaded(2);
    if (i < loaded) continue;
    const u = client.units.get(p.unitId)!;
    if (i === loaded) expect(u.championId).toBe('dain');
    const hits = snap.events.filter((e) => e.e === 'dmg');
    const falls = snap.events.filter((e) => e.e === 'death');
    // The held Grafts persist across delta snapshots just as on the HUD.
    const r = client.royaleView();
    if (pick && i === loaded + TICK_RATE && r?.offer) {
      graft = r.offer.c[0];
      match.handleCommand(2, {
        t: 'graft',
        pick: 0,
        offer: graftOfferKey(r.offer.c, r.offer.u, r.gr?.length ?? 0),
      });
      expect(p.stats.firstGraftTick).toBe(match.sim.tickCount);
    }
    if (sent >= 0 && snap.events.some((e) => e.e === 'cast' && e.unitId === u.id && e.k === 'E'))
      used = true;
    if (u.dead || falls.some((f) => f.unitId === u.id)) fall = i;
    if (focus !== null && kill < 0 && lost < 0) {
      let dealt = false;
      let other = false;
      let strike = false;
      let magic = false;
      for (const e of events) {
        if (e.type !== 'damage' || e.targetId !== focus || e.amount <= 0) continue;
        if (e.sourceId !== u.id) {
          other = true;
          third = true;
          continue;
        }
        dealt = true;
        if (i - combo <= 5 * TICK_RATE) damage5 += e.amount - (e.overkill ?? 0);
        if (e.strike) strike = true;
        if (e.dtype === 'magic') magic = true;
      }
      if (used && strike && magic && i - sent <= 3 * TICK_RATE) extra = true;
      if (again >= 0 && hits.some((e) => e.targetId === focus && e.q && e.amount > 0)) jab = true;
      if (hits.some((e) => e.targetId === focus && e.strike) && second < 0) second = i;
      const end = falls.find((e) => e.unitId === focus);
      if (end) {
        if (end.killerId === u.id) {
          kill = i;
          direct = dealt && !other;
        } else lost = i;
      }
    }
    if (fall >= 0 || i === 30 * TICK_RATE) break;
    // Keep observing the first life after the target falls, with no further orders.
    if (kill >= 0 || lost >= 0) continue;
    const done = guide.step(client, u, (i - loaded) * DT, hits, falls, 'mouse');
    if (done !== null) {
      combo = i;
      if (!availableFoe(client, u, done)) break;
      focus = done;
      held = u.attackTargetId === focus;
      const target = client.units.get(focus)!;

      targetHp = Math.round(target.hp);
    }
    if (focus !== null) {
      // Respond after 400 ms of the same continuously available prompt.
      // No response during the Dusk warning or after a target change.
      const offer = r && outsideLight(u.pos, r.dusk) === false ? guide.frame?.follow : undefined;
      if (offer === 'E') advised = true;
      if (choice === 'guide' && sent < 0 && offer === 'E') {
        if (seen < 0) seen = i;
        if (i - seen >= 8) {
          match.handleCommand(2, { t: 'cast', key: 'E', ...u.pos });
          sent = i;
        }
      } else if (sent < 0) seen = -1;
      if (choice !== 'hold' && again < 0 && offer === 'Q') {
        if (ready < 0) ready = i;
        if (i - ready >= 8) {
          const foe = client.units.get(focus)!;
          match.handleCommand(2, { t: 'cast', key: 'Q', ...foe.pos });
          again = i;
        }
      } else ready = -1;
      continue;
    }
    const f = guide.frame;
    if (!f || i < start || i - last < 8) continue;
    if (f.need !== 'strike' && f.qReady)
      match.handleCommand(2, { t: 'cast', key: 'Q', ...client.units.get(f.targetId)!.pos });
    else if (u.attackTargetId !== f.targetId)
      match.handleCommand(2, { t: 'attack', targetId: f.targetId });
    else continue;
    last = i;
  }
  return {
    seed,
    choice,
    delay,
    graft,
    combo,
    focus,
    held,
    seen,
    sent,
    kill,
    lost,
    fall,

    second,
    targetHp,
    advised,
    used,
    again,
    jab,
    extra,
    direct,
    third,
    damage5: Math.round(damage5),
  };
}
it('uses the first Graft, follows Dain’s jab through a second strike and hits the same bot', () => {
  const follow = run(110, 'guide');
  expect(follow.graft).toBeTruthy();
  expect(follow.held).toBe(true);
  expect(follow.sent).toBeGreaterThan(follow.combo);
  expect(follow.used).toBe(true);
  expect(follow.extra).toBe(true);
  expect(follow.again).toBeGreaterThan(follow.second);
  expect(follow.jab).toBe(true);
});

if (process.env.COL_FOLLOW_BENCH === '1') {
  it('compares only paths sharing the very same live combo, target and first Graft', () => {
    const delay = Number(process.env.COL_FOLLOW_DELAY ?? 6);
    const choices: Choice[] = ['jab', 'guide'];
    const pick = process.env.COL_FOLLOW_NO_PICK !== '1';
    for (let i = 0; i < Number(process.env.COL_FOLLOW_COUNT ?? 20); i++) {
      const seed = i + Number(process.env.COL_FOLLOW_START ?? 201);
      const base = run(seed, 'hold', delay, pick);
      console.log(JSON.stringify(base));
      if (base.focus === null) continue;
      for (const choice of choices) {
        const result = run(seed, choice, delay, pick);
        expect(result.combo).toBe(base.combo);
        expect(result.focus).toBe(base.focus);
        expect(result.graft).toBe(base.graft);
        expect(result.targetHp).toBe(base.targetHp);
        expect(result.held).toBe(base.held);
        if (choice === 'guide') expect(result.advised).toBe(base.advised);
        if (result.again >= 0) {
          expect(result.second).toBeGreaterThan(result.combo);
          expect(result.again).toBeGreaterThan(result.second);
        }
        if (result.sent >= 0) expect(result.used).toBe(true);
        console.log(JSON.stringify(result));
      }
    }
  }, 300000);
}
