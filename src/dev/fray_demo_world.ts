// Dev-only: a Thornfray's game on planet.html (?fray=points), for a look at
// its screen without a server: eight of the stand-in champions on a yard,
// the wire's own blocks made up (net/fray_wire.ts), and a moment to stand in
// (?moment=down, or __planetDemo.world.moment from the browser). Nothing
// here is the game's rules. Never imported by the game.

import type { WorldNotes } from '../game/boot';
import type { FrayEndRow, FrayResult, FraySide, FraySnap, FrayStart } from '../net/fray_wire';
import type { SnapCache, SnapRoyale, WirePoint } from '../net/royale_wire';
import type { PlanetGround } from '../render/planet_terrain';
import { type FrayGame, frayGameOf } from '../sim/content/bouts/games';
import { HUNTER } from '../sim/content/bouts/hunter';
import { dirTo, offset, rotate, settle, type Vec3 } from '../sim/geo';
import type { TeamId } from '../sim/types';
import { PlanetDemoWorld } from './planet_demo_world';

export type FrayDemoMoment =
  | 'countdown'
  | 'call'
  | 'play'
  | 'last'
  | 'outside'
  | 'down'
  | 'warn'
  | 'burning'
  | 'chased'
  | 'won'
  | 'lost';

const SEATS = 8;
const YARD_M = 40;
const wire = (p: Vec3): WirePoint => [p.x, p.y, p.z];

export class FrayDemoWorld extends PlanetDemoWorld {
  moment: FrayDemoMoment;
  // The sides' scores and the points' claims, for the browser to change.
  ss: [number, number] = [184, 151];
  gp: NonNullable<FraySnap['gp']> = [
    [1, null, 0, 0],
    [null, 0, 0.62, 0],
    [0, null, 0, 0],
  ];
  // The giant's unit in The Hunt, for the browser to change (1 is the
  // viewer); at the 'warn' moment it is only about to be.
  giant = 3;
  // Whom its arrow points at while the viewer is the giant.
  prey = 5;
  private hunts: { unitId: number; at: number } | null = null;
  // What each seat's takedowns made of it, in steps, for the browser to
  // change: a step more is seen as it comes.
  stature = [2, 0, 1, 5, 0.5, 3, 0, 1.5];
  // A later round of a game of several (?round=1).
  round = Number(new URLSearchParams(location.search).get('round') ?? 0);
  readonly game: FrayGame;
  private readonly center: Vec3;
  private readonly goals: Vec3[];

  constructor(ground: PlanetGround, id: string, moment: FrayDemoMoment, seed: number) {
    super(ground, { dropS: 0, duskNear: false, near: SEATS - 1, seed });
    this.game = frayGameOf(id) ?? frayGameOf('points')!;
    this.moment = moment;
    this.center = { ...(this.self.pos as Vec3) };
    for (const unit of [...this.units.keys()]) if (unit > SEATS) this.units.delete(unit);
    for (const [i, u] of [...this.units.values()].entries()) {
      u.level = 11;
      u.kills = [4, 2, 3, 6, 1, 0, 2, 1][i] ?? 0;
      u.deaths = [2, 3, 1, 2, 4, 3, 2, 2][i] ?? 0;
      (u as { team: TeamId }).team = this.sideOf(i) ?? (i as TeamId);
    }
    const ahead = dirTo(this.center, { x: 0, y: 80, z: 1 }) ?? { x: 1, y: 0, z: 0 };
    this.goals = [0.5, 2.7, 4.6].map(
      (a, i) => settle(offset(this.center, rotate(ahead, a, this.center), 9 + 7 * i), 80) as Vec3,
    );
    this.time = 100;
  }

  private sideOf(seat: number): FraySide | null {
    if (this.game.id === 'hunt') return seat + 1 === this.hunts?.unitId ? 1 : 0;
    if (this.game.id === 'team_takedowns' || this.game.id === 'points') return seat % 2 ? 1 : 0;
    return null;
  }

  frayStart(): FrayStart {
    return {
      g: this.game.id,
      b: this.round,
      n: this.game.rounds,
      s: 0,
      t: [...this.units.values()].map((u, i) => [
        u.id,
        i === 0 ? 'Wanderer 1479' : (this.seat(u.id)?.name.split(' ')[0] ?? ''),
        u.championId ?? '',
        i === 0 ? 0 : 1,
        this.sideOf(i),
        this.round > 0 ? u.kills : 0,
      ]),
    };
  }

