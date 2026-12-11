import { describe, expect, it } from "vitest";
import { createEmptySyncPayload } from "@/lib/syncTypes";
import type { Task, TimeLog } from "@/lib/domainTypes";
import { dateKeyFromOffset, toLocalDateKey } from "@/lib/dateUtils";
import { SEAL_AFTER_DAYS, sealCutoffKey, withoutSealedHistory } from "@/lib/sealedHistory";

const DAY = 86_400_000;
const NOW = new Date(2027, 5, 15, 12).getTime();
const old = NOW - (SEAL_AFTER_DAYS + 30) * DAY;
const recent = NOW - 10 * DAY;

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    notes: "",
    questId: null,
    status: "queued",
    rank: 1000,
    accumulatedSeconds: 0,
    createdAt: old,
    updatedAt: old,
    ...overrides,
  };
}

function log(id: string, endTime: number): TimeLog {
  return {
    id,
    taskId: "t",
    taskTitleSnapshot: "t",
    questId: null,
    questCodeSnapshot: "Other",
    accentColorSnapshot: "slate",
    startTime: endTime - 1_500_000,
    endTime,
    durationSeconds: 1500,
    dateKey: toLocalDateKey(endTime),
  };
}

describe("Sealed History (ADR-0012)", () => {
  it("seals closed rows untouched since before the cutoff, and only those", () => {
    const oldDay = dateKeyFromOffset(toLocalDateKey(NOW), -(SEAL_AFTER_DAYS + 30));
    const payload = {
      ...createEmptySyncPayload(),
      tasks: [
        task("done-old", { status: "completed", completedAt: old }),
        task("done-recent", { status: "completed", completedAt: recent, updatedAt: recent }),
        task("done-old-edited", { status: "completed", completedAt: old, updatedAt: recent }),
        task("open-old"), // an untouched open Task or Errand stays live
        task("errand-old", { errand: true }),
        task("habit-missed-old", { habitId: "h1", scheduledDate: oldDay }),
        task("habit-today", { habitId: "h1", scheduledDate: toLocalDateKey(NOW), createdAt: recent, updatedAt: recent }),
      ],
      timeLogs: [log("log-old", old), log("log-recent", recent)],
    };

    const sealed = { tasks: [] as Task[], timeLogs: [] as TimeLog[] };
    const live = withoutSealedHistory(payload, NOW, sealed);

    expect(live.tasks.map((t) => t.id)).toEqual(["done-recent", "done-old-edited", "open-old", "errand-old", "habit-today"]);
    expect(live.timeLogs.map((l) => l.id)).toEqual(["log-recent"]);
    expect(sealed.tasks.map((t) => t.id)).toEqual(["done-old", "habit-missed-old"]);
    expect(sealed.timeLogs.map((l) => l.id)).toEqual(["log-old"]);
    expect(payload.tasks).toHaveLength(7); // the input is never modified
  });

  it("returns the same payload object when nothing is sealed", () => {
    const payload = { ...createEmptySyncPayload(), tasks: [task("open")], timeLogs: [log("l", recent)] };
    expect(withoutSealedHistory(payload, NOW)).toBe(payload);
  });

  it("puts the cutoff SEAL_AFTER_DAYS local days back", () => {
    expect(sealCutoffKey(NOW)).toBe(dateKeyFromOffset(toLocalDateKey(NOW), -SEAL_AFTER_DAYS));
  });
});
