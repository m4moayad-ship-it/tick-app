import { describe, expect, it } from 'vitest';
import {
  addDays,
  buildRrule,
  distanceM,
  fromHijri,
  hijriRange,
  occurrenceDays,
  parseRrule,
  pickRotation,
  rruleMatches,
  rruleValid,
  scheduleSlots,
  toHijri,
} from '../src/schedule.ts';

// نفس حالات supabase/tests/database/13_scheduling.sql
describe('rrule (mirror of app.rrule_valid / app.rrule_matches)', () => {
  it('validates the supported subset', () => {
    expect(rruleValid('FREQ=WEEKLY;BYDAY=SU,MO,TU')).toBe(true);
    expect(rruleValid('FREQ=MONTHLY;BYDAY=-1TH')).toBe(true);
    expect(rruleValid('FREQ=YEARLY')).toBe(false);
    expect(rruleValid('FREQ=WEEKLY;BYDAY=1FR')).toBe(false);
    expect(rruleValid('FREQ=DAILY;INTERVAL=0')).toBe(false);
    expect(rruleValid('FREQ=DAILY;COUNT=3')).toBe(false);
    expect(rruleValid('FREQ=DAILY;UNTIL=20261340')).toBe(false);
  });

  it('matches like the database', () => {
    expect(rruleMatches('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', '2026-11-15', '2026-11-29')).toBe(true);
    expect(rruleMatches('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU', '2026-11-15', '2026-11-22')).toBe(false);
    expect(rruleMatches('FREQ=MONTHLY;BYDAY=-1TH', '2026-01-01', '2026-11-26')).toBe(true);
    expect(rruleMatches('FREQ=MONTHLY;BYDAY=-1TH', '2026-01-01', '2026-11-19')).toBe(false);
    expect(rruleMatches('FREQ=MONTHLY', '2026-01-31', '2027-02-28')).toBe(false);
    expect(rruleMatches('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-01', '2027-02-28')).toBe(true);
    expect(rruleMatches('FREQ=DAILY;INTERVAL=3', '2026-11-15', '2026-11-21')).toBe(true);
    expect(rruleMatches('FREQ=DAILY;INTERVAL=3', '2026-11-15', '2026-11-20')).toBe(false);
    expect(rruleMatches('FREQ=DAILY;UNTIL=20261120', '2026-11-15', '2026-11-21')).toBe(false);
  });

  it('never matches before the start', () => {
    expect(rruleMatches('FREQ=DAILY', '2026-11-15', '2026-11-14')).toBe(false);
  });

  it('weekly without days repeats the start weekday', () => {
    expect(occurrenceDays('FREQ=WEEKLY', '2026-11-17', '2026-11-15', 14)).toEqual([
      '2026-11-17',
      '2026-11-24',
    ]);
  });

  it('first Friday of each month', () => {
    expect(occurrenceDays('FREQ=MONTHLY;BYDAY=1FR', '2026-11-01', '2026-11-01', 61)).toEqual([
      '2026-11-06',
      '2026-12-04',
    ]);
  });

  it('round-trips through build', () => {
    const r = parseRrule('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TH;UNTIL=20270101')!;
    expect(buildRrule(r)).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TH;UNTIL=20270101');
  });
});

describe('slots (mirror of app.schedule_slots)', () => {
  const day = '2026-11-20';
  it('applies retime, resize and a skip window', () => {
    const slots = scheduleSlots(
      ['06:00', '12:00'],
      10,
      [
        {
          id: 'season-time',
          startsOn: day,
          endsOn: day,
          action: 'retime',
          times: ['17:30', '03:00'],
          createdAt: '1',
        },
        {
          id: 'season-size',
          startsOn: day,
          endsOn: day,
          action: 'resize',
          sizeFactor: 0.5,
          createdAt: '2',
        },
        {
          id: 'maintenance',
          startsOn: day,
          endsOn: day,
          action: 'skip',
          fromTime: '01:00',
          toTime: '04:00',
          createdAt: '3',
        },
      ],
      day,
    );
    expect(slots).toEqual([
      { at: '03:00', size: 5, skippedBy: 'maintenance' },
      { at: '17:30', size: 5, skippedBy: null },
    ]);
  });
  it('ignores exceptions outside the day', () => {
    expect(
      scheduleSlots(
        ['08:00'],
        3,
        [{ id: 'x', startsOn: '2026-11-21', endsOn: '2026-11-22', action: 'skip' }],
        day,
      ),
    ).toEqual([{ at: '08:00', size: 3, skippedBy: null }]);
  });
});

describe('fair rotation (mirror of app.rotation_pick)', () => {
  const base = { present: true, qualified: true, expectedMinutes: 0, lastAssignedAt: null };
  it('picks the present, qualified member with the fewest tasks', () => {
    expect(
      pickRotation([
        { ...base, userId: 'w1', taskCount: 3 },
        { ...base, userId: 'w2', taskCount: 1 },
        { ...base, userId: 'w3', taskCount: 0, present: false },
        { ...base, userId: 'w4', taskCount: 0, qualified: false },
      ]),
    ).toBe('w2');
  });
  it('breaks ties by minutes, then the longest wait', () => {
    expect(
      pickRotation([
        { ...base, userId: 'a', taskCount: 1, expectedMinutes: 60 },
        {
          ...base,
          userId: 'b',
          taskCount: 1,
          expectedMinutes: 30,
          lastAssignedAt: '2026-11-12T10:00:00Z',
        },
        {
          ...base,
          userId: 'c',
          taskCount: 1,
          expectedMinutes: 30,
          lastAssignedAt: '2026-11-10T10:00:00Z',
        },
      ]),
    ).toBe('c');
  });
  it('returns null when nobody is present', () => {
    expect(pickRotation([{ ...base, userId: 'a', taskCount: 0, present: false }])).toBeNull();
  });
});

describe('distance (mirror of app.distance_m)', () => {
  it('measures about 56 m for 0.0005° of latitude', () => {
    expect(distanceM(21.4, 39.85, 21.4005, 39.85)).toBe(56);
  });
});

describe('Hijri (Umm al-Qura)', () => {
  it('round-trips a year of days', () => {
    for (let i = 0; i < 400; i += 7) {
      const day = addDays('2026-01-01', i);
      expect(fromHijri(toHijri(day))).toBe(day);
    }
  });
  it('gives Ramadan as a whole month', () => {
    const r = hijriRange(1448, 9)!;
    expect(toHijri(r.startsOn)).toEqual({ year: 1448, month: 9, day: 1 });
    expect(toHijri(addDays(r.endsOn, 1))).toEqual({ year: 1448, month: 10, day: 1 });
  });
  it('gives a range of days inside a month (Hajj 8–13 Dhu al-Hijjah)', () => {
    const r = hijriRange(1447, 12, 8, 13)!;
    expect(toHijri(r.startsOn).day).toBe(8);
    expect(toHijri(r.endsOn).day).toBe(13);
  });
});
