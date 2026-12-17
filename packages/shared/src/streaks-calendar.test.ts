import {
  firstOfMonth,
  lastOfMonth,
  monthGrid,
  monthLabel,
  monthOf,
  shiftMonth,
} from './calendar.js';
import {
  computeStreak,
  formatStreak,
  goalForWeek,
  isMilestone,
  weekStartOf,
  weeklyGoalId,
  weeklyProgress,
  type GoalRow,
} from './streaks.js';

// Weeks start on Monday (1). 2026-11-02 is a Monday.
const MON = 1;
const week = (n: number) => {
  const d = new Date(Date.UTC(2026, 10, 2 + n * 7));
  return d.toISOString().slice(0, 10);
};
const days = (weekIndex: number, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 2 + weekIndex * 7 + i));
    return d.toISOString().slice(0, 10);
  });
const goal4: GoalRow[] = [{ effectiveFrom: week(0), goal: 4 }];

describe('weekStartOf', () => {
  it('finds the start of the week for any week start', () => {
    expect(weekStartOf('2026-11-05', MON)).toBe('2026-11-02');
    expect(weekStartOf('2026-11-02', MON)).toBe('2026-11-02');
    expect(weekStartOf('2026-11-01', MON)).toBe('2026-10-26'); // a Sunday
    expect(weekStartOf('2026-11-05', 0)).toBe('2026-11-01');
    expect(weekStartOf('2026-11-05', 6)).toBe('2026-10-31');
  });
});

describe('goalForWeek', () => {
  const goals: GoalRow[] = [
    { effectiveFrom: week(0), goal: 4 },
    { effectiveFrom: week(2), goal: 3 },
    { effectiveFrom: week(4), goal: null },
  ];
  it('uses the latest goal in effect that week', () => {
    expect(goalForWeek(goals, week(-1))).toBeNull();
    expect(goalForWeek(goals, week(1))).toBe(4);
    expect(goalForWeek(goals, week(2))).toBe(3);
    expect(goalForWeek(goals, week(5))).toBeNull();
  });
  it('does not depend on the order of the rows', () => {
    expect(goalForWeek([...goals].reverse(), week(3))).toBe(3);
  });
});

describe('weeklyProgress', () => {
  it('counts this week’s sessions against the goal', () => {
    const p = weeklyProgress([...days(0, 2), '2026-10-30', '2026-11-09'], goal4, '2026-11-05', MON);
    expect(p).toEqual({ weekStart: '2026-11-02', done: 2, goal: 4, met: false });
    expect(weeklyProgress(days(0, 4), goal4, '2026-11-05', MON).met).toBe(true);
    expect(weeklyProgress(days(0, 4), [], '2026-11-05', MON)).toMatchObject({
      goal: null,
      met: false,
    });
  });
});

describe('computeStreak', () => {
  const today = (w: number, dayOffset = 6) => days(w, dayOffset + 1)[dayOffset]!;

  it('counts consecutive weeks meeting the goal (4, 5, 4 → 3)', () => {
    const dates = [...days(0, 4), ...days(1, 5), ...days(2, 4)];
    expect(computeStreak(dates, goal4, today(2), MON)).toEqual({ current: 3, best: 3 });
  });

  it('resets to 0 after a week that missed the goal', () => {
    const dates = [...days(0, 4), ...days(1, 3)];
    expect(computeStreak(dates, goal4, today(2, 0), MON)).toEqual({ current: 0, best: 1 });
  });

  it('carries the streak during the current week until it ends', () => {
    const dates = [...days(0, 4), ...days(1, 2)];
    expect(computeStreak(dates, goal4, today(1, 3), MON)).toEqual({ current: 1, best: 1 });
  });

  it('counts the current week once the goal is met', () => {
    const dates = [...days(0, 4), ...days(1, 4)];
    expect(computeStreak(dates, goal4, today(1, 3), MON).current).toBe(2);
  });

  it('judges each week on the goal in effect then', () => {
    const goals: GoalRow[] = [
      { effectiveFrom: week(0), goal: 4 },
      { effectiveFrom: week(1), goal: 3 },
    ];
    const dates = [...days(0, 3), ...days(1, 3)];
    expect(computeStreak(dates, goals, today(1), MON)).toEqual({ current: 1, best: 1 });
  });

  it('skips weeks with no goal without breaking the streak', () => {
    const goals: GoalRow[] = [
      { effectiveFrom: week(0), goal: 2 },
      { effectiveFrom: week(1), goal: null },
      { effectiveFrom: week(2), goal: 2 },
    ];
    const dates = [...days(0, 2), ...days(2, 2)];
    expect(computeStreak(dates, goals, today(2), MON).current).toBe(2);
  });

  it('recalculates when a back-dated session completes a past week', () => {
    const dates = [...days(0, 4), ...days(1, 3), ...days(2, 4)];
    expect(computeStreak(dates, goal4, today(2), MON).current).toBe(1);
    expect(computeStreak([...dates, days(1, 7)[6]!], goal4, today(2), MON).current).toBe(3);
  });

  it('ignores future-dated sessions and handles no sessions', () => {
    expect(computeStreak([], goal4, today(0), MON)).toEqual({ current: 0, best: 0 });
    expect(computeStreak(days(3, 4), goal4, today(0), MON)).toEqual({ current: 0, best: 0 });
  });

  it('never breaks mid-week on rest days', () => {
    const dates = days(0, 4);
    expect(computeStreak(dates, goal4, today(1, 0), MON).current).toBe(1);
    expect(computeStreak(dates, goal4, today(1, 6), MON).current).toBe(1);
    expect(computeStreak(dates, goal4, today(2, 0), MON).current).toBe(0);
  });
});

describe('streak helpers', () => {
  it('knows milestones', () => {
    expect([3, 4, 12, 26, 52, 53, 104, 100].map(isMilestone)).toEqual([
      false,
      true,
      true,
      true,
      true,
      false,
      true,
      false,
    ]);
  });
  it('gives the same goal id on every device', () => {
    expect(weeklyGoalId('u1', '2026-11-02')).toBe(weeklyGoalId('u1', '2026-11-02'));
    expect(weeklyGoalId('u1', '2026-11-02')).not.toBe(weeklyGoalId('u1', '2026-11-09'));
  });
  it('formats a streak', () => {
    expect(formatStreak(0)).toBeNull();
    expect(formatStreak(1)).toBe('1 week in a row');
    expect(formatStreak(12)).toBe('12 weeks in a row');
  });
});

describe('calendar', () => {
  it('moves between months and years', () => {
    expect(monthOf('2026-11-05')).toEqual({ year: 2026, month: 11 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(monthLabel({ year: 2026, month: 11 })).toBe('November 2026');
    expect(firstOfMonth({ year: 2026, month: 2 })).toBe('2026-02-01');
    expect(lastOfMonth({ year: 2028, month: 2 })).toBe('2028-02-29');
  });

  it('lays a month out in weeks from the chosen week start', () => {
    const grid = monthGrid({ year: 2026, month: 11 }, MON);
    // 1 Nov 2026 is a Sunday: six blanks before it on a Monday-first grid.
    expect(grid[0]).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(grid[grid.length - 1]).toEqual(['2026-11-30', null, null, null, null, null, null]);
    expect(grid.every((row) => row.length === 7)).toBe(true);
    expect(monthGrid({ year: 2026, month: 11 }, 0)[0]![0]).toBe('2026-11-01');
    // February 2027 starts on a Monday and fills four rows exactly.
    expect(monthGrid({ year: 2027, month: 2 }, MON)).toHaveLength(4);
  });
});
