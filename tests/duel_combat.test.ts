import { describe, expect, it } from 'vitest';
import { buildRoyaleSnapshot } from '../server/royale_snapshot';
import { buildSnapshot } from '../server/snapshot';
import { ClientWorld } from '../src/net/client_world';
import { personalCombat } from '../src/net/combat_notes';
import type { ServerMsg } from '../src/net/protocol';
import { basis, offset } from '../src/sim/geo';
import { Sim, type SimEvent } from '../src/sim/sim';
import { DuelFeedback } from '../src/ui/duel_feedback';
import { FakeRoyaleSim, near, spot } from './royale_fake';
import { HOME, planetSim } from './sphere_world';

function duel(name: string, gap = 6) {
  const sim = new Sim(21);
  const a = sim.addChampion(0, { x: 75, z: 75 }, name);
  const b = sim.addChampion(1, { x: 75 + gap, z: 75 }, 'sylra');
  a.abilityRanks = { Q: 1, W: 1, E: 1, R: 1 };
  a.level = 6;
  a.holding = true;
  b.holding = true;
  const tick = (n: number) => Array.from({ length: n }, () => sim.tick()).flat();
  return { sim, a, b, tick };
}
function cues(events: SimEvent[], id: number) {
  return personalCombat(events, id, () => true).flatMap((n) => (n.e === 'contact' ? [n.cue] : []));
}
type Snap = Extract<ServerMsg, { t: 'snap' }>;

