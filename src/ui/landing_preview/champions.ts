import { CHAMPION_LIST, type ChampionDef, homeLane } from '../../sim/content/champions';
import { abilityIconUrl, passiveIconUrl } from '../ability_icons';
import { setPortrait } from '../champion_art';
import { describeAbility } from '../describe';
import { splitName } from '../landing_champions';
import { el } from '../menu';
import { setRichLine } from '../rich_text';
import './champions.css';

const slots = ['P', 'Q', 'W', 'E', 'R'] as const;

function choice(label: string, picture: HTMLImageElement): HTMLButtonElement {
  const button = el('button', '');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  picture.alt = '';
  button.append(picture);
  return button;
}

function select(group: HTMLElement, button: HTMLButtonElement): void {
  for (const item of group.children) item.setAttribute('aria-pressed', String(item === button));
}

function showKit(host: HTMLElement, champion: ChampionDef): void {
  const { name, epithet } = splitName(champion.name);
  const lane = homeLane(champion.role);
  const hero = el('img', 'guide-art');
  hero.alt = '';
  hero.loading = 'lazy';
  setPortrait(hero, champion.id, 0x6b5a2e);
  const details = el('div', 'guide-details');
  const label = el('div', 'guide-role', champion.role);
  label.append(el('span', '', lane ? `${lane} lane` : 'Flex'));
  const nameplate = el('div', 'guide-name');
  nameplate.setAttribute('aria-live', 'polite');
  nameplate.append(label, el('h3', '', name), el('strong', '', epithet));
  const buttons = el('div', 'guide-spells');
  buttons.setAttribute('role', 'group');
  buttons.setAttribute('aria-label', `${name} abilities`);
  const info = el('div', 'guide-spell');
  info.setAttribute('aria-live', 'polite');
  for (const key of slots) {
    const ability = key === 'P' ? champion.passive : champion.abilities[key];
    const icon = el('img', '');
    icon.loading = 'lazy';
    icon.src =
      key === 'P'
        ? passiveIconUrl(champion.id)
        : abilityIconUrl(key, champion.abilities[key], champion.id);
    const kind = key === 'P' ? 'Passive' : key;
    const button = choice(`${kind} · ${ability.name}`, icon);
    button.append(el('span', '', key));
    const show = (): void => {
      select(buttons, button);
      const description = el('p', '');
      if (key === 'P') description.textContent = champion.passive.description;
      else
        setRichLine(description, describeAbility(key, champion.abilities[key]).slice(1).join(' '));
      const title = el('h4', '', ability.name);
      if (key === 'P' || key === 'R')
        title.append(el('small', '', key === 'P' ? 'Passive' : 'Ultimate'));
      info.replaceChildren(title, description);
    };
    button.onclick = show;
    buttons.append(button);
  }
  buttons.querySelector('button')?.click();
  details.append(nameplate, el('p', 'guide-blurb', champion.blurb), buttons, info);
  host.replaceChildren(hero, details);
}

// Browsing the roster never writes the player's pick or requires a session.
export function championGuide(): HTMLElement {
  const section = el('section', 'pg-sec guide');
  const head = el('div', 'pg-sec-head');
  head.append(
    el('h2', 'pg-h2', 'Explore the champions'),
    el('span', 'guide-count', String(CHAMPION_LIST.length)),
  );
  const roster = el('div', 'guide-roster');
  roster.setAttribute('role', 'group');
  roster.setAttribute('aria-label', 'Champions');
  const panel = el('div', 'guide-panel');
  for (const champion of CHAMPION_LIST) {
    const portrait = el('img', '');
    portrait.loading = 'lazy';
    setPortrait(portrait, champion.id, 0x6b5a2e);
    const { name } = splitName(champion.name);
    const button = choice(name, portrait);
    button.append(el('span', '', name));
    button.onclick = () => {
      select(roster, button);
      showKit(panel, champion);
    };
    roster.append(button);
  }
  roster.querySelector('button')?.click();
  section.append(head, roster, panel);
  return section;
}
