import { getSettings } from '../game/settings';
import type { PickMove } from '../render/pick_spell';
import type { PickStage } from '../render/pick_stage';
import type { ChampionDef } from '../sim/content/champions';
import { skinOf } from '../sim/content/skins';
import { abilityIconUrl } from './ability_icons';
import { describeCast } from './describe';
import { setRichLine } from './rich_text';
import { hideTooltip } from './tooltips';
import './pick_preview.css';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

export function pickPreview(teamColor: number) {
  const panel = element('section', 'pick-preview');
  panel.hidden = true;
  const top = element('div', 'pick-head');
  const name = element('h2', '');
  const close = element('button', 'menu-tab', 'Roster');
  top.append(name, close);
  const host = element('div', 'pick-stage');
  host.tabIndex = 0;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', 'Rotate champion by dragging or using the left and right arrows');
  const hint = element('span', 'pick-hint');
  const portrait = element('img', 'pick-art');
  portrait.alt = '';
  host.append(portrait, hint);
  const controls = element('div', 'pick-controls');
  const moves = element('div', 'pick-moves');
  const spells = element('div', 'pick-spells');
  const title = element('strong', 'pick-title');
  const line = element('div', 'pick-line');
  const description = element('div', 'pick-description');
  description.setAttribute('aria-live', 'polite');
  description.append(title, line);
  controls.append(moves, spells, description);
  panel.append(top, host, controls);
  let stage: PickStage | undefined;
  let generation = 0;
  let timeout = 0;
  let drag: number | undefined;
  let move: PickMove = 'Idle';
  let ready = false;
  const report = (ok: boolean) => {
    if (ok === ready && ok) return;
    ready = ok;
    host.classList.toggle('ready', ok);
    hint.textContent = ok ? '↔  Drag to rotate' : '3D unavailable';
    if (ok && move !== 'Idle') stage?.play(move);
  };
  function dispose() {
    generation++;
    clearTimeout(timeout);
    stage?.dispose();
    stage = undefined;
    panel.hidden = true;
  }
  close.onclick = () => {
    const selected = panel.parentElement?.querySelector<HTMLButtonElement>('.menu-champ.picked');
    dispose();
    selected?.focus();
  };
  host.onpointerdown = (e) => {
    if (!ready || !e.isPrimary || e.button !== 0) return;
    host.setPointerCapture(e.pointerId);
    drag = e.clientX;
  };
  host.onpointermove = (e) => {
    if (drag === undefined || !host.hasPointerCapture(e.pointerId)) return;
    stage?.rotate(((drag - e.clientX) * Math.PI * 2) / Math.max(1, host.clientWidth));
    drag = e.clientX;
  };
  host.onlostpointercapture = () => {
    drag = undefined;
  };
  host.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    stage?.rotate(e.key === 'ArrowRight' ? 0.3 : -0.3);
  };
  function show(c: ChampionDef, skin: number, art?: string) {
    const request = ++generation;
    hideTooltip();
    const opening = panel.hidden;
    ready = false;
    stage?.hide();
    panel.hidden = false;
    host.classList.remove('ready');
    hint.textContent = 'Loading 3D…';
    name.textContent = c.name.split(',')[0] ?? c.name;
    portrait.hidden = !art;
    if (art) portrait.src = art;
    const look = skinOf(c.id, skin);
    moves.replaceChildren();
    spells.replaceChildren();
    const buttons = new Map<PickMove, HTMLButtonElement>();
    function choose(key: PickMove) {
      move = key;
      for (const [k, b] of buttons) b.setAttribute('aria-pressed', String(k === key));
      if (key === 'Idle' || key === 'Run' || key === 'Attack') {
        title.textContent =
          key === 'Idle' ? `${c.role} · ${look.name}` : key === 'Run' ? 'Run' : 'Basic attack';
        line.textContent =
          key === 'Idle'
            ? c.blurb
            : key === 'Run'
              ? `Movement speed · ${c.base.moveSpeed}`
              : `Range · ${c.base.attackRange}   /   Attack damage · ${c.base.ad}`;
      } else {
        const ab = c.abilities[key];
        title.textContent = ab.name;
        setRichLine(line, describeCast(ab.spec, ab.castRange).join(' '));
      }
      description.scrollTop = 0;
      if (ready) stage?.play(move);
    }
    for (const k of ['Idle', 'Run', 'Attack', 'Q', 'W', 'E', 'R'] as const) {
      const b = element('button', '', k);
      if (k === 'Idle' || k === 'Run' || k === 'Attack') moves.append(b);
      else {
        const ab = c.abilities[k];
        const icon = element('img', '');
        icon.src = abilityIconUrl(k, ab, c.id);
        icon.alt = '';
        b.title = ab.name;
        b.setAttribute('aria-label', `${k} · ${ab.name}`);
        b.replaceChildren(icon, element('span', '', k));
        spells.append(b);
      }
      b.onclick = () => choose(k);
      buttons.set(k, b);
    }
    choose('Idle');
    if (opening && window.innerWidth <= 1100) {
      host.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    }
    // The template downloads are shared with the upcoming match. Cancel
    // pending previews, and discard late clones without disturbing that cache.
    clearTimeout(timeout);
    timeout = window.setTimeout(async () => {
      try {
        const { PickStage } = await import('../render/pick_stage');
        if (request !== generation) return;
        stage ??= new PickStage(host, getSettings().reducedEffects, report);
        await stage.show(c, skin, teamColor);
      } catch (error) {
        if (request !== generation) return;
        console.warn('Preview unavailable', error);
        report(false);
      }
    }, 110);
  }
  return { panel, show, dispose };
}
