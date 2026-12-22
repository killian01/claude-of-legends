// What each champion of The Hunt did with its points, counted off the deaths
// everyone is told: the ones it caught as the hunter, and the hunters it
// brought down. The end's table says takedowns only, so the count is shown
// when it adds up to them for all eight (a page that came in late has seen
// too few), and left out otherwise. Pure; ui/fray_hud.ts feeds it.

export interface HuntTally {
  catches: number;
  felled: number;
}

export class HuntCount {
  private readonly of = new Map<number, HuntTally>();
  private hunter: number | null = null;

  // A champion's death, in the order they came; `killerId` 0 for nobody.
  fell(unitId: number, killerId: number): void {
    const by = killerId !== 0 && killerId !== unitId ? killerId : null;
    if (unitId === this.hunter) {
      if (by !== null) this.at(by).felled++;
      // Whoever did it hunts from here on: a death later in the same
      // snapshot is already its catch.
      this.hunter = by;
    } else if (by !== null && by === this.hunter) this.at(by).catches++;
  }

  // After a tick's deaths: who hunts now, as the snapshot says.
  hunts(unitId: number | null): void {
    this.hunter = unitId;
  }

  private at(unitId: number): HuntTally {
    let t = this.of.get(unitId);
    if (!t) {
      t = { catches: 0, felled: 0 };
      this.of.set(unitId, t);
    }
    return t;
  }

  // By seat, null when it does not add up to the takedowns of the end.
  result(units: readonly number[], takedowns: readonly number[]): HuntTally[] | null {
    const out = units.map((id) => this.of.get(id) ?? { catches: 0, felled: 0 });
    return out.every((t, seat) => t.catches + t.felled === takedowns[seat]) ? out : null;
  }
}
