import { dateFromKey, dateKeyFromOffset, toLocalDateKey } from "./dateKeys";
import type { Task, TimeLog } from "./domainTypes";
import type { SyncPayload } from "./syncPayload";

/**
 * Sealed History (ADR-0012): closed rows whose last change is older than
 * SEAL_AFTER_DAYS stop travelling in sync. Every sync sends the whole state, and
 * history is never deleted, so without this the payload grows ~2-3 MB a year
 * until it passes the hub's 16 MB cap and sync stops for good.
 *
 * - Each device keeps its sealed rows (a merge is a union: a row missing from
 *   the other side is never deleted; only tombstones delete).
 * - Editing a sealed row stamps it now, which unseals it, so the edit syncs.
 * - The hub moves the sealed rows it held into yearly archive files.
 *
 * Shared by the desktop, the hub and the phone (via HuntCore), so all three
 * seal exactly the same rows.
 */
export const SEAL_AFTER_DAYS = 400;

/** The first local day that is still live: rows last changed before its start are sealable. */
export function sealCutoffKey(now: number): string {
  return dateKeyFromOffset(toLocalDateKey(now), -SEAL_AFTER_DAYS);
}

function startOfDayMs(dateKey: string): number {
  const d = dateFromKey(dateKey);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function stamp(...values: (number | undefined)[]): number {
  let max = 0;
  for (const v of values) if (typeof v === "number" && Number.isFinite(v) && v > max) max = v;
  return max;
}

/**
 * A Task is sealed when it is closed (completed, or a Habit day before the
 * cutoff, whose Outcome can no longer change on its own) and nothing touched it
 * since before the cutoff. Open Tasks and Errands always stay live.
 */
export function isSealedTask(task: Task, cutoffKey: string, cutoffMs = startOfDayMs(cutoffKey)): boolean {
  const closed =
    task.status === "completed" ||
    (typeof task.habitId === "string" && typeof task.scheduledDate === "string" && task.scheduledDate < cutoffKey);
  return closed && stamp(task.updatedAt, task.completedAt, task.createdAt) < cutoffMs;
}

/** A Time Log is sealed once it ended before the cutoff (logs carry no edit stamp). */
export function isSealedLog(log: TimeLog, cutoffMs: number): boolean {
  return stamp(log.endTime, log.startTime) < cutoffMs;
}

/**
 * The payload without its sealed Tasks and Time Logs (the same object when none
 * are sealed). `sealed` receives the rows taken out, for the hub's archive.
 */
export function withoutSealedHistory(
  payload: SyncPayload,
  now: number,
  sealed?: { tasks: Task[]; timeLogs: TimeLog[] }
): SyncPayload {
  const cutoffKey = sealCutoffKey(now);
  const cutoffMs = startOfDayMs(cutoffKey);
  const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
  const logs = Array.isArray(payload.timeLogs) ? payload.timeLogs : [];
  const liveTasks = tasks.filter((t) => {
    const out = isSealedTask(t, cutoffKey, cutoffMs);
    if (out) sealed?.tasks.push(t);
    return !out;
  });
  const liveLogs = logs.filter((l) => {
    const out = isSealedLog(l, cutoffMs);
    if (out) sealed?.timeLogs.push(l);
    return !out;
  });
  if (liveTasks.length === tasks.length && liveLogs.length === logs.length) return payload;
  return { ...payload, tasks: liveTasks, timeLogs: liveLogs };
}
