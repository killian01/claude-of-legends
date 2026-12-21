import { describe, expect, it } from 'vitest';
import { type CombatNote, personalCombat } from '../src/net/combat_notes';
import type { Contact } from '../src/sim/combat/contact';
import type { SimEvent } from '../src/sim/sim';
import { DuelFeedback, meter } from '../src/ui/duel_feedback';

const hit = (cue: Contact, targetId = 10): CombatNote => ({ e: 'contact', cue, targetId });
const damage = (physical: number, magic = 0, pure = 0): CombatNote => ({
  e: 'hurt',
  physical,
  magic,
  true: pure,
});

describe('one personal call at a time', () => {
  it('explains each glancing result once, only when it was actually displayed', () => {
    const hud = new DuelFeedback();
    expect(hud.step(1, false, [hit('slow'), hit('pin', 11)], null)?.follow).toBe('W');
    expect(hud.step(2, false, [hit('slow')], null)?.text).toContain('Long shots pin');
    hud.step(3, true, [], null);
    expect(hud.step(5, false, [hit('slow')], null)?.text).toBe('E · Slowed');
    expect(hud.step(6, false, [hit('crush')], null)?.follow).toBe('Q');
    expect(hud.step(7, false, [hit('pin')], 10)?.follow).toBeUndefined();
    hud.reset();
    expect(hud.step(1, false, [hit('slow')], null)?.lesson).toBe(true);
  });
  it('rewards connecting two moves against the same target once, within the window', () => {
    const hud = new DuelFeedback();
    hud.step(2, false, [hit('pin')], null);
    expect(hud.step(3, false, [hit('twin', 11)], null)?.style).toBe('skill');
    expect(hud.step(4, false, [hit('twin')], null)?.style).toBe('combo');
    expect(hud.step(5, false, [hit('twin')], null)?.style).toBe('skill');
    hud.step(6, false, [hit('crush')], null);
    expect(hud.step(8.6, false, [hit('bash')], null)?.style).toBe('hit');
    hud.step(10, false, [hit('crush')], null);
    expect(hud.step(10.3, false, [hit('bash', 12), hit('bash')], null)?.text).toBe(
      'Wall stun + Slam',
    );
  });
  it('holds an opening combo above small hits without hiding a reset or follow-up', () => {
    const hud = new DuelFeedback();
    expect(hud.step(1, false, [hit('jab', 7)], null, 7)).toEqual({
      style: 'combo',
      targetId: 7,
      text: 'Opening combo · Attack + Q',
    });
    expect(hud.step(1.1, false, [hit('bash')], null)).toBeNull();
    expect(hud.step(1.2, false, [hit('reset', 7)], 7, 7)?.text).toBe('Q · Reset');
    expect(hud.step(2, false, [hit('crush', 7)], null, 7)?.follow).toBe('Q');
    expect(hud.step(3, false, [], null, 7)?.style).toBe('combo');
    expect(hud.step(4, true, [], null, 7)).toBeNull();
  });
  it('keeps the refund and double score on the same victim, regardless of event order', () => {
    for (const pair of [
      [hit('reset', 7), hit('revenge', 7)],
      [hit('revenge', 7), hit('reset', 7)],
    ]) {
      const hud = new DuelFeedback();
      expect(hud.step(1, false, pair, 7)?.text).toBe('Revenge · 2× score + Q reset');
      expect(hud.step(2, false, [hit('revenge', 7), hit('reset', 8)], 7)?.text).toBe(
        'Revenge · 2× score',
      );
    }
  });
  it('a small hit never buries a big play and a takedown can interrupt', () => {
    const hud = new DuelFeedback();
    expect(hud.step(1, false, [hit('rim'), hit('center', 11)], null)?.targetId).toBe(11);
    expect(hud.step(1.05, false, [hit('missE')], null)).toBeNull();
    expect(hud.step(1.1, false, [hit('dodge')], null)).toBeNull();
    expect(hud.step(1.2, false, [hit('lift', 15)], 12)).toEqual({
      text: 'Takedown',
      style: 'kill',
      targetId: 12,
    });
    expect(hud.step(2, false, [hit('dodge')], null)?.style).toBe('escape');
  });
  it('a finishing blow confirms the combo after the target left sight', () => {
    const hud = new DuelFeedback();
    hud.step(1, false, [hit('pin')], null);
    const notes = personalCombat(
      [
        { type: 'contact', unitId: 7, targetId: 10, cue: 'twin' },
        { type: 'death', unitId: 10, killerId: 7 },
      ],
      7,
      () => false,
    );
    expect(hud.step(1.1, false, notes, 10)).toEqual({
      text: 'Pin + Twinshot',
      style: 'kill',
      targetId: 10,
    });
  });
  it('keeps combo state within one life and one match', () => {
    const hud = new DuelFeedback();
    hud.step(1, false, [hit('pin')], null);
    hud.step(1.2, true, [], null);
    expect(hud.step(1.3, false, [hit('twin')], null)?.style).toBe('skill');
    hud.step(2, false, [hit('pin')], null);
    expect(hud.step(0, false, [hit('twin')], null)?.style).toBe('skill');
    hud.step(1, false, [hit('crush')], null);
    hud.reset();
    expect(hud.step(1.1, false, [hit('bash')], null)?.style).toBe('hit');
  });
  it('shows the next empowered attack or ability only for the right kit', () => {
    expect(meter('ashvyn', 1)?.sub).toBe('1/2');
    expect(meter('ashvyn', 2)?.sub).toBe('Ready');
    expect(meter('dain', 0)?.sub).toBe('0/4');
    expect(meter('dain', 4)?.sub).toBe('Ready');
    expect(meter('korrath', 2)).toBeNull();
  });
});

describe('death recap', () => {
  it('sums only recent health loss, freezes on death and clears on respawn', () => {
    const hud = new DuelFeedback();
    hud.step(0, false, [damage(200)], null);
    hud.step(5, false, [damage(48.4, 10, 5)], null);
    hud.step(7, true, [damage(31.3, 5)], null);
    expect(hud.recap).toBe('Last 6s  ·  80 physical  /  15 magic  /  5 true');
    hud.step(17, true, [damage(900)], null);
    expect(hud.recap).toContain('80 physical');
    hud.step(20, false, [], null);
    expect(hud.recap).toBe('');
    hud.step(21, true, [], null);
    expect(hud.recap).toBe('');
  });
  it('offers one timely counterplay tip without disclosing unseen sources', () => {
    const events: SimEvent[] = [
      { type: 'damage', targetId: 5, sourceId: 3, dtype: 'magic', amount: 125, overkill: 90 },
      { type: 'contact', unitId: 3, targetId: 5, cue: 'center' },
    ];
    const hidden = personalCombat(events, 5, () => false);
    expect(hidden).toEqual([damage(0, 35)]);
    const notes = personalCombat(events, 5, () => true);
    const hud = new DuelFeedback();
    hud.step(1, false, notes, null);
    hud.step(2, true, [damage(25)], null);
    expect(hud.recap).toContain('center of Emberfall');
    hud.step(10, false, notes, null);
    hud.step(14, true, [], null);
    expect(hud.recap).toBe('Last 6s  ·  35 magic');
  });
});
