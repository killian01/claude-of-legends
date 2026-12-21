// Local input, kept dumb: it reports ground points and key presses; the
// entry point decides what they mean. Keys: right-click move/attack, A
// attack-move, B recall, QWER abilities, DF sigils, P shop, Tab scoreboard,
// Enter chat, G ping, Space center camera, Escape menu, 1 2 3 a battle
// royale's Graft card, the arrows walk (key_walk.ts). While the menu is up only Escape is the game's
// (menu_keys.ts).

import type { Renderer } from '../render/renderer';
import type { AbilityKey, Vec2 } from '../sim/types';
import { cardOfKey } from '../ui/royale_grafts';
import { heldFromBrowser } from './browser_keys';
import { isWalkKey } from './key_walk';
import { pointOnStage } from './match_stage';
import { menuKey } from './menu_keys';
import type { SlotPress } from './thumb_cast';

export interface InputHandlers {
  onRightClick(p: Vec2, screenX: number, screenY: number): void;
  // Left-click selects a unit (target frame) or clears the selection.
  onLeftClick(screenX: number, screenY: number): void;
  onHover(screenX: number, screenY: number): void;
  // Aim-then-cast: keydown begins aiming (the range preview follows the
  // cursor); keyup fires the cast at the cursor's CURRENT ground point. A
  // quick tap therefore still casts almost instantly, and holding lets the
  // player place the shape before committing. aim is null when the cursor
  // has no ground under it at release.
  onCast(key: AbilityKey, aim: Vec2): void;
  onAimEnd(key: AbilityKey, aim: Vec2 | null): void;
  onLevelAbility(key: AbilityKey): void;
  onCastSigil(slot: number, aim: Vec2): void;
  onStop(): void;
  onAttackMove(aim: Vec2): void;
  onRecall(): void;
  onRecenterCamera(): void;
  onToggleShop(): void;
  onToggleScoreboard(): void;
  onToggleMenu(): void;
  onOpenChat(): void;
  onPing(aim: Vec2): void;
  // A battle royale's Graft card by its key, 1 to 3 as 0 to 2: true when an
  // offer was open to take it.
  onPickCard?(card: number): boolean;
  // The keys 1 to 6 drink from that bag slot, as 0 to 5 (a Sapdraught).
  onDrinkSlot?(slot: number): void;
  // The left thumb's stick (thumb_stick.ts): a world direction, unit
  // length, every frame while the thumb steers; null when it rests or
  // lifts. The handler turns it into the sim's move orders.
  onThumbMove(dir: Vec2 | null): void;
  // The right thumb on a slot (thumb_cast.ts). While it slides, the aim:
  // a world direction and how far along the range, 0..1, or null once
  // back in the dead zone. Then the press ends as a quick tap, an aimed
  // cast, or a cancel. The release carries the final slide, which can
  // differ from the last preview. The attack button asks for the nearest enemy.
  onThumbAim(key: AbilityKey, dir: Vec2 | null, k: number): void;
  onThumbCast(key: AbilityKey, press: SlotPress, slide?: { dir: Vec2; k: number }): void;
  onThumbSigil(slot: number, press: SlotPress, dir: Vec2 | null, k: number): void;
  onThumbAttack(): void;
  isTyping(): boolean;
  // The pause menu is up: the keyboard is the menu's (menu_keys.ts).
  isMenuOpen(): boolean;
  // Any game key without Alt, lowered, before it does its own thing
  // (ui/walk_hint.ts listens for W A S D).
  onKey?(lower: string): void;
  // An arrow key held or let go (game/key_walk.ts); null: the window lost
  // the keyboard and every arrow is let go.
  onWalkKey?(key: string | null, down: boolean): void;
}

const ABILITY_KEYS: Readonly<Record<string, AbilityKey>> = {
  q: 'Q',
  w: 'W',
  e: 'E',
  r: 'R',
};

const SIGIL_KEYS: Readonly<Record<string, number>> = { d: 0, f: 1 };

