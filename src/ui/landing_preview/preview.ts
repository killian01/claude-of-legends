import { CHAMPIONS } from '../../sim/content/champions';
import { fetchDiscordConfigured } from '../discord_entry';
import { splitName } from '../landing_champions';
import { el } from '../menu';
import type { Bar } from '../page';
import ashvyn from './ashvyn.webp';
import dain from './dain.webp';
import korrath from './korrath.webp';
import './preview.css';

export { championGuide } from './champions';
export { previewLadder } from './ladder';
export { door, heroButtons, mapChoices } from './modes';

const icons = {
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z',
  swords:
    'M14 11 6 3 2 2l1 4 8 8m2 2 4 4 3-3-4-4M2 22l5-5m-4-1 5 5M22 22l-5-5m4-1-5 5M4 17 18 3l4-1-1 4L7 20Z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  pause: 'M8 5v14M16 5v14',
  resume: 'M7 4v16l12-8Z',
  next: 'm9 5 7 7-7 7',
  prev: 'm15 5-7 7 7 7',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M5 19 19 5',
};
function icon(name: keyof typeof icons): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}

const SLIDE_MS = 6000;

function spotlight(hero: HTMLElement): () => void {
  const controls = el('div', 'spotlight');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Featured champions');
  const caption = el('div', 'spotlight-caption');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = el('button', 'spotlight-toggle');
  toggle.type = 'button';
  let paused = motion.matches;
  let visible = false;
  let timer: number | undefined;
  function schedule(): void {
    window.clearTimeout(timer);
    if (!paused && visible && !document.hidden)
      timer = window.setTimeout(() => show(active + 1), SLIDE_MS);
  }
  function setPaused(value: boolean): void {
    paused = value;
    toggle.setAttribute('aria-label', paused ? 'Resume slideshow' : 'Pause slideshow');
    toggle.replaceChildren(icon(paused ? 'resume' : 'pause'));
    caption.setAttribute('aria-live', paused ? 'polite' : 'off');
    schedule();
  }
  toggle.onclick = () => setPaused(!paused);
  const portraits = el('div', 'spotlight-portraits');
  let active = 0;
  const slides = Object.entries({ ashvyn, korrath, dain }).map(([id, src], i) => {
    const champion = splitName(CHAMPIONS[id]!.name);
    const art = el('img', 'spotlight-art');
    art.src = src;
    art.alt = '';
    art.fetchPriority = i === 0 ? 'high' : 'low';
    hero.prepend(art);
    const choose = el('button', '');
    choose.type = 'button';
    choose.dataset.champion = id;
    choose.setAttribute('aria-label', champion.name);
    const portrait = el('img', '');
    portrait.src = src;
    portrait.alt = '';
    choose.append(portrait);
    choose.onclick = () => show(i);
    portraits.append(choose);
    return { art, choose, champion };
  });
  function show(index: number): void {
    active = (index + slides.length) % slides.length;
    slides.forEach(({ art, choose, champion }, i) => {
      art.classList.toggle('selected', active === i);
      choose.setAttribute('aria-pressed', String(active === i));
      if (active === i)
        caption.replaceChildren(el('b', '', champion.name), el('small', '', champion.epithet));
    });
    schedule();
  }
  const arrow = (step: number): HTMLButtonElement => {
    const button = el('button', 'spotlight-skip');
    button.type = 'button';
    button.setAttribute('aria-label', step < 0 ? 'Previous champion' : 'Next champion');
    button.append(icon(step < 0 ? 'prev' : 'next'));
    button.onclick = () => show(active + step);
    return button;
  };
  controls.append(caption, arrow(-1), portraits, arrow(1), toggle);
  hero.append(controls);
  setPaused(paused);
  show(0);
  const observer = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    schedule();
  });
  const motionChanged = () => setPaused(motion.matches);
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', motionChanged);
  observer.observe(hero);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', schedule);
    motion.removeEventListener('change', motionChanged);
    window.clearTimeout(timer);
  };
}

