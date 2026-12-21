// The agreed point never follows the other player. An attack, like the
// walk, needs a fresh click while that action is on screen.
import type { RallyChoice, SnapRoyale } from '../net/royale_wire';
import type { Vec3 } from '../sim/geo';
import type { Vec2 } from '../sim/types';
import { setData, setHidden, setText } from './dom_write';
import { arcDistance } from './royale_moments';
import { clockText } from './royale_text';

export interface RallyControls {
  seek: (yes: boolean, link?: number, choice?: RallyChoice) => void;
  position: () => Vec2 | undefined;
  walk: (at: Vec3) => void;
  attack?: (id: number) => void;
  current?: () => SnapRoyale['rally'];
  currentLink?: () => number | undefined;
  currentAsk?: () => number | undefined;
  invite?: () => void;
  canInvite?: () => boolean;
}

type State = SnapRoyale['rally'];

// Only make room for a duel when there is a timely action the person
// chose to see. A standing public offer yields to other instructions.
export function activeRally(r: SnapRoyale, time: number, hidden = false): boolean {
  if (r.v !== 'respawn' || r.st !== 'play' || r.cw || r.tf || !r.rally) return false;
  if (typeof r.rally === 'object') return time < r.rally.until;
  if (r.rallyUntil !== undefined && time >= r.rallyUntil) return false;
  if (r.rally === 'waiting') return true;
  return !hidden && (r.rally === 'asked' || r.rallyLink !== undefined);
}

// Each snapshot can replace the object for the same meeting.
function sameAction(a: State, b: State): boolean {
  if (typeof a !== 'object' || typeof b !== 'object') return a === b;
  return (
    a.until === b.until &&
    a.rival === b.rival &&
    a.at.x === b.at.x &&
    a.at.y === b.at.y &&
    a.at.z === b.at.z
  );
}

export class RallyView {
  readonly row = document.createElement('span');
  private readonly main = document.createElement('button');
  private readonly leave = document.createElement('button');
  private state: State;
  private link?: number;
  private ask?: number;
  // Null for a press the next snapshot invalidated. An assistive click may have no press.
  private pressed?: HTMLButtonElement | null;
  private hiddenOffer = false;
  private arrived = false;
  private retryUntil = 0;
  private walking = false;
  private inviting = false;
  private invited = false;

