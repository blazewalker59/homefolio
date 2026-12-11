/**
 * Maintenance schedule logic (pure — no DB, no clock reads).
 *
 * Tasks are interval-based: next due = last done + interval. A task that has
 * never been done is due on whatever date the user picked when creating it
 * (default: today, so new tasks show up immediately).
 *
 * All "day" maths is done on UTC calendar days so a task due "today" stays
 * due today regardless of the time of day it was marked done.
 */

export const DAY_MS = 86_400_000;
/** "Due soon" window shown on the home screen. */
export const SOON_DAYS = 14;

export type DueStatus = "overdue" | "due-today" | "soon" | "later";

export function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function validateIntervalDays(days: number): number {
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw new Error(
      "Interval must be a whole number of days between 1 and 3650",
    );
  }
  return days;
}

/** Next due date after completing a task at `doneAt`. */
export function nextDueAfter(doneAt: Date, intervalDays: number): Date {
  return addDays(startOfUtcDay(doneAt), validateIntervalDays(intervalDays));
}

/** Initial due date for a new task. */
export function initialDueAt(params: {
  now: Date;
  intervalDays: number;
  lastDoneAt?: Date | null;
  firstDueAt?: Date | null;
}): Date {
  validateIntervalDays(params.intervalDays);
  if (params.firstDueAt) return startOfUtcDay(params.firstDueAt);
  if (params.lastDoneAt)
    return nextDueAfter(params.lastDoneAt, params.intervalDays);
  return startOfUtcDay(params.now);
}

/** Whole days from today until the due date (negative = overdue). */
export function daysUntil(nextDueAt: Date, now: Date): number {
  return Math.round(
    (startOfUtcDay(nextDueAt).getTime() - startOfUtcDay(now).getTime()) /
      DAY_MS,
  );
}

export function dueStatus(nextDueAt: Date, now: Date): DueStatus {
  const d = daysUntil(nextDueAt, now);
  if (d < 0) return "overdue";
  if (d === 0) return "due-today";
  if (d <= SOON_DAYS) return "soon";
  return "later";
}

/** Tasks that should surface as "needs attention". */
export function needsAttention(nextDueAt: Date, now: Date): boolean {
  return dueStatus(nextDueAt, now) !== "later";
}

/** Human phrase: "6 days late", "due today", "in 4 days", "Jan 9". */
export function describeDue(nextDueAt: Date, now: Date): string {
  const d = daysUntil(nextDueAt, now);
  if (d < -1) return `${-d} days late`;
  if (d === -1) return "1 day late";
  if (d === 0) return "due today";
  if (d === 1) return "tomorrow";
  if (d <= SOON_DAYS) return `in ${d} days`;
  return nextDueAt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(nextDueAt.getUTCFullYear() !== now.getUTCFullYear()
      ? { year: "numeric" }
      : {}),
  });
}

/** "Every 90 days", "Every month", "Every year"… */
export function describeInterval(days: number): string {
  if (days === 1) return "Every day";
  if (days === 7) return "Every week";
  if (days % 365 === 0)
    return days === 365 ? "Every year" : `Every ${days / 365} years`;
  if (days % 30 === 0 && days < 365)
    return days === 30 ? "Every month" : `Every ${days / 30} months`;
  if (days % 7 === 0) return `Every ${days / 7} weeks`;
  return `Every ${days} days`;
}

/** Sort: most overdue first, then soonest. */
export function compareDue(
  a: { nextDueAt: Date },
  b: { nextDueAt: Date },
): number {
  return a.nextDueAt.getTime() - b.nextDueAt.getTime();
}

export interface TaskPreset {
  title: string;
  intervalDays: number;
  /** Which kind of thing it usually attaches to (for suggestions). */
  match?: RegExp;
}

/** Common chores, offered as one-tap suggestions. */
export const TASK_PRESETS: Array<TaskPreset> = [
  {
    title: "Replace furnace filter",
    intervalDays: 90,
    match: /hvac|furnace|filter|heat/i,
  },
  {
    title: "Test smoke & CO alarms",
    intervalDays: 180,
    match: /hall|bedroom|electrical|alarm|smoke/i,
  },
  { title: "Clean the gutters", intervalDays: 180, match: /roof|gutter/i },
  {
    title: "Flush the water heater",
    intervalDays: 365,
    match: /plumb|water heater|tank/i,
  },
  {
    title: "Clean dishwasher filter",
    intervalDays: 30,
    match: /dishwasher|kitchen/i,
  },
  { title: "Clean dryer vent", intervalDays: 365, match: /dryer|laundry/i },
  {
    title: "Service the HVAC",
    intervalDays: 365,
    match: /hvac|heat pump|air/i,
  },
  {
    title: "Clean fridge coils",
    intervalDays: 180,
    match: /fridge|refrigerator/i,
  },
];
