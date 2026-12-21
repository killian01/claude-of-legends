// A single optional move in the win line after the first observed fall.
// A live fight or an invitation takes precedence. Closing the page or
// losing the connection must not resurrect a press.
import type { SnapRoyale } from '../net/royale_wire';
import type { Vec3 } from '../sim/geo';
import type { IWorld } from '../world_api';
import { setData, setHidden, setText } from './dom_write';
import { type ReturnWalk, returnWalk } from './return_walk';

export interface ReturnControls {
  world: Pick<IWorld, 'royaleView' | 'time' | 'units' | 'isVisible'>;
  selfId: number;
  selected: (r: SnapRoyale) => boolean;
  walk: (at: Vec3) => void;
}

export class ReturnWalkView {
  readonly row = document.createElement('span');
  private readonly button = document.createElement('button');
  private life: 'joining' | 'standing' | 'waiting' = 'joining';
  private until: number | null = null;
  private session = 0;
  private used = false;
  private choice: ReturnWalk | null = null;
  private pressed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly controls: ReturnControls,
  ) {
    this.row.className = 'br-rally br-return-walk';
    this.row.hidden = true;
    this.button.type = 'button';
    this.row.appendChild(this.button);
    this.button.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      this.pressed = event.button === 0 && !this.row.hidden && !!this.current();
    });
    this.button.addEventListener('pointercancel', () => {
      this.pressed = false;
    });
    this.button.addEventListener('click', (event) => {
      event.stopPropagation();
      const pressed = this.pressed;
      this.pressed = false;
      if (this.row.hidden || (event.detail && (event.detail !== 1 || !pressed))) return;
      const next = this.current();
      if (!next || next.id !== this.choice?.id || next.kind !== this.choice.kind) return;
      this.used = true;
      this.update(true);
      this.controls.walk(next.at);
    });
  }

  // Read before the Graft cards so their automatic reveal can wait until
  // the player has had time to move. The chip still opens on demand.
  observe(r: SnapRoyale & { graftSession?: number }, time: number, dead: boolean): boolean {
    if (r.st !== 'play' || r.v !== 'respawn' || r.tf || r.cw) return false;
    if (this.until === null) {
      if (!dead && this.life === 'waiting') this.until = time + 5;
      if (!dead) this.life = 'standing';
      else if (this.life === 'standing') this.life = 'waiting';
      this.session = r.graftSession ?? 0;
    } else if (dead || (r.graftSession ?? 0) !== this.session) this.used = true;
    return this.until !== null && !dead && time <= this.until;
  }

  private current(): ReturnWalk | null {
    const { world, selfId, selected } = this.controls;
    if (this.used || this.until === null || world.time > this.until) return null;
    const r = world.royaleView?.();
    const flags = this.root.classList;
    if (
      !r ||
      (r.graftSession ?? 0) !== this.session ||
      flags.contains('aiming-spell') ||
      flags.contains('overlay-open') ||
      flags.contains('br-cards-open') ||
      flags.contains('br-spotting')
    )
      return null;
    return returnWalk(world, selfId, selected(r));
  }

  update(covered: boolean): boolean {
    const next = covered ? null : this.current();
    if (!next || next.kind !== this.choice?.kind || next.id !== this.choice.id)
      this.pressed = false;
    this.choice = next;
    setHidden(this.row, !next);
    if (!next) return false;
    setData(this.row, 'walk', next.kind);
    setText(
      this.button,
      `${next.kind === 'rival' ? 'Walk to pink mark' : 'Walk to cache'} · ${next.meters}m`,
    );
    return true;
  }
}