describe('personal results from a resolved kit', () => {
  it('only confirms the piercing round bonus on a distant target that took bonus damage', () => {
    for (const outcome of ['hit', 'blocked', 'baseKill']) {
      const { sim, a, b, tick } = duel('vesk', 5);
      const far = sim.addChampion(1, { x: 85, z: 75 }, 'dain');
      far.holding = true;
      if (outcome === 'blocked') far.statuses.push({ kind: 'shield', remaining: 900, until: 5 });
      if (outcome === 'baseKill') far.hp = 1;
      expect(sim.castAbility(a.id, 'Q', far.pos)).toBe(true);
      const events = tick(20);
      expect(b.hp).toBeLessThan(b.maxHp);
      const hits = personalCombat(events, a.id, () => true).filter(
        (n) => n.e === 'contact' && n.cue === 'longShot',
      );
      expect(hits).toEqual(
        outcome === 'hit' ? [{ e: 'contact', targetId: far.id, cue: 'longShot' }] : [],
      );
      if (outcome === 'hit') {
        expect(new DuelFeedback().step(1, false, hits, null)?.text).toBe('Q · Long shot bonus');
        expect(personalCombat(events, a.id, () => false)).toEqual([]);
      }
    }
  });

  it('reads the actual flight and dodge across a curved surface', () => {
    for (const stepAside of [false, true]) {
      const sim = planetSim();
      const a = sim.addChampion(0, { ...HOME }, 'ashvyn');
      const b = sim.addChampion(1, offset(HOME, basis(HOME).east, 8), 'dain');
      a.abilityRanks.E = 1;
      a.holding = true;
      b.holding = true;
      expect(sim.castAbility(a.id, 'E', b.pos)).toBe(true);
      sim.tick();
      if (stepAside) b.pos = offset(b.pos, basis(b.pos).north, 3);
      const ev = Array.from({ length: 10 }, () => sim.tick()).flat();
      expect(cues(ev, a.id)).toEqual(stepAside ? ['missE'] : ['pin']);
      expect(cues(ev, b.id)).toEqual(stepAside ? ['dodge'] : []);
    }
  });
  it('reports the strike after windup, never on a canceled swing or a clean escape', () => {
    for (const result of ['strike', 'move', 'dodge']) {
      const { sim, a, b, tick } = duel('korrath', 2);
      sim.orderAttack(a.id, b.id);
      expect(tick(1).some((e) => e.type === 'attack' && e.unitId === a.id)).toBe(true);
      if (result === 'move') sim.orderMove(a.id, 70, 75);
      if (result === 'dodge') b.pos = { x: 83, z: 75 };
      const ev = tick(10);
      const out = buildSnapshot(sim, 0, a.id, new Set(), ev) as Snap;
      expect(out.events.some((e) => e.e === 'dmg' && e.targetId === b.id && e.strike === 1)).toBe(
        result === 'strike',
      );
      expect(cues(ev, b.id)).toEqual(result === 'dodge' ? ['dodge'] : []);
    }
  });
  it('labels empty casts only after a swing, a dash or a delayed blast resolves', () => {
    for (const [name, key] of [
      ['korrath', 'Q'],
      ['dain', 'Q'],
      ['dain', 'R'],
    ] as const) {
      const { sim, a, tick } = duel(name, 20);
      expect(sim.castAbility(a.id, key, { x: 69, z: 75 })).toBe(true);
      expect(cues(tick(1), a.id)).toEqual([]);
      expect(cues(tick(30), a.id)).toEqual([`miss${key}`]);
    }
  });
  it('the long arrow pins, then a dash primes the echo that really lands', () => {
    const { sim, a, b, tick } = duel('ashvyn', 8);
    expect(sim.castAbility(a.id, 'E', b.pos)).toBe(true);
    const hits = tick(7);
    expect(cues(hits, a.id)).toEqual(['pin']);
    expect(sim.castAbility(a.id, 'W', { x: 78, z: 75 })).toBe(true);
    tick(5);
    expect(a.passiveStacks).toBe(2);
    sim.orderAttack(a.id, b.id);
    const attack = tick(24);
    expect(cues(attack, a.id)).toContain('twin');
    const duelHud = new DuelFeedback();
    const see = () => true;
    duelHud.step(0.35, false, personalCombat(hits, a.id, see), null);
    expect(duelHud.step(1.8, false, personalCombat(attack, a.id, see), null)?.text).toBe(
      'Pin + Twinshot',
    );
  });
  it('a short arrow into a rooted opponent only slows even through a broken shield', () => {
    const { sim, a, b, tick } = duel('ashvyn', 3);
    b.statuses.push({ kind: 'root', until: 4 }, { kind: 'shield', remaining: 1, until: 5 });
    sim.castAbility(a.id, 'E', b.pos);
    expect(cues(tick(6), a.id)).toEqual(['slow']);
  });
  it('a dodge needs a genuine threat and an empty flight', () => {
    const { sim, a, b, tick } = duel('ashvyn', 8);
    const other = sim.addChampion(1, { x: 82, z: 80 }, 'dain');
    sim.castAbility(a.id, 'E', b.pos);
    tick(1);
    b.pos = { x: 83, z: 78 };
    const ev = tick(10);
    expect(cues(ev, a.id)).toEqual(['missE']);
    expect(cues(ev, b.id)).toEqual(['dodge']);
    expect(cues(ev, other.id)).toEqual([]);
  });
  it('a body blocking the arrow is not a dodge or a miss', () => {
    const { sim, a, b, tick } = duel('ashvyn', 8);
    sim.addChampion(1, { x: 79, z: 75 }, 'dain');
    sim.castAbility(a.id, 'E', b.pos);
    b.pos = { x: 83, z: 78 };
    const ev = tick(10);
    expect(cues(ev, a.id)).toEqual(['slow']);
    expect(cues(ev, b.id)).toEqual([]);
  });
  it('distinguishes the grip against stone from the plain pull', () => {
    for (const wall of [true, false]) {
      const { sim, a, b, tick } = duel('korrath');
      if (wall) expect(sim.castAbility(a.id, 'W', { x: 82, z: 75 })).toBe(true);
      expect(sim.castAbility(a.id, 'E', b.pos)).toBe(true);
      expect(cues(tick(9), a.id)).toEqual([wall ? 'crush' : 'grip']);
      expect(sim.castAbility(a.id, 'Q', b.pos)).toBe(true);
      expect(cues(tick(9), a.id)).toEqual(['bash']);
    }
  });
  it('reads the actual landing of Earthbreak', () => {
    const { sim, a, b, tick } = duel('korrath');
    expect(sim.castAbility(a.id, 'R', b.pos)).toBe(true);
    expect(cues(tick(22), a.id)).toContain('lift');
  });
  it('signals Heat and the refund together, and only resets on a finish', () => {
    for (const kill of [false, true]) {
      const { sim, a, b, tick } = duel('dain', 2);
      if (kill) b.hp = 15;
      a.passiveStacks = 4;
      expect(sim.castAbility(a.id, 'Q', { x: 82, z: 75 })).toBe(true);
      const ev = tick(9);
      expect(cues(ev, a.id)).toEqual(['heat', kill ? 'reset' : 'hotJab']);
      const mine = personalCombat(ev, a.id, () => true);
      const result = new DuelFeedback().step(sim.time, false, mine, kill ? b.id : null);
      expect(result?.text).toBe(kill ? 'Q · Reset' : 'Hot Jab · Half cooldown back');
      if (kill) {
        expect(cues(ev, a.id)).not.toContain('missQ');
        const incoming = personalCombat(ev, b.id, () => true).find((n) => n.e === 'hurt');
        expect(incoming?.physical).toBeLessThan(17);
        expect(incoming?.physical).toBeGreaterThanOrEqual(15);
      }
    }
  });
  it('calls both regions of Emberfall, including an escape before the explosion', () => {
    const { sim, a, b, tick } = duel('dain');
    sim.addChampion(1, { x: 85, z: 75 }, 'sylra');
    const escaping = sim.addChampion(1, { x: 81, z: 78 }, 'sylra');
    escaping.holding = true;
    expect(sim.castAbility(a.id, 'R', b.pos)).toBe(true);
    tick(8);
    escaping.pos = { x: 81, z: 84 };
    const ev = tick(21);
    expect(cues(ev, a.id)).toEqual(['center', 'rim']);
    expect(cues(ev, escaping.id)).toEqual(['dodge']);
  });
  it('a full shield gives feedback without phantom incoming damage', () => {
    const { sim, a, b, tick } = duel('ashvyn', 3);
    b.statuses.push({ kind: 'shield', remaining: 700, until: 5 });
    sim.castAbility(a.id, 'Q', b.pos);
    const ev = tick(7);
    expect(cues(ev, a.id)).toContain('block');
    expect(personalCombat(ev, b.id, () => true)).toEqual([]);
  });
});

