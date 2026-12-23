import { objectiveColor } from '../render/health_bar';
import { CAMPS } from '../sim/content/camps';
import { ASPECTS } from '../sim/content/rings';
import { STRIKEPOSTS } from '../sim/content/strikeposts';
import type { Unit } from '../sim/unit';
import { creatureName } from './objective_line';

type Subject = Pick<
  Unit,
  'kind' | 'campKind' | 'postKind' | 'creatureId' | 'aspect' | 'ascendant'
> &
  Partial<Pick<Unit, 'mourner'>>;

const marks = {
  tower: `<path d="M11 41h26l-4-5H15zM16 33h16l-3-14H19zM13 11l5 3 6-9 6 9 5-3-3 6H16z"/>
    <path fill="#fff5c3" d="M24 19l4 6-4 6-4-6z"/>`,
  sanctum: `<path d="M24 4l10 14-10 15-10-15zM7 17l14 18v6L9 32zm34 0L27 35v6l12-9z"/>
    <path fill="#fff5c3" d="M24 4v29L14 18z"/>`,
  warden: `<path d="M5 7l13 11-2 7-9-6zm38 0L30 18l2 7 9-6zM24 6l5 12-5 8-5-8zM10 24l14 6 14-6-4 11-10 7-10-7z"/>
    <path fill="#fff5c3" d="M14 27l7 3v3l-5-2zm20 0-7 3v3l5-2z"/>`,
  pyrefang: `<path d="M20 5c14 6 8 15 13 16l3-7c12 20-5 29-12 29S2 36 11 19l3 6c7-8 9-12 6-20z"/>
    <path fill="#fff5c3" d="M24 21c-1 8-12 12 0 21 3-3 11-8 0-21z"/>`,
  voidmaul: `<path d="M5 13l9 5 10-12 10 12 9-5-5 18-14 11-14-11z"/>
    <path fill="#0b1626" d="M12 21l10 4-2 4-5-2zm24 0-10 4 2 4 5-2zM19 32h10l-5 6z"/>`,
  post: `<circle cx="24" cy="24" r="15" fill="none" stroke="url(#metal)" stroke-width="4"/>
    <circle cx="24" cy="24" r="6"/><path d="M22 4h4v11h-4zm0 29h4v11h-4zM4 22h11v4H4zm29 0h11v4H33z"/>`,
  camp: `<ellipse cx="9" cy="22" rx="4" ry="6"/><ellipse cx="39" cy="22" rx="4" ry="6"/>
    <ellipse cx="18" cy="13" rx="4.5" ry="7"/><ellipse cx="30" cy="13" rx="4.5" ry="7"/>
    <path d="M12 32q12-21 24 0c5 13-7 6-12 6s-17 7-12-6z"/>`,
  minion: `<path d="M9 22Q10 10 21 8v9h6V8q11 2 12 14H27l-3 5-3-5zM10 25l9 4 2 12-11-7zm28 0-9 4-2 12 11-7z"/>
    <path fill="#fff5c3" d="M22 5h4v12h-4z"/>`,
};

const badges = new Map<string, string>();

function badgeUrl(mark: keyof typeof marks, color: string): string {
  const key = mark + color;
  const cached = badges.get(key);
  if (cached) return cached;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="76" height="76" viewBox="0 0 48 48">
    <defs>
      <radialGradient id="ground"><stop stop-color="${color}" stop-opacity=".4"/><stop offset="1" stop-color="#081320"/></radialGradient>
      <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#fff5cc"/><stop offset=".76" stop-color="${color}"/></linearGradient>
    </defs>
    <rect width="48" height="48" fill="#081320"/><rect width="48" height="48" fill="url(#ground)"/>
    <path d="M3 12V3h9m24 0h9v9m0 24v9h-9m-24 0H3v-9" fill="none" stroke="#cfac6c" stroke-width="2"/>
    <g fill="url(#metal)">${marks[mark]}</g>
  </svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  badges.set(key, url);
  return url;
}

export function targetBadge(target: Subject, allied: boolean) {
  const color = objectiveColor(target, allied);
  const badge = (mark: keyof typeof marks, label: string) => ({
    label,
    color,
    image: badgeUrl(mark, color),
  });
  switch (target.kind) {
    case 'tower':
      return badge('tower', 'Tower');
    case 'sanctum':
      return badge('sanctum', 'Sanctum');
    case 'warden':
      return badge('warden', 'Warden');
    case 'post':
      return badge('post', STRIKEPOSTS[target.postKind ?? 'bare'].name);
    case 'camp':
      return badge('camp', CAMPS[target.campKind ?? 'spinecrest'].name);
    case 'creature': {
      if (!target.creatureId) return badge('camp', 'Creature');
      const name = creatureName(target.creatureId, target.ascendant);
      const aspect = target.aspect && !target.ascendant ? ` (${ASPECTS[target.aspect].name})` : '';
      return badge(target.creatureId, name + aspect);
    }
    case 'wight':
      return badge('minion', target.mourner ? 'Mourner' : 'Siltwight');
    default:
      return badge('minion', 'Minion');
  }
}
