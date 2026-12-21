import { getSettings } from '../game/settings';
import type { PickStage } from '../render/pick_stage';
import type { ChampionDef } from '../sim/content/champions';
import { skinOf } from '../sim/content/skins';
import type { AbilityKey } from '../sim/types';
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
  const spells = element('div', 'pick-spells');
  const plan = element('button', 'pick-plan', 'Plan');
  plan.type = 'button';
  plan.setAttribute('aria-label', 'Champion overview and goals');
  const title = element('strong', 'pick-title');
  const line = element('div', 'pick-line');
  const description = element('div', 'pick-description');
  description.setAttribute('aria-live', 'polite');
  description.append(title, line);
  controls.append(spells, description);
  panel.append(top, host, controls);
  let stage: PickStage | undefined;
  let generation = 0;
  let timeout = 0;
  let drag: number | undefined;
  let selectedSpell: AbilityKey | undefined;
  let subtitle = '';
  let goalLine = '';
  let playLine = '';
  const showPlan = () => {
    selectedSpell = undefined;
    for (const button of spells.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button === plan));
    title.textContent = goalLine;
    line.textContent = playLine;
    description.scrollTop = 0;
  };
  plan.onclick = showPlan;
  let ready = false;
  const report = (ok: boolean) => {
    if (ok === ready && ok) return;
    ready = ok;
    host.classList.toggle('ready', ok);
    hint.textContent = ok ? '↔  Drag to rotate' : '3D unavailable';
    if (ok && selectedSpell) stage?.play(selectedSpell);
  };
  function dispose() {
    generation++;
    clearTimeout(timeout);
    stage?.dispose();
    stage = undefined;
    panel.hidden = true;
  }
  function closePreview() {
    const selected = panel.parentElement?.querySelector<HTMLButtonElement>('.menu-champ.picked');
    dispose();
    selected?.focus();
  }
  close.onclick = closePreview;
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
    selectedSpell = undefined;
    spells.replaceChildren();
    subtitle = `${c.role} · ${look.name}`;
    goalLine = subtitle;
    playLine = c.blurb;
    title.textContent = subtitle;
    line.textContent = c.blurb;
    description.scrollTop = 0;
    for (const key of ['Q', 'W', 'E', 'R'] as const) {
      const ab = c.abilities[key];
      const b = element('button', '');
      b.type = 'button';
      const icon = element('img', '');
      icon.src = abilityIconUrl(key, ab, c.id);
      icon.alt = '';
      b.title = ab.name;
      b.setAttribute('aria-label', `${key} · ${ab.name}`);
      b.setAttribute('aria-pressed', 'false');
      b.append(icon, element('span', '', key));
      b.onclick = () => {
        selectedSpell = key;
        for (const button of spells.querySelectorAll('button'))
          button.setAttribute('aria-pressed', String(button === b));
        title.textContent = ab.name;
        setRichLine(line, describeCast(ab.spec, ab.castRange).join(' '));
        description.scrollTop = 0;
        if (ready) stage?.play(key);
      };
      spells.append(b);
    }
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
  // The royale picker can receive a new goal while a spell is selected.
  // Keep the spell open and let Plan restore the latest words, even on a
  // phone where the overview beside the model has no room.
  function intro(goal: string, play?: string): void {
    if (panel.hidden) return;
    const heading = goal ? `${subtitle} · ${goal}` : subtitle;
    const detail = play ?? playLine;
    if (plan.parentElement !== spells) spells.append(plan);
    else if (heading === goalLine && detail === playLine) return;
    goalLine = heading;
    playLine = detail;
    if (!selectedSpell) showPlan();
  }
  return { panel, show, intro, close: closePreview, dispose };
}