  private snap(): FraySnap {
    const out: FraySnap = { cs: [...this.units.values()].map((u) => u.kills), pl: 3 };
    const sided = this.game.id === 'points' || this.game.id === 'team_takedowns';
    if (this.game.id === 'points') out.ss = this.ss;
    if (this.game.id === 'team_takedowns') {
      out.ss = [0, 0];
      for (const u of this.units.values()) out.ss[u.team as FraySide] += u.kills;
    }
    if (this.game.id === 'points') {
      out.g = this.goals.map((p) => ['circle', p.x, p.y, p.z, 6, null]);
      out.gp = this.gp;
    }
    const giant = this.units.get(this.giant);
    if (this.game.id === 'hunt' && giant) {
      const p = giant.pos as Vec3;
      const hunting = this.hunts?.unitId === giant.id;
      out.g = [[hunting ? 'carrier' : 'target', p.x, p.y, p.z, 2, giant.id]];
      out.hu = {
        s: this.giant - 1,
        at: this.hunts?.at ?? this.time + 1,
        ...(this.moment === 'burning' ? { w: 1 as const } : {}),
      };
      const prey = this.units.get(this.prey);
      if (this.giant === this.self.id && prey?.pos.y !== undefined) out.pr = wire(prey.pos as Vec3);
      if (this.moment === 'chased') out.ch = 1;
    }
    if (this.moment === 'won') out.o = sided ? { sd: 0 } : { w: 0 };
    if (this.moment === 'lost') out.o = sided ? { sd: 1 } : { w: 3 };
    return out;
  }

  // The player taken down by its nearest champion, once: the feed's line and
  // who did it.
  private fell = false;

  // The role as the server passes it: the team, the health and the body.
  private dress(): void {
    const next = this.moment === 'warn' ? null : this.giant;
    if (this.game.id !== 'hunt' || next === (this.hunts?.unitId ?? null)) return;
    this.hunts = next === null ? null : { unitId: next, at: this.time };
    for (const u of this.units.values()) {
      const own = u.champion?.base.radius ?? u.radius;
      const was = u.radius > own * 1.01 ? HUNTER.health : 1;
      const is = u.id === next ? HUNTER.health : 1;
      u.team = u.id === next ? 1 : 0;
      u.radius = own * (is > 1 ? HUNTER.body : 1);
      u.maxHp *= is / was;
      u.hp = is > was ? u.maxHp : Math.min(u.hp, u.maxHp);
    }
  }

  override step(): WorldNotes {
    this.dress();
    for (const u of this.units.values()) u.stature = this.stature[u.id - 1] ?? 0;
    if (this.moment === 'down' && !this.fell) {
      this.self.dead = false;
      this.fall(3);
    }
    this.fell = this.moment === 'down';
    return super.step();
  }

  override royaleView(): SnapRoyale & { caches: SnapCache[] } {
    const m = this.moment;
    const lands = m === 'countdown' ? this.time + 5 : m === 'call' ? this.time + 2 : 0;
    const since = 61;
    const me = this.self;
    me.dead = m === 'down';
    if (me.dead) me.respawnAt = this.time + 3;
    // Out of the yard: the light is drawn in on the other side of it.
    const c =
      m === 'outside'
        ? (settle(
            offset(this.center, dirTo(this.center, this.goals[1]!) as Vec3, YARD_M + 6),
            80,
          ) as Vec3)
        : this.center;
    return {
      v: this.game.id === 'last_standing' ? 'one_life' : 'respawn',
      st: lands ? 'drop' : 'play',
      de: lands || this.time - since,
      end: this.time + (m === 'last' ? 3.5 : 161),
      dusk: { p: 0, c: wire(c), r: YARD_M, pe: this.time + 60, sh: 0, b: 0.08 },
      caches: [],
      alive: this.game.id === 'last_standing' ? 5 : SEATS,
      people: 1,
      tf: this.snap() as never,
    };
  }

  result(won: boolean): FrayResult {
    const sided = this.sideOf(0) !== null && this.game.id !== 'hunt';
    const rows = [...this.units.values()].map((u, i): FrayEndRow => {
      const row: FrayEndRow = [
        i,
        i === 0 ? 'Wanderer 1479' : (this.seat(u.id)?.name.split(' ')[0] ?? ''),
        u.championId ?? '',
        i === 0 ? 0 : 1,
        sided ? this.sideOf(i) : null,
        u.kills + 5,
        u.kills,
        u.deaths,
      ];
      if (this.game.id === 'hunt') row[8] = [u.kills, 1, 2];
      return row;
    });
    rows.sort((a, b) => b[5] - a[5] || a[0] - b[0]);
    if (won) rows.sort((a, b) => Number(b[0] === 0) - Number(a[0] === 0));
    return {
      t: 'thornfray_result',
      g: this.game.id,
      won,
      place: rows.findIndex((r) => r[0] === 0) + 1,
      of: SEATS,
      seat: 0,
      ...(sided ? { ss: won ? [300, 212] : [212, 300] } : {}),
      points: 75,
      table: rows,
      replays: [],
    };
  }
}
