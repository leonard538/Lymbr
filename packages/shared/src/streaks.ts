// Weekly goal and week-based streaks (US10, FR-090–094, flows.md 11). The
// server function public.recompute_streak() follows the same rules; the
// phone computes it too so Home works offline.
import { addDays, dayOfWeek } from './dates.js';
import { uuidV5 } from './uuid.js';

export interface GoalRow {
  /** First day of the week the goal starts. */
  effectiveFrom: string;
  /** Sessions per week, or null for "no goal". */
  goal: number | null;
}

/** Start of the week containing `date` (week_start: 0 = Sunday … 6 = Saturday). */
export function weekStartOf(date: string, weekStart: number): string {
  return addDays(date, -((dayOfWeek(date) - weekStart + 7) % 7));
}

/** The goal in effect for the week starting `weekStartDate`. */
export function goalForWeek(goals: GoalRow[], weekStartDate: string): number | null {
  const weekEnd = addDays(weekStartDate, 6);
  let best: GoalRow | null = null;
  for (const g of goals) {
    if (g.effectiveFrom > weekEnd) continue;
    if (!best || g.effectiveFrom > best.effectiveFrom) best = g;
  }
  return best ? best.goal : null;
}

export interface WeekProgress {
  weekStart: string;
  done: number;
  goal: number | null;
  met: boolean;
}

/** "2 / 4 sessions this week". `sessionDates` are finished sessions' local dates. */
export function weeklyProgress(
  sessionDates: string[],
  goals: GoalRow[],
  today: string,
  weekStart: number,
): WeekProgress {
  const start = weekStartOf(today, weekStart);
  const end = addDays(start, 6);
  const done = sessionDates.filter((d) => d >= start && d <= end).length;
  const goal = goalForWeek(goals, start);
  return { weekStart: start, done, goal, met: goal !== null && done >= goal };
}

export interface Streak {
  current: number;
  best: number;
}

/**
 * Consecutive weeks meeting the goal in effect that week. Weeks without a goal
 * neither count nor break the streak. The current week counts once its goal is
 * met and never breaks the streak before it ends, so rest days are safe.
 */
export function computeStreak(
  sessionDates: string[],
  goals: GoalRow[],
  today: string,
  weekStart: number,
): Streak {
  const thisWeek = weekStartOf(today, weekStart);
  const perWeek = new Map<string, number>();
  let first: string | null = null;
  for (const date of sessionDates) {
    if (date > addDays(thisWeek, 6)) continue;
    const w = weekStartOf(date, weekStart);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
    if (first === null || w < first) first = w;
  }
  if (first === null) return { current: 0, best: 0 };

  let run = 0;
  let best = 0;
  for (let w = first; w <= thisWeek; w = addDays(w, 7)) {
    const goal = goalForWeek(goals, w);
    if (goal === null) continue;
    const met = (perWeek.get(w) ?? 0) >= goal;
    if (met) run += 1;
    else if (w < thisWeek) run = 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}

/** Milestones shown to friends: 4, 12, 26, 52, then every 52 weeks. */
export function isMilestone(weeks: number): boolean {
  return weeks === 4 || weeks === 12 || weeks === 26 || (weeks >= 52 && weeks % 52 === 0);
}

/** Same id on every device for one user's goal for one week. */
export function weeklyGoalId(ownerId: string, effectiveFrom: string): string {
  return uuidV5(`weekly_goal|${ownerId}|${effectiveFrom}`);
}

/** `12 weeks in a row`, or null when there is no streak to show. */
export function formatStreak(weeks: number): string | null {
  if (weeks <= 0) return null;
  return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} in a row`;
}