  constructor(private readonly controls: RallyControls) {
    this.row.className = 'br-rally';
    this.row.hidden = true;
    this.main.type = this.leave.type = 'button';
    this.row.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.row.addEventListener('click', (e) => e.stopPropagation());
    for (const button of [this.main, this.leave]) {
      button.addEventListener('pointerdown', () => {
        this.pressed = button;
      });
      button.addEventListener('pointercancel', () => {
        this.pressed = undefined;
      });
      button.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.repeat) e.preventDefault();
        else this.pressed = button;
      });
    }
    const freshClick = (e: MouseEvent): boolean => {
      const pressed = this.pressed;
      this.pressed = undefined;
      // Neither a tap nor a held Space carries across a change of rival or invitation.
      if (pressed === null || (pressed && pressed !== e.currentTarget)) return false;
      return (
        !this.row.hidden &&
        (!controls.current || sameAction(this.state, controls.current())) &&
        (!controls.currentLink || this.link === controls.currentLink()) &&
        (!controls.currentAsk || this.ask === controls.currentAsk()) &&
        (!e.detail || (e.detail === 1 && !!pressed))
      );
    };
    this.main.addEventListener('click', (e) => {
      if (!freshClick(e)) return;
      if (this.inviting) {
        if (controls.canInvite?.()) {
          this.invited = true;
          controls.invite?.();
        }
        return;
      }
      if (!this.state) return;
      if (typeof this.state === 'object') {
        if (this.state.rival !== undefined && controls.attack) controls.attack(this.state.rival);
        else if (!this.arrived) controls.walk(this.state.at);
      } else this.seek(this.state !== 'waiting');
    });
    this.leave.addEventListener('click', (e) => {
      if (!freshClick(e) || this.leave.hidden) return;
      if (this.link !== undefined || typeof this.state === 'object') {
        this.walking = false;
        this.seek(false);
      } else this.hiddenOffer = true;
      this.row.hidden = true;
    });
    this.row.append(this.main, this.leave);
  }

  private seek(yes: boolean): void {
    if (yes && this.ask !== undefined) this.controls.seek(true, undefined, { reply: this.ask });
    else if (yes && this.link !== undefined) this.controls.seek(true, this.link, { between: true });
    else if (this.link === undefined) this.controls.seek(yes);
    else this.controls.seek(yes, this.link);
  }

  get offersHidden(): boolean {
    return this.hiddenOffer;
  }

  restoreOffers(): void {
    this.hiddenOffer = false;
    if (this.pressed) this.pressed = null;
  }

  update(r: SnapRoyale, time: number, aside: boolean, offerInvite = false): boolean {
    const status = r.rally;
    this.inviting =
      offerInvite &&
      !status &&
      !this.invited &&
      !!this.controls.invite &&
      !!this.controls.canInvite?.();
    if (this.walking && typeof status !== 'object') {
      this.retryUntil = time + 30;
      this.walking = false;
    }
    if (
      this.pressed &&
      (this.link !== r.rallyLink || this.ask !== r.rallyAsk || !sameAction(this.state, status))
    )
      this.pressed = null;
    this.state = status;
    this.link = r.rallyLink;
    this.ask = r.rallyAsk;
    const linked = this.link !== undefined;
    const paired = typeof status === 'object' && status !== null;
    if (
      aside ||
      (!status && !this.inviting) ||
      r.v !== 'respawn' ||
      r.st !== 'play' ||
      r.tf ||
      r.cw ||
      (paired && time >= status.until) ||
      (!paired && r.rallyUntil !== undefined && time >= r.rallyUntil) ||
      (this.hiddenOffer && (status === 'open' || status === 'asked'))
    ) {
      if (this.pressed) this.pressed = null;
      setHidden(this.row, true);
      return false;
    }
    const pos = this.controls.position();
    if (!pos) {
      if (this.pressed) this.pressed = null;
      setHidden(this.row, true);
      return false;
    }
    setHidden(this.row, false);
    setHidden(this.leave, this.inviting || status === 'waiting');
    const between = linked && (status === 'open' || status === 'asked');
    setData(this.main, 'between', between ? '1' : '0');
    const title = between
      ? 'Use both positions once to choose a fixed meeting point. Your opponent may infer your area.'
      : '';
    if (this.main.title !== title) this.main.title = title;
    if (this.inviting) {
      if (this.main.disabled) this.main.disabled = false;
      setText(this.main, `Invite a friend · ${clockText(r.end - time)} left`);
      return true;
    }
    const leave = paired
      ? 'Leave duel'
      : linked
        ? 'Decline this invite duel and show public offers'
        : 'Hide duel offers for this match';
    if (this.leave.title !== leave) {
      this.leave.title = leave;
      this.leave.setAttribute('aria-label', leave);
      setText(this.leave, paired ? 'Leave' : linked ? '× Public' : '×');
    }
    const meters = paired ? Math.round(arcDistance(pos, status.at)) : 0;
    const attack = paired && status.rival !== undefined && !!this.controls.attack;
    this.arrived = paired && meters <= 3;
    if (paired) {
      this.retryUntil = 0;
      this.walking = !this.arrived && !attack;
    }
    const disabled = this.arrived && !attack;
    if (this.main.disabled !== disabled) this.main.disabled = disabled;
    let action: string;
    if (paired) {
      const kind = linked ? 'invite' : 'duel';
      action = attack
        ? `Attack ${kind} rival`
        : this.arrived
          ? `At ${kind} spot`
          : `Walk to ${linked ? 'invite duel' : 'duel'} · ${meters}m`;
    } else if (status === 'waiting') {
      action = linked ? 'Invite pending · Cancel' : 'Seeking player · Cancel';
    } else if (status === 'asked') {
      action = linked ? 'Accept invite duel' : 'Player seeks duel · Accept';
    } else if (linked) {
      action = 'Duel via invite';
    } else {
      action = time < this.retryUntil ? 'Retry player duel' : 'Human here · Offer duel';
    }
    const clock = paired
      ? clockText(status.until - time)
      : r.rallyUntil !== undefined
        ? clockText(r.rallyUntil - time)
        : `${clockText(r.end - time)} left`;
    setText(this.main, `${action} · ${clock}${between ? '\nUse both positions once' : ''}`);
    return true;
  }
}