describe('combat feedback on the wire', () => {
  it('a private meter increases and clears even on lite snapshots', () => {
    for (const name of ['ashvyn', 'dain']) {
      const { sim, a, tick } = duel(name);
      const known = new Set<number>();
      const client = new ClientWorld(() => {}, sim.map);
      client.applyServer({ t: 'match_start', team: 0, selfUnitId: a.id });
      for (const count of [1, 2, 0]) {
        a.passiveStacks = count;
        const s = buildSnapshot(sim, 0, a.id, known, tick(1)) as Snap;
        client.applyServer(JSON.parse(JSON.stringify(s)));
        expect(client.units.get(a.id)?.passiveStacks).toBe(count);
      }
    }
  });
  it('no private notes for spectators, unseen enemies or another seat', () => {
    const { sim, a, b, tick } = duel('ashvyn', 32);
    tick(1);
    const ev: SimEvent[] = [
      { type: 'contact', unitId: a.id, targetId: b.id, cue: 'pin' },
      { type: 'contact', unitId: b.id, targetId: b.id, cue: 'missE' },
      { type: 'damage', sourceId: b.id, targetId: a.id, dtype: 'magic', amount: 13 },
      { type: 'damage', sourceId: b.id, targetId: a.id, dtype: 'magic', amount: 9 },
    ];
    expect((buildSnapshot(sim, 0, a.id, new Set(), ev) as Snap).events).toEqual([
      { e: 'hurt', physical: 0, magic: 22, true: 0 },
    ]);
    expect((buildSnapshot(sim, 0, 0, new Set(), ev) as Snap).events).toEqual([]);
  });
  it('delivers the same cues to a planet seat without exposing an unseen opponent', () => {
    const sim = new FakeRoyaleSim('respawn');
    sim.royale.stage = 'play';
    const start = spot(0, 50);
    const self = sim.addChampion(0, 'ashvyn', start);
    const visible = sim.addChampion(1, 'dain', near(start, 4));
    const unseen = sim.addChampion(2, 'dain', spot(25, 50));
    const ev: SimEvent[] = [visible, unseen].map((u) => ({
      type: 'contact',
      unitId: self.id,
      targetId: u.id,
      cue: 'pin',
    }));
    const s = buildRoyaleSnapshot(
      sim,
      { unitId: self.id, team: self.team, known: new Set(), seat: { ack: 0, ackAt: 0 } },
      ev,
      { seat: () => undefined, seats: 3, people: 1, caches: false },
    ) as Snap;
    expect(s.events).toEqual([{ e: 'contact', cue: 'pin', targetId: visible.id }]);
  });
});
