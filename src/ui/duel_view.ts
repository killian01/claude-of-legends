import type { DuelCall } from './duel_feedback';

export type CastPulse = 'queued' | 'sent' | 'denied' | 'ready';
const INK: Record<CastPulse, string> = {
  queued: '#84daff',
  sent: '#fff1bc',
  denied: '#ff886b',
  ready: '#7dffe3',
};

// An inset light leaves the slot, its rank pips and its hit area in place.
// One overlay per key, including when a second tap replaces the first.
export function lightSlot(slot: HTMLElement, kind: CastPulse): void {
  let rim = slot.querySelector<HTMLElement>('.duel-rim');
  if (!rim) {
    rim = document.createElement('span');
    rim.className = 'duel-rim';
    slot.append(rim);
  }
  rim.style.color = INK[kind];
  for (const animation of rim.getAnimations?.() ?? []) animation.cancel();
  rim.animate?.([{ opacity: 1 }, { opacity: 0 }], {
    duration: kind === 'ready' ? 510 : 260,
    easing: 'ease-out',
  });
}

export class DuelView {
  readonly label = document.createElement('div');
  readonly recap = document.createElement('div');
  readonly meter = document.createElement('span');
  private motion?: Animation;

  constructor() {
    this.label.className = 'duel-call';
    this.recap.className = 'duel-recap';
    this.meter.className = 'duel-meter';
  }

  clear() {
    this.motion?.cancel();
    this.label.textContent = '';
    this.recap.textContent = '';
  }

  show(call: DuelCall, reduced: boolean): void {
    this.motion?.cancel();
    this.label.dataset.cue = call.style;
    this.label.textContent = call.text;
    const short = !call.lesson && (call.style === 'hit' || call.style === 'miss');
    const move = !reduced && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.motion = this.label.animate?.(
      [
        { opacity: 1, transform: move ? 'translateY(3px) scale(.93)' : 'none' },
        { opacity: 1, offset: 0.12, transform: 'none' },
        { opacity: 1, offset: 0.72, transform: 'none' },
        { opacity: 0, transform: move ? 'translateY(-4px)' : 'none' },
      ],
      { duration: call.lesson ? 1450 : short ? 610 : 1050, easing: 'ease-out' },
    );
  }
}

export const DUEL_CSS = `
.hud .duel-meter {
  position:absolute; bottom:-3px; padding:1px 5px; background:#081520ed;
  font:800 11px/1.1 system-ui,sans-serif; color:#d5efff; border-radius:8px;
  box-shadow:0 0 0 1px #617989; pointer-events:none; font-variant-numeric:tabular-nums;
}
.hud .duel-meter:empty { display:none; }
.hud .duel-meter.ready { color:#291700; background:#ffe29a; box-shadow:0 0 7px #ffbd4f; }
.hud .duel-rim {
  position:absolute; inset:0; border-radius:inherit; z-index:4; pointer-events:none; opacity:0;
  box-shadow:inset 0 0 0 2px currentColor, inset 0 0 12px currentColor;
}
.hud .duel-call {
  --ink:#ffeab3; position:absolute; align-self:center; bottom:calc(100% + 6px);
  opacity:0; pointer-events:none; padding:4px 22px; white-space:nowrap; color:var(--ink);
  font:750 13px/1.3 system-ui,sans-serif; text-shadow:0 1px 3px #030816;
  letter-spacing:.025em; background:linear-gradient(90deg,transparent,#081528eb 14% 86%,transparent);
}
.hud .duel-call::after {
  content:''; position:absolute; height:1px; bottom:0; inset-inline:5%;
  background:linear-gradient(90deg,transparent,currentColor,transparent);
}
.hud.compact .duel-call { font-size:16px; }
.hud .duel-call[data-cue=miss] { --ink:#e4ced1; }
.hud .duel-call[data-cue=escape] { --ink:#79fff0; }
.hud .duel-call[data-cue=skill] { --ink:#b8e4ff; }
.hud .duel-call:is([data-cue=combo],[data-cue=kill]) {
  --ink:#ffda70; font-weight:850; letter-spacing:.045em;
  background:linear-gradient(90deg,transparent,#31202bf5 17% 83%,transparent);
}
.hud:is(.overlay-open,.br-dropping,.wait-globe) .duel-call { visibility:hidden; }
.duel-recap { font-size:13px; margin-top:5px; font-variant-numeric:tabular-nums; color:#ffe1bb; text-align:center; white-space:pre-line; }
.duel-recap:empty { display:none; }
.hud.compact .duel-recap { font-size:11px; margin-top:2px; }
`;
