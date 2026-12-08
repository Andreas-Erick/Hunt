import { isMissedHabitTask } from "./dateUtils";
import type { Task } from "./domainTypes";
import { compareRank } from "./syncTypes";

/** What one day column of the Plan board holds. */
export interface DayTasks {
  pending: Task[];
  completed: Task[];
}

/** Shared value for a day with no tasks. */
export const NO_DAY_TASKS: Readonly<DayTasks> = Object.freeze({
  pending: [],
  completed: [],
});

/**
 * Groups tasks by the day column they render in (`scheduledDate`, or today
 * when unscheduled), split into pending and completed, each in rank order.
 * One pass over the table instead of a scan per column.
 */
export function groupTasksByDay(
  tasks: readonly Task[],
  todayKey: string
): Map<string, DayTasks> {
  const byDay = new Map<string, DayTasks>();
  for (const t of tasks) {
    const pending = t.status === "queued" || t.status === "active";
    if (!pending && t.status !== "completed") continue;
    // A dateless daily habit row has no day of its own, so it would land in
    // today's column: as a missed day (isMissedHabitTask) it is not open work.
    // Dated missed days stay under their own (past) column as history.
    if (!t.scheduledDate && isMissedHabitTask(t, todayKey)) continue;
    const dateKey = t.scheduledDate ?? todayKey;
    let day = byDay.get(dateKey);
    if (!day) {
      day = { pending: [], completed: [] };
      byDay.set(dateKey, day);
    }
    (pending ? day.pending : day.completed).push(t);
  }
  byDay.forEach((day) => {
    day.pending.sort(compareRank);
    day.completed.sort(compareRank);
  });
  return byDay;
}
