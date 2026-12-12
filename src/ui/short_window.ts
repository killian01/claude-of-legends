// The 5v5's first steps on a short desktop window. A tall screen stacks the
// lane card at 150 px down and the first steps' card under it at 206 to
// 278 px, clear of the champion in the middle; under about 680 rows (a
// laptop's browser window, a window snapped to half a screen) that stack
// lands on the champion, and under about 400 on the casting bar it tells
// the player to press. There the cards take the top band instead, the way
// a phone's do: under the kills box at the top, the first steps on top with
// their label left out, the lane card and the nudge under them at the
// card's own height (--steps-h), and the announcement in the card's place
// while it shows. A phone keeps its own (.compact); the battle royale keeps its
// top-left card. The pure part is pinned by tests/short_window.test.ts.
//
// Under about 400 rows the bottom block itself (the timers, the bars, the
// casting row and the items, 184 px at 812x321) stands over the middle of
// the screen, where the champion is: there it is drawn smaller, the way a
// phone's is, just enough for its top to clear the champion's feet. In
// both modes: the battle royale's bar is the same block.

import { effectiveUiScale, SETTINGS_EVENT, type UiScaleSetting } from '../game/ui_scale';

// Under this many rows of layout (CSS pixels at the interface size), the
// tall stack would reach the champion's nameplate.
export const SHORT_MAX_H_PX = 680;

// The tall stack (hud.ts .hud-lane-card and .hud-steps.below).
export const TALL_STACK_BOTTOM_PX = 206 + 72;

// The short stack: under the kills box at the top (8 to 40 px).
export const SHORT_TOP_PX = 48;
export const SHORT_UNDER_GAP_PX = 4;
export const SHORT_STEPS_H_PX = 34;
export const SHORT_LANE_CARD_H_PX = 42;
export const SHORT_ANNOUNCE_FONT_PX = 22;

// How far above the middle of the screen the champion's nameplate and
// health bar reach.
export const NAMEPLATE_ABOVE_PX = 48;

export function shortWindow(viewportHeight: number, scale: number): boolean {
  if (!(viewportHeight > 0) || !(scale > 0)) return false;
  return viewportHeight / scale < SHORT_MAX_H_PX;
}

// Where the stack ends, the first steps' card and the lane card under it.
export function stackBottom(short: boolean): number {
  if (!short) return TALL_STACK_BOTTOM_PX;
  return SHORT_TOP_PX + SHORT_STEPS_H_PX + SHORT_UNDER_GAP_PX + SHORT_LANE_CARD_H_PX;
}

// The top of the champion's nameplate, the champion standing in the middle.
export function nameplateTop(layoutHeight: number): number {
  return layoutHeight / 2 - NAMEPLATE_ABOVE_PX;
}

// The bottom block's distance from the bottom edge (hud.ts .hud-bottom).
export const BAR_BOTTOM_PX = 14;
// How far below the middle of the screen the champion's feet reach.
export const FEET_BELOW_PX = 24;
// The smallest the bottom block is drawn: smaller and its words no longer
// read (a phone's is drawn at 0.72).
export const MIN_BAR_SCALE = 0.6;

// The scale the bottom block is drawn at on a window `layoutHeight` rows
// tall, the block being `barHeight` rows tall at full size: 1 while its top
// clears the champion's feet, else just small enough that it does, never
// under MIN_BAR_SCALE.
export function barScale(layoutHeight: number, barHeight: number): number {
  if (!(layoutHeight > 0) || !(barHeight > 0)) return 1;
  const room = layoutHeight / 2 - FEET_BELOW_PX - BAR_BOTTOM_PX;
  const s = Math.min(1, Math.max(MIN_BAR_SCALE, room / barHeight));
  return Math.round(s * 1000) / 1000;
}

// The bottom block's rule on a short window: drawn at --bar-scale from its
// bottom edge (followShortBar keeps the number).
export function shortBarCss(): string {
  return `.hud.short:not(.compact) .hud-bottom {
  transform: translateX(-50%) scale(var(--bar-scale, 1)); transform-origin: bottom center; }
`;
}

// The stylesheet's rules for a short window; `aside` is the shared rule a
// card steps aside by.
export function shortWindowCss(aside: string): string {
  const s = '.hud.short:not(.compact):not(.royale)';
  const top = `calc(${SHORT_TOP_PX}px + env(safe-area-inset-top, 0px))`;
  return `
${s} .hud-steps, ${s} .hud-steps.below { top: ${top}; padding: 5px 8px 5px 12px; gap: 10px; }
${s} .hud-steps-words b { display: none; }
${s} .hud-steps-words span { margin-top: 0; font-size: 13px; line-height: 1.3; }
${s} .hud-steps-hide { padding: 4px 9px; }
${s} .hud-nudge, ${s} .hud-lane-card { top: ${top}; padding: 6px 8px 6px 12px; }
${s}:has(> .hud-steps.on) > .hud-lane-card, ${s}:has(> .hud-steps.on) > .hud-nudge {
  top: calc(${SHORT_TOP_PX + SHORT_UNDER_GAP_PX}px + var(--steps-h, ${SHORT_STEPS_H_PX}px)
    + env(safe-area-inset-top, 0px)); }
${s} .hud-announce { top: ${top}; font-size: ${SHORT_ANNOUNCE_FONT_PX}px; white-space: nowrap; }
${s}.announce-cover .hud-steps ${aside}
${s}.announce-cover:not(:has(> .hud-steps.on)) > .hud-lane-card ${aside}
${s}.announce-cover:not(:has(> .hud-steps.on)) > .hud-nudge ${aside}
`;
}

// Keeps the `short` class on the HUD root while the window is short: now,
// on every resize, and whenever the interface size changes. Returns the stop.
export function followShortWindow(
  el: HTMLElement,
  setting: () => UiScaleSetting,
  height: () => number,
): () => void {
  const apply = (): void => {
    const h = height();
    el.classList.toggle('short', shortWindow(h, effectiveUiScale(setting(), h)));
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener(SETTINGS_EVENT, apply);
  return (): void => {
    window.removeEventListener('resize', apply);
    window.removeEventListener(SETTINGS_EVENT, apply);
  };
}

// Keeps --bar-scale on the HUD root: now, on every resize, whenever the
// interface size changes, and whenever the block itself grows or shrinks
// (a second line of items, the level-up marks). Returns the stop.
export function followShortBar(
  root: HTMLElement,
  bar: HTMLElement,
  setting: () => UiScaleSetting,
  height: () => number,
): () => void {
  const apply = (): void => {
    const h = height();
    const rows = h / effectiveUiScale(setting(), h);
    // offsetHeight is the block's own height, before the transform.
    const s = shortWindow(h, effectiveUiScale(setting(), h)) ? barScale(rows, bar.offsetHeight) : 1;
    if (s === 1) root.style.removeProperty('--bar-scale');
    else root.style.setProperty('--bar-scale', String(s));
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener(SETTINGS_EVENT, apply);
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
  watch?.observe(bar);
  return (): void => {
    window.removeEventListener('resize', apply);
    window.removeEventListener(SETTINGS_EVENT, apply);
    watch?.disconnect();
  };
}
