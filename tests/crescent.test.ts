import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../server/snapshot';
import { starOrchard } from '../server/star_orchard';
import { crescentShotsFrom } from '../src/game/attack_notes';
import { orchardSim } from '../src/net/replay';
import { crescentWarning } from '../src/render/orchard/courts';
import { moveCourts } from '../src/render/orchard/surfaces';
import { buildCrescents } from '../src/render/orchard/towers';
import { CRESCENT_MUZZLE } from '../src/render/structure_fire';
import { REACH_SHOW_MARGIN } from '../src/render/tower_reach';
import { courtOffset, nexusOffset } from '../src/sim/content/orchard_courts';
import { inCrescentRange } from '../src/sim/fountain';
import { TerrainNavGrid } from '../src/sim/terrain_nav';
import { DT } from '../src/sim/types';
import { createMinion } from '../src/sim/unit';

function setup() {
  const sim = orchardSim(starOrchard(), 13);
  const home = sim.map.fountains[0]!;
  const seat = home.pads![0]!;
  const foe = sim.addChampion(1, { x: seat.x, z: seat.z }, 'korrath');
  return { sim, home, seat, foe };
}

describe('the permanent crescent tower', () => {
  it('fires immediately on each intruder without stacking hits for overlapping seats', () => {
    const { sim, foe, home } = setup();
    const minion = createMinion(10001, 1, 'melee', 'mid', { x: home.x, z: home.z });
    sim.units.set(minion.id, minion);
    foe.hp = foe.maxHp = 4000;
    foe.stats.armor = 9999;
    const wave = sim.tick();
    const shots = crescentShotsFrom(wave);
    expect(shots.map((s) => s.targetId)).toEqual([foe.id, minion.id]);
    expect(foe.hp).toBe(2400);
    expect(wave).toContainEqual(
      expect.objectContaining({ type: 'damage', targetId: minion.id, amount: 450, dtype: 'true' }),
    );
    for (let i = 1; i < Math.round(0.4 / DT); i++)
      expect(crescentShotsFrom(sim.tick())).toHaveLength(0);
    expect(crescentShotsFrom(sim.tick()).map((s) => s.targetId)).toEqual([foe.id, minion.id]);
    expect(sim.units.has(minion.id)).toBe(false);
    expect(foe.dead).toBe(false);
    for (let i = 0; i < Math.round(0.4 / DT); i++) sim.tick();
    expect(foe.dead).toBe(true);
    expect(crescentShotsFrom(sim.tick())).toHaveLength(0);
  });

  it('does not follow a retreat to the Nexus or waste a shot during untargetability', () => {
    const { sim, seat, foe } = setup();
    foe.statuses.push({ kind: 'untargetable', until: DT });
    expect(crescentShotsFrom(sim.tick())).toHaveLength(0);
    expect(crescentShotsFrom(sim.tick())).toHaveLength(1);
    const nexus = sim.map.sanctums[0]!;
    foe.pos = { x: nexus.x - 4, z: nexus.z - 4 };
    for (let i = 0; i < 20; i++) expect(crescentShotsFrom(sim.tick())).toHaveLength(0);
    foe.pos = { x: seat.x, z: seat.z };
    expect(crescentShotsFrom(sim.tick())).toHaveLength(1);
  });

  it('lets a shield absorb the first 120 damage of a shot', () => {
    const { sim, foe } = setup();
    foe.hp = foe.maxHp = 1000;
    foe.statuses.push({ kind: 'shield', until: 2.5, remaining: 120 });
    const hits = sim.tick().filter((e) => e.type === 'damage' && e.targetId === foe.id);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ dtype: 'true', amount: 330 });
    expect(foe.hp).toBe(670);
  });

  it('sends the same aim point to a visible victim and keeps hidden intruders out of opposing snapshots', () => {
    const { sim, foe, seat } = setup();
    foe.statuses.push({ kind: 'stealth', until: 2 });
    const ally = sim.addChampion(0, { x: seat.x + 1, z: seat.z });
    const events = sim.tick();
    const own = buildSnapshot(sim, 1, foe.id, new Set(), events);
    const defending = buildSnapshot(sim, 0, ally.id, new Set(), events);
    if (own.t !== 'snap' || defending.t !== 'snap') throw Error('Missing snapshot');
    expect(crescentShotsFrom(events)).toHaveLength(1);
    expect(crescentShotsFrom(events, 0)).toEqual([]);
    expect(crescentShotsFrom(events, 1)).toEqual(crescentShotsFrom(own.events));
    expect(crescentShotsFrom(own.events)).toEqual(crescentShotsFrom(events));
    expect(crescentShotsFrom(defending.events)).toHaveLength(0);
  });

  it('keeps visible killing blows for both teams even after the minion is deleted', () => {
    const { sim, seat, foe } = setup();
    const ally = sim.addChampion(0, { x: seat.x + 1, z: seat.z });
    const minion = createMinion(10001, 1, 'melee', 'mid', { x: seat.x, z: seat.z });
    sim.units.set(minion.id, minion);
    foe.hp = minion.hp = 1;
    const events = sim.tick();
    expect(foe.dead).toBe(true);
    expect(sim.units.has(minion.id)).toBe(false);
    for (const viewer of [ally, foe]) {
      const snap = buildSnapshot(sim, viewer.team, viewer.id, new Set(), events);
      if (snap.t !== 'snap') throw Error('Missing snapshot');
      const shots = crescentShotsFrom(events, viewer.team);
      expect(shots.map((s) => s.targetId)).toEqual([foe.id, minion.id]);
      expect(crescentShotsFrom(snap.events)).toEqual(shots);
    }
  });

  it('warns only approaching enemies and reaches full strength at the actual firing boundary', () => {
    const { sim } = setup();
    for (const f of sim.map.fountains) {
      const attacker = 1 - f.team;
      const dir = f.team === 0 ? 1 : -1;
      const outer = f.pads!.reduce((a, b) => (dir * a.x > dir * b.x ? a : b));
      const at = (gap: number) => ({ x: outer.x + dir * (f.crescent!.radius + gap), z: outer.z });
      expect(crescentWarning(f, attacker, null)).toBe(0);
      expect(crescentWarning(f, f.team, outer)).toBe(0);
      expect(crescentWarning(f, attacker, at(REACH_SHOW_MARGIN))).toBeCloseTo(0);
      expect(crescentWarning(f, attacker, at(REACH_SHOW_MARGIN / 2))).toBeCloseTo(0.5);
      expect(crescentWarning(f, attacker, at(0))).toBeCloseTo(1);
      expect(inCrescentRange(f, at(0.01))).toBe(false);
      expect(inCrescentRange(f, at(-0.01))).toBe(true);
      for (const pad of f.pads!) expect(crescentWarning(f, attacker, pad)).toBe(1);
    }
  });

  it('covers both raised terraces and leaves the entire Nexus discs open to siege', () => {
    const { sim } = setup();
    const nav = new TerrainNavGrid(starOrchard().navigation);
    for (const f of sim.map.fountains) {
      const nexus = sim.map.sanctums.find((n) => n.team === f.team)!;
      for (const seat of f.pads!) {
        expect(Math.hypot(nexus.x - seat.x, nexus.z - seat.z)).toBeGreaterThan(
          7.4 + f.crescent!.radius,
        );
      }
      let protectedCells = 0;
      for (let x = f.x - 24; x <= f.x + 24; x += 0.4)
        for (let z = f.z - 24; z <= f.z + 24; z += 0.4) {
          if (!sim.nav.isWalkableAt(x, z)) continue;
          if (Math.abs(nav.heightAt(x, z) - 3.82) > 0.01) continue;
          if (!inCrescentRange(f, { x, z })) throw Error(`Exposed seat at ${x}, ${z}`);
          protectedCells++;
        }
      expect(protectedCells).toBeGreaterThan(300);
    }
  });

  it('aligns the muzzle with each Blender crystal, clear of the playable platform', () => {
    const { sim } = setup();
    const root = new THREE.Group();
    root.scale.z = -1;
    buildCrescents(sim.map.fountains, root);
    root.updateMatrixWorld(true);
    expect(root.children).toHaveLength(2);
    for (const [i, tower] of root.children.entries()) {
      const site = sim.map.fountains[i]!.crescent!;
      expect(sim.nav.isWalkableAt(site.x, site.z)).toBe(false);
      const gem = tower.getObjectByName('CrescentGem')!;
      const box = new THREE.Box3().setFromObject(gem);
      expect(box.containsPoint(new THREE.Vector3(site.x, CRESCENT_MUZZLE, site.z))).toBe(true);
      expect(new THREE.Box3().setFromObject(tower).max.y).toBeGreaterThan(CRESCENT_MUZZLE + 2.5);
      const old = new THREE.Group();
      const names = [
        'CROISSANT_|_corps_biseaute_',
        'CROISSANT_|_ciselure_fine_',
        'ETOILE_|_sceau_sommital_du_sanctuaire_',
        '09_|_SANCTUM_|_fleche_centrale_',
      ];
      for (const prefix of names) {
        const node = new THREE.Group();
        node.name = prefix + (i + 1);
        old.add(node);
      }
      moveCourts(old, courtOffset, nexusOffset);
      expect(old.children.map((n) => n.name)).toEqual(names.slice(0, 3).map((n) => n + (i + 1)));
      const base = sim.map.sanctums[i]!;
      const delta = nexusOffset(i);
      for (const node of old.children) {
        const rearX = base.x - delta.x + node.position.x;
        const rearZ = base.z - delta.z - node.position.z;
        expect(Math.hypot(rearX - site.x, rearZ - site.z)).toBeCloseTo(19.2, 1);
      }
    }
  });
});
