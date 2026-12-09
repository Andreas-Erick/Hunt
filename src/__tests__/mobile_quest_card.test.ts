// Phone Quest card: a quiet menu button (the name keeps the width), the week's hours once (the bar
// carries the percent for screen readers), one dashed "Add the next Task" row for an empty Quest
// instead of a header, a link and a sentence saying the same thing, and the header and link when it
// has open Tasks.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { click, loadMobile, pageErrors, type MobileWindow } from "./helpers/loadMobile";

const NOW = new Date("2026-12-09T10:00:00").getTime();
let w: MobileWindow | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  w?.close();
  w = null;
  vi.useRealTimers();
});

const quest = (id: string, title: string) => ({ id, slotIndex: 0, title, description: "", accentColor: "cyan", targetWeeklyHours: 4, updatedAt: 1 });
const task = (id: string, title: string, questId: string) => ({ id, title, notes: "", status: "queued", rank: 0, questId, accumulatedSeconds: 0, scheduledDate: "2026-12-09", updatedAt: 1 });

function questsScreen(tasks: unknown[]): MobileWindow {
  w = loadMobile({
    seedState: {
      quests: [quest("q-empty", "Learn Icelandic"), quest("q-busy", "Ship the app")],
      tasks, timeLogs: [], deletedQuestIds: [], deletedTaskIds: [], deletedLogIds: [],
      activeFocus: { activeTaskId: null, isRunning: false, sessionStartedAt: null, updatedAt: 0 }, lastSyncedAt: 0,
    },
  });
  w.switchView("quests");
  return w;
}
const card = (p: MobileWindow, title: string) =>
  Array.from(p.document.querySelectorAll(".quest-card")).find((c) => c.querySelector("h2")?.textContent === title)!;

describe("phone Quest card", () => {
  it("offers an empty Quest one dashed row to add its next Task, and nothing that repeats it", () => {
    const p = questsScreen([task("t1", "Write release notes", "q-busy")]);
    const empty = card(p, "Learn Icelandic");
    const add = empty.querySelector('button.quest-add-row[aria-label="Add a Task to Learn Icelandic"]') as HTMLElement;
    expect(add?.textContent).toContain("Add the next Task");
    expect(empty.textContent).not.toContain("Open Tasks (0)");
    expect(empty.textContent).not.toContain("No open Tasks");
    click(p, add);
    expect(p.document.getElementById("sheetContainer")?.dataset.sheet).toBe("newTask");
    expect(pageErrors(p)).toEqual([]);
  });

  it("keeps the header and Add Task link once a Quest has open Tasks", () => {
    const busy = card(questsScreen([task("t1", "Write release notes", "q-busy")]), "Ship the app");
    expect(busy.textContent).toContain("Open Tasks (1)");
    expect(busy.querySelector('[aria-label="Add a Task to Ship the app"]')?.classList.contains("quest-add-row")).toBe(false);
  });

  it("states the week's hours once; the bar carries the percent for screen readers", () => {
    const c = card(questsScreen([]), "Learn Icelandic");
    expect(c.textContent).toContain("0.0h / 4h");
    expect(c.textContent).not.toMatch(/\(\d+%\)/);
    expect(c.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("0");
  });

  it("opens the Quest's editor from a quiet menu button", () => {
    const p = questsScreen([]);
    const edit = card(p, "Learn Icelandic").querySelector('button.quest-edit-btn[aria-label="Edit quest Learn Icelandic"]') as HTMLElement;
    click(p, edit);
    expect(p.document.getElementById("sheetContainer")?.dataset.sheet).toBe("quest:q-empty");
  });
});
