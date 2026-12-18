import { describe, expect, it } from 'vitest';
import { aspectColor, WRATH_COLOR } from '../src/render/aspect_colors';
import { targetBadge } from '../src/ui/target_badge';

const subject = {
  campKind: null,
  creatureId: null,
  postKind: null,
  aspect: null,
  ascendant: false,
};

describe('combat target portraits', () => {
  it('distinguishes objectives and minions without initials', () => {
    const kinds = ['tower', 'sanctum', 'minion', 'warden', 'post', 'camp'] as const;
    const icons = kinds.map((kind) => targetBadge({ ...subject, kind }, false).image);
    expect(new Set(icons).size).toBe(kinds.length);
    for (const icon of icons) {
      expect(icon).toMatch(/^data:image\/svg\+xml,/);
      expect(decodeURIComponent(icon)).not.toContain('<text');
    }
  });

  it('gives towers team colors and keeps the same camp color for both teams', () => {
    const tower = { ...subject, kind: 'tower' } as const;
    expect(targetBadge(tower, true).color).not.toBe(targetBadge(tower, false).color);
    const camp = { ...subject, kind: 'camp', campKind: 'barkmaw' } as const;
    expect(targetBadge(camp, true)).toEqual(targetBadge(camp, false));
    expect(targetBadge(camp, true).label).toBe('Barkmaw');
  });

  it('names the current aspect and uses the Ascendant name and color after it', () => {
    const beast = { ...subject, kind: 'creature', creatureId: 'pyrefang', aspect: 'tide' } as const;
    const tide = targetBadge(beast, false);
    expect(tide).toMatchObject({ label: 'Pyrefang (Tide)', color: aspectColor('tide').css });
    const ascendant = targetBadge({ ...beast, ascendant: true, aspect: null }, false);
    expect(ascendant).toMatchObject({ label: 'Pyrefang Ascendant', color: WRATH_COLOR.css });
    const other = targetBadge({ ...beast, creatureId: 'voidmaul' }, false);
    expect(tide.image).not.toBe(other.image);
  });
});
