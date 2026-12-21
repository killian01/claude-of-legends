import { describe, expect, it, vi } from 'vitest';
import { gatherings } from '../server/social_events';
import { gatheringCalendar, playGathering } from '../src/ui/community';
import { SOLO_START_MS, soloMeetup } from '../src/ui/solo_meetup';

const start = Date.parse('2026-12-31T17:00:00Z');
const end = start + 3_600_000;

describe('Solo at Battle Royale Rush', () => {
  it('overrides a remembered crew only for Rush when playing from Social events', () => {
    const play = vi.fn();
    for (const event of gatherings(start)) playGathering(event.mode, play);
    expect(play.mock.calls).toEqual([['respawn', true], ['classic'], ['thornfray']]);
  });

  it('exports one local calendar entry for the same Rush with directions and no invitation token', () => {
    const events = gatherings(start - 1);
    const slot = soloMeetup(events, start - 1, 'Asia/Tokyo')!;
    const ics = gatheringCalendar(slot.event, start - 600000);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain(`UID:${start}@claudeoflegends.com\r\n`);
    expect(ics).toContain('DTSTART:20261231T170000Z\r\nDTEND:20261231T180000Z');
    expect(ics).toContain('TRIGGER:-PT10M');
    expect(ics.replaceAll('\r\n ', '')).toContain(
      'Solo Respawn at the start. Bots fill open spots.',
    );
    expect(ics).toContain('URL:https://claudeoflegends.com/\r\n');
    expect(ics).not.toMatch(/RRULE|#solo=/);
    expect(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    const other = events.find((e) => e.mode === 'classic')!;
    expect(gatheringCalendar(other)).not.toContain('Solo Respawn');
  });

  it('uses the listed event and all of its hour, including the first ten minutes', () => {
    const events = gatherings(start - 1);
    const event = events.find((e) => e.mode === 'respawn')!;
    expect(event.title).toBe('Battle Royale Rush');
    expect(event.at).toBe(start);
    expect(SOLO_START_MS).toBe(600_000);
    expect(soloMeetup(events, start - 1, 'Europe/Paris')).toEqual({
      event,
      active: false,
      label: 'Today 18:00',
    });
    for (const now of [start, start + SOLO_START_MS - 1]) {
      const offer = soloMeetup(events, now, 'Asia/Tokyo');
      expect(offer).toEqual({ event, active: true, label: 'Join now' });
      expect(offer?.event).toBe(event);
    }
    expect(soloMeetup(events, start + SOLO_START_MS)).toEqual({
      event,
      active: true,
      label: '50 min left',
    });
    expect(soloMeetup(events, end - 1)).toEqual({ event, active: true, label: '1 min left' });
    expect(soloMeetup(events, end)).toBeNull();
    expect(soloMeetup(gatherings(end), end, 'Europe/Paris')).toMatchObject({
      active: false,
      label: 'Tomorrow 18:00',
      event: { at: Date.parse('2027-01-01T17:00:00Z') },
    });
  });

  it('never guesses the next slot or substitutes a different event', () => {
    const events = gatherings(start);
    expect(soloMeetup([], start)).toBeNull();
    expect(
      soloMeetup(
        events.filter((e) => e.mode !== 'respawn'),
        start,
      ),
    ).toBeNull();
    expect(soloMeetup(events, end + 3_600_000)).toBeNull();
    const moved = {
      ...events.find((e) => e.mode === 'respawn')!,
      at: end,
      earned: true,
      reminder: true,
    };
    const merged = Object.freeze([...gatherings(end), moved]);
    expect(soloMeetup(merged, start, 'UTC')).toEqual({
      event: moved,
      active: false,
      label: 'Today 18:00',
    });
    expect(soloMeetup(merged, end)?.event).toBe(moved);
  });

  it.each([
    ['Europe/Paris', '2026-12-31T09:00:00Z', 'Today 18:00'],
    ['Asia/Tokyo', '2026-12-31T09:00:00Z', 'Tomorrow 02:00'],
    ['Asia/Tokyo', '2026-12-31T15:00:00Z', 'Today 02:00'],
    ['Asia/Bangkok', '2026-12-31T16:00:00Z', 'Tomorrow 00:00'],
    ['Asia/Kathmandu', '2026-12-31T12:00:00Z', 'Today 22:45'],
    ['Pacific/Honolulu', '2026-12-31T04:00:00Z', 'Tomorrow 07:00'],
    ['Pacific/Kiritimati', '2026-12-31T16:00:00Z', 'Today 07:00'],
  ])('uses the local date in %s at %s', (zone, now, label) => {
    const ms = Date.parse(now);
    expect(soloMeetup(gatherings(ms), ms, zone)).toMatchObject({
      event: { at: start },
      active: false,
      label,
    });
  });

  it.each([
    ['2026-03-28T20:00:00Z', '2026-03-29T16:00:00Z', 'Tomorrow 12:00'],
    ['2026-10-24T20:00:00Z', '2026-10-25T17:00:00Z', 'Tomorrow 13:00'],
  ])('follows the Paris clock change after %s', (now, slot, inNewYork) => {
    const ms = Date.parse(now);
    const events = gatherings(ms);
    expect(soloMeetup(events, ms, 'Europe/Paris')).toMatchObject({
      event: { at: Date.parse(slot) },
      active: false,
      label: 'Tomorrow 18:00',
    });
    expect(soloMeetup(events, ms, 'America/New_York')?.label).toBe(inNewYork);
    expect(soloMeetup(events, Date.parse(slot))?.label).toBe('Join now');
  });

  it('defaults to the device zone', () => {
    const now = start - 60_000;
    const events = gatherings(now);
    expect(soloMeetup(events, now)).toEqual(
      soloMeetup(events, now, Intl.DateTimeFormat().resolvedOptions().timeZone),
    );
  });
});
