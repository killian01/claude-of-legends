import { expect, it } from 'vitest';
import { Match } from '../server/match';
import { starOrchard } from '../server/star_orchard';
import { ClientWorld } from '../src/net/client_world';
import { allySeats, allyVitals } from '../src/ui/allies';

it('keeps the four other seats in order when the score changes', () => {
  const match = new Match(
    7,
    Array.from({ length: 10 }, (_, i) => ({
      clientId: i + 1,
      name: String(i),
      team: i % 2,
      championId: 'fenn',
      sigils: ['riftstep', 'mend'] as [string, string],
    })),
  );
  const rows = match.sim.scoreboard();
  const me = match.players.get(1)!.unitId;
  const seats = allySeats(rows, 0, me);
  expect(seats.length).toBe(4);
  expect(seats.every((s) => s.team === 0 && s.unitId !== me)).toBe(true);
  expect(allySeats([...rows].reverse(), 0, me)).toEqual(seats);
});

it('carries a dead ally’s return time over the wire, then clears it on revival', () => {
  const match = new Match(7, [
    { clientId: 1, name: 'alice', team: 0, championId: 'fenn', sigils: ['riftstep', 'mend'] },
    { clientId: 2, name: 'bob', team: 0, championId: 'sylra', sigils: ['riftstep', 'mend'] },
    { clientId: 3, name: 'charlie', team: 1, championId: 'dain', sigils: ['riftstep', 'mend'] },
  ]);
  const me = match.players.get(1)!.unitId;
  const ally = match.sim.units.get(match.players.get(2)!.unitId)!;
  const client = new ClientWorld(() => {}, starOrchard().map);
  client.applyServer({ t: 'match_start', selfUnitId: me, team: 0 });
  function read() {
    const snap = match.buildSnapshotFor(1)!;
    client.applyServer(snap);
    return allyVitals(client.units.get(ally.id), client.time);
  }
  ally.dead = true;
  ally.respawnAt = match.sim.time + 6.01;
  expect(read()).toEqual({ hp: 0, label: '7' });
  const enemy = match.buildSnapshotFor(3);
  if (enemy?.t !== 'snap') throw Error('missing snapshot');
  expect(enemy.units.some((s) => s.backAt !== undefined)).toBe(false);
  ally.dead = false;
  ally.hp = ally.maxHp / 4;
  expect(read()).toEqual({ hp: 25, label: '' });
  expect(client.units.get(ally.id)?.respawnAt).toBe(0);
  expect(allyVitals(undefined, 0).label).toBe('-');
});
