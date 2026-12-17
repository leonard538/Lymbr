import {
  bodyWeightSeries,
  bodyweightOn,
  rangeStart,
  seriesChange,
  type BodyMetricRow,
} from './body.js';
import { combineMuscles, variationMuscles } from './muscles.js';
import { dayLetter, formatSchedule, planReminders, plansScheduledOn } from './reminders.js';

describe('muscles', () => {
  const exercise = [{ muscleGroupId: 1, role: 'primary' as const }];
  const override = [{ muscleGroupId: 5, role: 'primary' as const }];

  it('uses a variation override when it has one', () => {
    expect(variationMuscles(exercise, [])).toBe(exercise);
    expect(variationMuscles(exercise, override)).toBe(override);
  });

  it('combines muscles for a plan; primary wins', () => {
    expect(
      combineMuscles([
        [
          { muscleGroupId: 9, role: 'secondary' },
          { muscleGroupId: 1, role: 'primary' },
        ],
        [
          { muscleGroupId: 1, role: 'secondary' },
          { muscleGroupId: 5, role: 'secondary' },
        ],
      ]),
    ).toEqual({ primary: [1], secondary: [5, 9] });
  });
});

describe('body weight', () => {
  const rows: BodyMetricRow[] = [
    { measuredOn: '2026-12-10', weightKg: 72, createdAt: '2026-12-10T08:00:00Z' },
    { measuredOn: '2026-12-10', weightKg: 71.5, createdAt: '2026-12-10T20:00:00Z' },
    { measuredOn: '2026-12-10', weightKg: 73, createdAt: '2026-12-10T07:00:00Z' },
    { measuredOn: '2026-12-01', weightKg: 73, createdAt: '2026-12-01T08:00:00Z' },
    { measuredOn: '2025-06-01', weightKg: 80, createdAt: '2025-06-01T08:00:00Z' },
    { measuredOn: '2026-12-05', weightKg: null, createdAt: '2026-12-05T08:00:00Z' },
    { measuredOn: '2026-12-20', weightKg: 70, createdAt: '2026-12-20T08:00:00Z' },
  ];

  it('computes range starts', () => {
    expect(rangeStart('week', '2026-12-11')).toBe('2026-12-05');
    expect(rangeStart('all', '2026-12-11')).toBeNull();
  });

  it('keeps the latest entry per day within the range, oldest first', () => {
    expect(bodyWeightSeries(rows, 'month', '2026-12-11', 'kg')).toEqual([
      { date: '2026-12-01', value: 73 },
      { date: '2026-12-10', value: 71.5 },
    ]);
    expect(bodyWeightSeries(rows, 'week', '2026-12-11', 'kg')).toHaveLength(1);
    expect(bodyWeightSeries(rows, 'all', '2026-12-11', 'kg')).toHaveLength(3);
    expect(bodyWeightSeries(rows, 'year', '2026-12-11', 'lb')[0]!.value).toBeCloseTo(160.937, 2);
  });

  it('finds the body weight for a date', () => {
    expect(bodyweightOn(rows, '2026-12-10')).toBe(71.5);
    expect(bodyweightOn(rows, '2026-12-05')).toBe(73);
    expect(bodyweightOn(rows, '2020-01-01')).toBeNull();
  });

  it('reports the change across the range', () => {
    expect(
      seriesChange([
        { date: 'a', value: 73 },
        { date: 'b', value: 71.5 },
      ]),
    ).toBe(-1.5);
    expect(seriesChange([{ date: 'a', value: 73 }])).toBeNull();
  });
});

describe('plan schedule and reminders', () => {
  const plan = {
    scheduleDays: [4, 1, 1, 9],
    reminderEnabled: true,
    reminderTime: '07:30:00',
    archived: false,
  };

  it('schedules one weekly reminder per day', () => {
    expect(planReminders(plan)).toEqual([
      { weekday: 2, hour: 7, minute: 30 },
      { weekday: 5, hour: 7, minute: 30 },
    ]);
  });

  it('schedules nothing when off, archived or without a valid time', () => {
    expect(planReminders({ ...plan, reminderEnabled: false })).toEqual([]);
    expect(planReminders({ ...plan, archived: true })).toEqual([]);
    expect(planReminders({ ...plan, reminderTime: null })).toEqual([]);
    expect(planReminders({ ...plan, reminderTime: '7am' })).toEqual([]);
  });

  it('finds plans scheduled today, never archived ones', () => {
    const plans = [
      { name: 'Push', scheduleDays: [1, 4], archived: false },
      { name: 'Old', scheduleDays: [1], archived: true },
      { name: 'Legs', scheduleDays: [], archived: false },
    ];
    expect(plansScheduledOn(plans, 1).map((p) => p.name)).toEqual(['Push']);
  });

  it('formats the schedule in week order', () => {
    expect(formatSchedule([0, 4, 1], 1)).toBe('Mon, Thu, Sun');
    expect(formatSchedule([0, 4, 1], 0)).toBe('Sun, Mon, Thu');
    expect(formatSchedule([], 1)).toBe('Unscheduled');
    expect(formatSchedule([9], 1)).toBe('?');
    expect(dayLetter(1)).toBe('M');
    expect(dayLetter(7)).toBe('');
  });
});
