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
