import {
  addDays,
  dayOfWeek,
  formatLongDate,
  formatShortDate,
  isValidLocalDate,
  isValidTime,
  localDate,
  localTime,
  orderedWeekdays,
  weekdayName,
  zonedTimeToInstant,
} from './dates.js';

describe('local dates by timezone', () => {
  it('uses the timezone, not UTC', () => {
    // 17:30 UTC on 1 Dec is 01:30 on 2 Dec in Manila (UTC+8).
    const instant = new Date('2026-12-01T17:30:00Z');
    expect(localDate(instant, 'Asia/Manila')).toBe('2026-12-02');
    expect(localDate(instant, 'UTC')).toBe('2026-12-01');
    expect(localTime(instant, 'Asia/Manila')).toBe('01:30');
  });

  it('handles midnight exactly', () => {
    expect(localDate(new Date('2026-12-01T16:00:00Z'), 'Asia/Manila')).toBe('2026-12-02');
    expect(localTime(new Date('2026-12-01T16:00:00Z'), 'Asia/Manila')).toBe('00:00');
  });
});

describe('validation', () => {
  it('checks dates', () => {
    expect(isValidLocalDate('2026-02-28')).toBe(true);
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2026-13-01')).toBe(false);
    expect(isValidLocalDate('26-1-1')).toBe(false);
  });

  it('checks times', () => {
    expect(isValidTime('09:05')).toBe(true);
    expect(isValidTime('23:59:59')).toBe(true);
    expect(isValidTime('24:00')).toBe(false);
    expect(isValidTime('9:5')).toBe(false);
  });
});

describe('date arithmetic', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('knows the weekday', () => {
    expect(dayOfWeek('2026-12-11')).toBe(5); // Friday
    expect(weekdayName(5)).toBe('Friday');
    expect(weekdayName(9)).toBe('');
  });

  it('rejects invalid dates', () => {
    expect(() => addDays('nope', 1)).toThrow('Invalid date: nope');
  });

  it('orders weekdays from the week start', () => {
    expect(orderedWeekdays(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(orderedWeekdays(0)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('zonedTimeToInstant (back-dating)', () => {
  it('finds the instant for a wall-clock time', () => {
    expect(zonedTimeToInstant('2026-12-02', '01:30', 'Asia/Manila').toISOString()).toBe(
      '2026-12-01T17:30:00.000Z',
    );
  });

  it('handles daylight saving time', () => {
    // New York: UTC−5 in winter, UTC−4 in summer.
    expect(zonedTimeToInstant('2026-01-15', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-01-15T14:00:00.000Z',
    );
    expect(zonedTimeToInstant('2026-07-15', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-07-15T13:00:00.000Z',
    );
  });

  it('rejects a bad time', () => {
    expect(() => zonedTimeToInstant('2026-01-15', '25:00', 'UTC')).toThrow('Invalid time: 25:00');
  });
});

describe('display', () => {
  it('formats long and short dates', () => {
    expect(formatLongDate('2026-11-02')).toBe('Monday, 2 November');
    expect(formatShortDate('2026-11-02')).toBe('Mon, 2 Nov 2026');
  });
});
