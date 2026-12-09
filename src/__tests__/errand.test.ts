// Errands (GLOSSARY, ADR-0011): Task rows with `errand: true`, outside Quests, never focused, and
// rolled over while undone. These are the shared rules both apps run (HuntCore on the phone).
import { describe, expect, it } from "vitest";
import { canHoldChecklist } from "@/lib/checklist";
import { isErrand, isTaskVisibleToday } from "@/lib/dateUtils";
import type { Task } from "@/lib/domainTypes";
import { dueReminders } from "@/lib/reminders";
import { sanitizeTask } from "@/lib/syncValidate";
import { pickNextFocusTask } from "@/lib/taskQueue";

const TODAY = "2026-12-09";

function task(id: string, extra: Partial<Task> = {}): Task {
  return { id, title: id, notes: "", questId: null, status: "queued", rank: 1000, accumulatedSeconds: 0, createdAt: 1, ...extra };
}

describe("Errand", () => {
  it("is a Task row flagged errand: true", () => {
    expect(isErrand(task("e", { errand: true }))).toBe(true);
    expect(isErrand(task("t"))).toBe(false);
  });

  it("is never picked for Focus, even ranked first", () => {
    const errand = task("call-mom", { errand: true, rank: 1 });
    const other = task("tidy-inbox", { rank: 2 });
    expect(pickNextFocusTask([errand, other], TODAY)?.id).toBe("tidy-inbox");
    expect(pickNextFocusTask([errand], TODAY)).toBeNull();
  });

  it("rolls over: undone and overdue or undated, it shows today; a later date waits", () => {
    expect(isTaskVisibleToday(task("e", { errand: true, scheduledDate: "2026-12-07" }), TODAY)).toBe(true);
    expect(isTaskVisibleToday(task("e", { errand: true }), TODAY)).toBe(true);
    expect(isTaskVisibleToday(task("e", { errand: true, scheduledDate: "2026-12-10" }), TODAY)).toBe(false);
  });

  it("holds no Checklist", () => {
    expect(canHoldChecklist(task("e", { errand: true }))).toBe(false);
    expect(canHoldChecklist(task("t"))).toBe(true);
  });

  it("reminds only when it has a date", () => {
    const at = new Date(2026, 11, 9, 0).getTime();
    const window = { from: at, to: at + 86_400_000 };
    const dated = task("buy-batteries", { errand: true, scheduledDate: TODAY, reminderTime: "17:30" });
    const undated = task("check-wifi", { errand: true, reminderTime: "17:30" });
    expect(dueReminders({ tasks: [dated, undated], habits: [] } as never, window).map((r) => r.key)).toHaveLength(1);
  });
});

describe("Errand over sync", () => {
  it("keeps the flag and forces no Quest and no Checklist", () => {
    const row = sanitizeTask({
      id: "tsk-1", title: "Call the bank", status: "queued", questId: "qst-1", errand: true,
      checklist: [{ id: "chk-1", text: "x", done: false }],
    });
    expect(row?.errand).toBe(true);
    expect(row?.questId).toBeNull();
    expect(row?.checklist).toBeUndefined();
  });

  it("never makes a Habit day an Errand", () => {
    const row = sanitizeTask({ id: "habtsk-2026-12-09-h", title: "Gym", status: "queued", habitId: "h", errand: true });
    expect(row?.errand).toBeUndefined();
  });

  it("leaves an ordinary Task unflagged", () => {
    expect(sanitizeTask({ id: "tsk-2", title: "Write", status: "queued" })?.errand).toBeUndefined();
  });
});