interface Hero {
  compareScores: boolean;
  root: HTMLElement;
  hero: HTMLElement;
  bar: Bar;
  sections: Map<HTMLButtonElement, HTMLElement>;
  playBtn: HTMLButtonElement;
  presence: HTMLElement;
  toSign: HTMLButtonElement;
  royale: HTMLButtonElement;
  onDeparture: () => void;
}

function discordLink(page: Hero): HTMLAnchorElement {
  const link = el('a', 'preview-discord', 'Continue with Discord');
  link.hidden = true;
  void fetchDiscordConfigured().then((local) => {
    if (local) {
      link.href = '/api/discord/start';
      link.addEventListener('click', page.onDeparture);
    } else if (page.compareScores) {
      // The design server has no OAuth client. Keep its guest session separate.
      link.href = 'https://claudeoflegends.com/api/discord/start';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.append(el('small', '', 'claudeoflegends.com ↗'));
      link.hidden = false;
      page.root.querySelector('.auth-discord')?.append(link.cloneNode(true));
    } else return;
    link.hidden = false;
  });
  return link;
}

function navigation({ root, bar, sections, toSign }: Hero): void {
  const logo = el('img', '');
  logo.src = '/icon-192.png';
  logo.alt = 'Claude of Legends';
  const home = el('button', 'crest');
  home.type = 'button';
  home.setAttribute('aria-label', 'Home');
  home.append(logo);
  home.onclick = () => root.scrollTo({ top: 0 });
  bar.brand.replaceWith(home);
  toSign.prepend(icon('user'));

  const toggle = el('button', 'preview-menu');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Navigation');
  toggle.setAttribute('aria-controls', 'preview-links');
  bar.links.id = 'preview-links';
  bar.right.append(toggle);
  const menu = (open: boolean): void => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.replaceChildren(icon(open ? 'close' : 'menu'));
    bar.links.classList.toggle('expanded', open);
  };
  menu(false);
  toggle.onclick = () => {
    const open = !bar.links.classList.contains('expanded');
    menu(open);
    if (open) bar.links.querySelector('button')?.focus();
  };
  root.addEventListener('click', (e) => {
    if (!e.composedPath().includes(toggle) && bar.links.classList.contains('expanded')) menu(false);
  });
  bar.root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && bar.links.classList.contains('expanded')) {
      menu(false);
      toggle.focus();
    }
  });
  let highlighted: HTMLButtonElement | undefined;
  const update = (): void => {
    const edge = bar.root.getBoundingClientRect().bottom + 40;
    let current: HTMLButtonElement | undefined;
    for (const [button, section] of sections) {
      if (section.isConnected && !section.hidden && section.getBoundingClientRect().top <= edge)
        current = button;
    }
    if (root.scrollHeight - root.clientHeight - root.scrollTop <= 1) {
      current = Array.from(sections.keys()).at(-1);
    }
    if (highlighted === current) return;
    highlighted?.removeAttribute('aria-current');
    current?.setAttribute('aria-current', 'location');
    highlighted = current;
  };
  root.addEventListener('scroll', update, { passive: true });
  update();
}

export function mountHero(page: Hero): () => void {
  const { root, hero, playBtn, presence, royale } = page;
  root.classList.add('landing-preview');
  navigation(page);
  const title = el('h1', 'preview-title');
  const wordmark = el('img', '');
  wordmark.src = '/logo.webp';
  wordmark.alt = 'Claude of Legends';
  wordmark.fetchPriority = 'high';
  title.append(wordmark);
  const intro = el('div', 'preview-intro');
  const actions = el('div', 'preview-actions');
  playBtn.prepend(icon('swords'));
  royale.prepend(icon('globe'));
  actions.append(playBtn, royale);
  intro.append(
    title,
    el('p', '', 'Free to play in your browser'),
    actions,
    discordLink(page),
    presence,
  );
  hero.append(intro);
  return spotlight(hero);
}
