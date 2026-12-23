import { COMPACT_ALLIES_FACE_PX, COMPACT_ALLIES_IN_PX, WIDE_DECK_PX } from './royale_layout';

// The keyboard layout uses the same elements and handlers as touch.
// Measure the HUD itself so interface zoom counts towards the space
// for the portrait, the inventory and the minimap.
export const COMBAT_HUD_CSS = `
.hud.keyboard { container-type: inline-size; }
/* Above the minimap, or alongside it when the stick moves it to the top. */
.hud-allies {
  --face: 38px; position: absolute; display: flex; gap: 6px; pointer-events: none;
  right: calc(12px + var(--safe-right, env(safe-area-inset-right, 0px)));
  bottom: calc(190px + var(--safe-bottom, env(safe-area-inset-bottom, 0px)));
}
.compact .hud-allies { --face: ${COMPACT_ALLIES_FACE_PX}px; gap: 4px; bottom: calc(132px + var(--safe-bottom, env(safe-area-inset-bottom, 0px))); }
.thumbs .hud-allies {
  flex-direction: column; bottom: auto; top: calc(58px + var(--safe-top, env(safe-area-inset-top, 0px)));
  right: calc(${COMPACT_ALLIES_IN_PX}px + var(--safe-right, env(safe-area-inset-right, 0px)));
}
.hud-allies > div {
  position: relative; width: var(--face); height: var(--face); border-radius: 50%;
  background: #091525; box-shadow: 0 0 0 1px #ddbd77, 0 0 0 3px #08101b, 0 3px 8px #000b;
}
.hud-allies img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; border-radius: inherit; }
.hud-allies i, .hud-allies > div::before {
  content: ''; position: absolute; z-index: 1; bottom: -1px; left: 3%; width: 94%; height: 4px;
  background: #80ecc5; transform-origin: left center; border-radius: 1px;
}
.hud-allies > div::before { background: #192c37; box-shadow: 0 0 0 1px #050c16; }
.hud-allies .critical { box-shadow: 0 0 0 2px #ff875c, 0 0 8px #ac2814; }
.hud-allies .critical i { background: #ff8c56; }
.hud-allies .down img { filter: grayscale(1) brightness(.42); }
.hud-allies b {
  position: absolute; inset: 0; display: grid; place-items: center; color: #ffedc8;
  font: 800 calc(var(--face) * .5) system-ui; text-shadow: 0 1px 3px #000;
}
.hud .hud-teamscore, .hud .hud-kda, .hud .hud-target,
.keyboard .hud-deck, .keyboard .hud-meta {
  background: linear-gradient(180deg, #162e3bf5, #080f1bf7);
  box-shadow: inset 0 0 0 2px #08111b, inset 0 3px 0 #f1d89942, 0 4px 12px #02071188;
  border: 1px solid #aa8d54; color: #fff3d4; border-radius: 5px;
  font-variant-numeric: tabular-nums;
}
.hud .hud-teamscore-label, .hud .hud-kda .cs { color: #d3bb89; }
.hud .hud-teamscore-clock { border-color: #9c8057; color: #fff3d4; }
.keyboard .hud-bottom { gap: 3px; }
.keyboard .hud-meta {
  font-size: 11px; font-weight: 600; padding: 5px 14px; text-align: center;
  border-color: #776749; background: #08111bed;
}
.keyboard .hud-meta:empty, .keyboard .hud-statuses:empty { display: none; }
.keyboard .hud-deck {
  position: relative; display: flex; flex-direction: column; align-items: center;
  padding: 10px 12px; gap: 6px; border-radius: 10px 10px 5px 5px;
  background: radial-gradient(ellipse at 50% 0, #234553a6, transparent 75%),
    linear-gradient(#142734fa, #060e18fa);
}
.keyboard .hud-deck::before {
  content: ''; position: absolute; inset: 1px 5% auto; height: 1px;
  background: linear-gradient(90deg, transparent, #ffe2a3, transparent);
}
.keyboard .hud-face { display: none; filter: brightness(1.25); }
.hud .hud-level {
  background: radial-gradient(circle at 50% 18%, #254459, #081421 80%);
  border-color: #d2af69; color: #ffedbb; box-shadow: 0 0 0 2px #070d15;
}
.keyboard .hud-bars { gap: 2px; }
.hud .hud-bar {
  border-radius: 2px; background: #070e17; box-shadow: 0 0 0 1px #000a;
}
.hud .hud-bar-fill {
  box-shadow: inset 0 1px 0 #ffffff60, inset 0 -4px 6px #0004;
}
.hud .hud-bar-text {
  font-size: 10px; font-weight: 700; text-shadow: 0 1px 2px black, 0 0 4px #07111c;
}
.keyboard .hud-slot:where(:not(.passive, .armed, .call, .hint)) {
  border-radius: 4px; background-color: #0e2330;
  box-shadow: inset 0 0 0 2px #060e18a1, 0 0 0 1px #020912;
}
.hud .hud-slot:where(:not(.armed, .nomana, .hint, .call, .passive)) { border-color: #b19a6c; }
.keyboard .hud-slot:hover:where(:not(.armed, .call, .hint)) { box-shadow: 0 0 8px #f7c76c99; }
.keyboard .hud-slot-key {
  top: 0; right: 0; min-width: 15px; background: #040912ce; text-align: center;
  border-radius: 0 2px 0 4px; font-size: 10px; line-height: 14px; z-index: 1; color: #ffe4ad;
}
.keyboard .rankable .hud-slot-cd:empty { background: #070f186b; }
.hud .hud-slot-cd.ticking {
  background: conic-gradient(#06152366 var(--sweep), #071323ed var(--sweep));
  text-shadow: 0 1px 2px #020711, 0 0 4px #020711, 0 0 6px #020711;
  font-variant-numeric: tabular-nums; font-weight: 750; pointer-events: none;
}
@supports (mask-composite: exclude) {
  .hud .hud-slot-cd.ticking::before {
    content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 2px;
    background: conic-gradient(#edb95c, #fff2bd var(--sweep), #45617b var(--sweep));
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
  }
  .hud.thumbs .hud-slot-cd.ticking::before { padding: 3px; }
}
.hud .hud-slot.recast .hud-slot-cd.ticking {
  color: #d7fff7; background: #102b3666; box-shadow: inset 0 0 0 2px #76eedb;
}
.hud .hud-slot.recast .hud-slot-cd.ticking::before {
  background: conic-gradient(#edfff9, #62ffdc var(--sweep), #225c60 var(--sweep));
}
.hud .hud-slot.recast .hud-slot-cd.ticking::after {
  content: '↩'; position: absolute; top: 0; left: 3px; font-size: 13px;
}
.keyboard .hud-steps { transition-property: opacity, visibility; }
.keyboard .hud-slot.passive .hud-slot-key { top: -4px; right: -3px; border-radius: 50%; }
.hud .hud-slot-pip { background: #08141f; border-color: #70787a; }
.hud .hud-slot-pip.on { background: #ffe394; border-color: #be924b; }
.hud.thumbs .hud-slot-pips { bottom: 4px; gap: 1px; }
.hud.thumbs .hud-slot-pip { border-radius: 50%; box-shadow: 0 0 2px #010811; }
.hud.thumbs .hud-slot-pip:is(:first-child, :last-child) { transform: translateY(-1px); }
.hud.thumbs .hud-slot-pips:has(:nth-child(5)) .hud-slot-pip:is(:first-child, :last-child) {
  transform: translateY(-5px);
}
.hud.thumbs .hud-slot-pips:has(:nth-child(5)) .hud-slot-pip:is(:nth-child(2), :nth-child(4)) {
  transform: translateY(-1px);
}
.keyboard .hud-slot-up {
  width: 24px; height: 19px; line-height: 16px; top: -22px;
  background: linear-gradient(#ffe69e, #c18b3b); border-color: #fff0ba;
  color: #111926; box-shadow: 0 0 0 2px #060e18, 0 0 10px #ffc26166;
}
.hud .hud-inv-slot {
  border-radius: 3px; border-color: #605745; background-color: #08121e;
  box-shadow: inset 0 2px 5px #0009;
}
.keyboard .hud-main .hud-gold {
  padding: 3px 6px; border-radius: 4px; font: bold 14px system-ui, sans-serif;
  background: #080f18; border: 1px solid #75603b; color: #ffda7f; justify-content: center;
}
.keyboard .hud-main button.hud-gold { cursor: pointer; }
.keyboard .hud-main button.hud-gold:hover { border-color: #ffda7f; background: #30291e; }
.keyboard .hud-hints { max-width: min(240px, calc(50% - 238px)); color: #e3e7e1; text-shadow: 0 1px 2px #000, 0 0 4px black; }
.keyboard .hud-slots { order: -1; }
.keyboard .hud-deck:has(.rankable) { padding-top: 27px; }

/* Keep touch targets, including the detached thumb cluster, in place. */
.hud.compact .hud-main, .hud.compact .hud-inv {
  background: #0c1928eb; border-radius: 6px;
  box-shadow: 0 0 0 3px #0c1928eb, 0 0 0 4px #9a8054;
}
.hud.compact .hud-slot-key {
  padding: 1px 3px; border-radius: 4px; background: #08121ee0; color: #ffe4ad; z-index: 1;
}
.hud.thumbs .hud-attack:not(:active) {
  background: radial-gradient(circle at 50% 20%, #365264, #081421 80%);
  box-shadow: inset 0 0 0 3px #0b1521, 0 0 0 2px #0b1521, 0 3px 8px #0009;
}
@container (min-width: ${WIDE_DECK_PX}px) {
  .keyboard .hud-hints { max-width: min(240px, calc(50% - 365px)); }
  .keyboard .hud-deck {
    display: grid; grid-template-columns: 90px auto 110px;
    grid-template-areas: "face spells items" "face bars items";
    gap: 8px 14px; padding: 12px 16px;
  }
  .keyboard .hud-main { display: contents; }
  .keyboard .hud-face {
    display: block; grid-area: face; width: 90px; height: 90px;
    border-radius: 50%; object-fit: cover; object-position: 50% 28%;
    border: 2px solid #deb870; box-shadow: 0 0 0 3px #0a1620, 0 0 0 4px #83673a;
  }
  .keyboard .hud-level {
    grid-area: face; z-index: 1; align-self: end; justify-self: center;
    width: 31px; height: 26px; border-radius: 6px; border-width: 1px; font-size: 15px;
  }
  .keyboard .hud-slots { grid-area: spells; align-items: center; gap: 7px; }
  .keyboard .hud-slot.passive { align-self: center; }
  .keyboard .hud-slot:has(.hud-slot-pips) { width: 50px; height: 50px; }
  .keyboard .hud-bars { grid-area: bars; width: 100%; }
  .keyboard .hud-bars .hud-bar { height: 14px; }
  .keyboard .hud-bars .hud-bar-text { line-height: 14px; font-size: 11px; }
  .keyboard .hud-bars .hud-bar:last-child { height: 11px; }
  .keyboard .hud-bars .hud-bar:last-child .hud-bar-text { line-height: 11px; font-size: 9px; }
  .keyboard .hud-inv { grid-area: items; display: grid; grid-template-columns: repeat(3, 1fr);
    gap: 4px; align-self: start; }
  .keyboard .hud-inv-label {
    grid-column: 1 / -1; text-align: center; margin: 0; color: #e9c785; letter-spacing: 2px;
  }
  .keyboard .hud-inv-slot { height: 34px; width: 34px; }
  .keyboard .hud-main .hud-gold { grid-area: items; align-self: end; height: 24px; }
}
`;
