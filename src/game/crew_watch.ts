// One life in Crews (ADR 0034): a champion fallen for good while its crew
// stands watches the crew. The camera follows a crewmate still standing,
// the one it already follows while it stands, else the first by unit id,
// and moves on when that one falls; with nobody of the crew standing, or
// in Solo (no crewmate in the mirror), it stays on the fallen champion.
// The crew shares its sight (ADR 0030), so every crewmate is in the
// mirror. In a Thornfray's round of one life the server names the champion
// a fallen one watches and sends that one's sight (server/bout_watch.ts,
// the mode block's wa): the camera follows it, and the fog opens around it.
// Pure decision (crewWatchTarget) and a thin camera over it, which
// game/boot.ts hands the renderer (Renderer.watchUnit, recenterCamera).

import type { IWorld } from '../world_api';
import type { BeatLens } from './death_beat';

export interface CrewmateSight {
  id: number;
  dead: boolean;
}

// Whom the camera follows: null for the champion itself.
export function crewWatchTarget(
  selfDead: boolean,
  mates: readonly CrewmateSight[],
  current: number | null,
): number | null {
  if (!selfDead) return null;
  if (current !== null && mates.some((m) => m.id === current && !m.dead)) return current;
  let best: number | null = null;
  for (const m of mates) if (!m.dead && (best === null || m.id < best)) best = m.id;
  return best;
}

export class CrewCamera {
  private watching: number | null = null;

  constructor(
    private readonly world: Pick<IWorld, 'units' | 'royaleView'>,
    private readonly lens: Pick<BeatLens, 'watchUnit' | 'recenterCamera'>,
    private readonly selfId: number,
    private readonly selfTeam: number,
    // Another's sight begins (that champion) or ends (null).
    private readonly seeAs: (unitId: number | null) => void = () => undefined,
  ) {}

  // The world starts over (a new round, a rejoin): nobody is followed.
  reset(): void {
    this.watching = null;
    this.seeAs(null);
  }

  // Once per world tick.
  tick(): void {
    const mates: CrewmateSight[] = [];
    for (const u of this.world.units.values()) {
      if (u.kind !== 'champion' || u.id === this.selfId || u.team !== this.selfTeam) continue;
      mates.push({ id: u.id, dead: u.dead });
    }
    const selfDead = this.world.units.get(this.selfId)?.dead === true;
    const told = selfDead ? (this.world.royaleView?.()?.wa?.i ?? null) : null;
    const next = told ?? crewWatchTarget(selfDead, mates, this.watching);
    if (next === this.watching) return;
    this.watching = next;
    this.seeAs(told);
    this.lens.watchUnit(next);
    this.lens.recenterCamera();
  }
}