// Returns a teardown that detaches every listener, so a match can end
// without leaving dead handlers on the window (the menu comes back on the
// same page now; there is no reload to sweep them away).
export function setupInput(renderer: Renderer, handlers: InputHandlers): () => void {
  const el = renderer.domElement;
  let mouseX = 0;
  let mouseY = 0;

  // Touch pointers are not this module's: game/touch.ts gives them their
  // own tap and drag semantics, and a finger has no hover. The screen
  // points handed on are the match stage's (game/match_stage.ts), the
  // page's own unless the stage is turned for a phone held upright.
  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const p = pointOnStage(el, e.clientX, e.clientY);
    mouseX = p.x;
    mouseY = p.y;
    handlers.onHover(p.x, p.y);
  };
  el.addEventListener('pointermove', onPointerMove);

  const onContextMenu = (e: Event): void => e.preventDefault();
  el.addEventListener('contextmenu', onContextMenu);

  const onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const at = pointOnStage(el, e.clientX, e.clientY);
    mouseX = at.x;
    mouseY = at.y;
    if (e.button === 0) {
      handlers.onLeftClick(at.x, at.y);
      return;
    }
    if (e.button !== 2) return;
    const p = renderer.groundPointAt(at.x, at.y);
    if (p) handlers.onRightClick(p, at.x, at.y);
  };
  el.addEventListener('pointerdown', onPointerDown);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (handlers.isTyping()) return;
    // Firefox's menu bar and Quick Find stay shut (browser_keys.ts).
    if (heldFromBrowser(e.key)) e.preventDefault();
    if (handlers.isMenuOpen()) {
      if (menuKey(e.key) === 'close') handlers.onToggleMenu();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (!e.repeat) handlers.onToggleScoreboard();
      return;
    }
    if (e.key === 'Escape') {
      handlers.onToggleMenu();
      return;
    }
    if (e.key === 'Enter') {
      handlers.onOpenChat();
      return;
    }
    if (e.key === ' ') {
      handlers.onRecenterCamera();
      return;
    }
    if (isWalkKey(e.key)) {
      e.preventDefault();
      if (!e.repeat) handlers.onWalkKey?.(e.key, true);
      return;
    }
    if (e.repeat) return;
    const card = cardOfKey(e.key);
    if (card !== null && handlers.onPickCard?.(card)) {
      e.preventDefault();
      return;
    }
    if (!e.altKey && e.key >= '1' && e.key <= '6') {
      handlers.onDrinkSlot?.(Number(e.key) - 1);
      return;
    }
    const aim = (): Vec2 | null => renderer.groundPointAt(mouseX, mouseY);
    const lower = e.key.toLowerCase();
    if (!e.altKey) handlers.onKey?.(lower);
    // Alt + ability key spends a skill point (Ctrl is browser-reserved).
    if (e.altKey) {
      const levelKey = ABILITY_KEYS[lower];
      if (levelKey) {
        e.preventDefault();
        handlers.onLevelAbility(levelKey);
        return;
      }
    }
    if (lower === 'p') {
      handlers.onToggleShop();
      return;
    }
    if (lower === 'b') {
      handlers.onRecall();
      return;
    }
    if (lower === 'a') {
      const p = aim();
      if (p) handlers.onAttackMove(p);
      return;
    }
    if (lower === 'g') {
      const p = aim();
      if (p) handlers.onPing(p);
      return;
    }
    if (lower === 's') {
      handlers.onStop();
      return;
    }
    const sigilSlot = SIGIL_KEYS[lower];
    if (sigilSlot !== undefined) {
      const p = aim();
      if (p) handlers.onCastSigil(sigilSlot, p);
      return;
    }
    const key = ABILITY_KEYS[lower];
    if (!key) return;
    const p = aim();
    if (p) handlers.onCast(key, p);
  };
  window.addEventListener('keydown', onKeyDown);

  const onKeyUp = (e: KeyboardEvent): void => {
    // An arrow let go is let go, whatever opened meanwhile.
    if (isWalkKey(e.key)) handlers.onWalkKey?.(e.key, false);
    const typing = handlers.isTyping();
    if (!typing && heldFromBrowser(e.key)) e.preventDefault();
    const key = ABILITY_KEYS[e.key.toLowerCase()];
    if (!key) return;
    // A HUD action can take the keyboard between press and release.
    // Drop the aim without picking a point through the overlay.
    const covered = typing || handlers.isMenuOpen();
    handlers.onAimEnd(key, covered ? null : renderer.groundPointAt(mouseX, mouseY));
  };
  window.addEventListener('keyup', onKeyUp);
  const onBlur = (): void => handlers.onWalkKey?.(null, false);
  window.addEventListener('blur', onBlur);

  return () => {
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('contextmenu', onContextMenu);
    el.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
