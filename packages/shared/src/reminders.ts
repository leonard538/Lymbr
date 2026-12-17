// Plan reminders (FR-026): local weekly notifications on scheduled days.
// api.md section 6.2: scheduled on the phone so they work offline.

export interface WeeklyReminder {
  /** 1 = Sunday … 7 = Saturday (expo-notifications weekly trigger). */
  weekday: number;
  hour: number;
  minute: number;
}

export interface ReminderPlan {
  scheduleDays: number[];
  reminderEnabled: boolean;
  /** `HH:MM` or `HH:MM:SS` as stored in Postgres `time`. */
  reminderTime: string | null;
  archived: boolean;
}

export function planReminders(plan: ReminderPlan): WeeklyReminder[] {
  if (!plan.reminderEnabled || plan.archived || plan.reminderTime === null) return [];
  const match = /^(\d{2}):(\d{2})/.exec(plan.reminderTime);
  if (!match) return [];
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return [...new Set(plan.scheduleDays)]
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b)
    .map((d) => ({ weekday: d + 1, hour, minute }));
}

/** Plans scheduled on `day` (0 = Sunday), for the home screen (FR-024). */
export function plansScheduledOn<T extends { scheduleDays: number[]; archived: boolean }>(
  plans: T[],
  day: number,
): T[] {
  return plans.filter((p) => !p.archived && p.scheduleDays.includes(day));
}

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dayLetter(day: number): string {
  return LETTERS[day] ?? '';
}

/** `Mon, Thu` or `Unscheduled`, in week order. */
export function formatSchedule(days: number[], weekStart: number): string {
  if (days.length === 0) return 'Unscheduled';
  const order = (d: number) => (d - weekStart + 7) % 7;
  return [...new Set(days)]
    .sort((a, b) => order(a) - order(b))
    .map((d) => SHORT[d] ?? '?')
    .join(', ');
}
