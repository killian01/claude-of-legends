import { playSfx } from '../game/sfx';

const NOTICE_S = 6;
const CHIME_GAP_S = 20;

// A low version of the game's light chime. Use the existing effects bus
// so a muted game stays silent, including during loading.
function chime(): void {
  playSfx('chime', 0.85, { pitch: 0.8 });
}

export function humanCount(allies: number, rivals: number): string {
  const a = allies === 1 ? 'ally' : 'allies';
  const r = rivals === 1 ? 'rival' : 'rivals';
  if (!allies && !rivals) return '';
  if (!allies) return `${rivals} human ${r}`;
  if (!rivals) return `${allies} human ${a}`;
  return `Humans · ${allies} ${a} / ${rivals} ${r}`;
}

// Only the other connected people count. An initial roster says who
// is already here. A later increase announces the side that gained a
// person. Never keep a pending arrival for someone who has gone.
export class HumanArrival {
  private allies = 0;
  private rivals = 0;
  private seen = false;
  private left = 0;
  private lastVisible: number | null = null;
  private nextSound = -Infinity;
  private headline = '';

  notice(
    allies: number,
    rivals: number,
    time: number,
    covered: boolean,
    sound = chime,
  ): string | null {
    // Compare the next visible roster to the last visible one. Someone
    // who comes and goes behind the shop must not ring on our return.
    if (covered) {
      this.lastVisible = null;
      if (!allies && !rivals) {
        this.left = 0;
        this.allies = this.rivals = 0;
        this.seen = true;
      }
      return null;
    }
    const ally = allies > this.allies;
    const rival = rivals > this.rivals;
    if (ally || rival) {
      this.left = NOTICE_S;
      this.headline =
        this.seen && ally !== rival && (allies + rivals === 1 || (allies && rivals))
          ? ally
            ? 'Human ally joined!'
            : 'Human rival joined!'
          : `${humanCount(allies, rivals)} here`;
      if (time >= this.nextSound) {
        this.nextSound = time + CHIME_GAP_S;
        sound();
      }
    } else {
      if (!allies && !rivals) this.left = 0;
      if (this.lastVisible !== null) this.left -= Math.max(0, time - this.lastVisible);
      if (this.left > 0 && (allies < this.allies || rivals < this.rivals))
        this.headline = `${humanCount(allies, rivals)} here`;
    }
    this.allies = allies;
    this.rivals = rivals;
    this.seen = true;
    this.lastVisible = time;
    return this.left > 0 ? this.headline : null;
  }
}
