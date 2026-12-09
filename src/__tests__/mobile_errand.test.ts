// Errands on the phone (ADR-0011): their own Today section, no play button, never focused, created
// from New Task with no Quest and (if chosen) no date, and given a day or none from Edit Errand.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { click, loadMobile, pageErrors, readState, type MobileWindow } from "./helpers/loadMobile";

const NOW = new Date("2026-12-09T10:00:00").getTime();
const TODAY = "2026-12-09";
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

type Row = { id: string; errand?: boolean; questId?: string | null; scheduledDate?: string; reminderTime?: string; status?: string };
function task(id: string, title: string, extra: Record<string, unknown> = {}) {
  return { id, title, notes: "", status: "queued", rank: 0, questId: null, accumulatedSeconds: 0, updatedAt: 1, ...extra };
}
function load(tasks: unknown[]): MobileWindow {
  w = loadMobile({
    seedState: {
      quests: [{ id: "quest-1", slotIndex: 0, title: "Launch", description: "", accentColor: "cyan", targetWeeklyHours: 5, updatedAt: 1 }],
      tasks,
      timeLogs: [],
      deletedQuestIds: [],
      deletedTaskIds: [],
      deletedLogIds: [],
      activeFocus: { activeTaskId: null, isRunning: false, sessionStartedAt: null, updatedAt: 0 },
      lastSyncedAt: 0,
    },
  });
  return w;
}
const main = (p: MobileWindow) => p.document.getElementById("mainContainer")!;
const sheet = (p: MobileWindow) => p.document.getElementById("sheetContainer")!;
const byLabel = (root: ParentNode, label: string) => root.querySelector(`[aria-label="${label}"]`);
const pill = (p: MobileWindow, group: string, text: string): HTMLElement | null =>
  (Array.from(sheet(p).querySelectorAll(`[aria-label="${group}"] .sheet-pill`)).find(
    (b) => b.textContent?.trim() === text
  ) as HTMLElement | undefined) ?? null;
const row = (p: MobileWindow, id: string) => (readState(p).tasks as Row[]).find((t) => t.id === id);

describe("phone Errands", () => {
  it("lists open Errands, rolled over and undated, in their own Today section with no play button", () => {
    const p = load([
      task("tsk-quest", "Write the brief", { questId: "quest-1", rank: 300 }),
      task("tsk-call", "Call the bank", { errand: true, rank: 1, scheduledDate: "2026-12-07" }),
      task("tsk-buy", "Buy batteries", { errand: true, rank: 2 }),
    ]);
    const text = main(p).textContent ?? "";
    expect(text).toContain("Errands (2)");
    expect(text).toContain("Call the bank");
    expect(text).toContain("Buy batteries");
    expect(byLabel(main(p), "Start focus on Call the bank")).toBeNull();
    expect(byLabel(main(p), "Start focus on Buy batteries")).toBeNull();
    // Ranked first, an Errand never takes Next up.
    expect(p.document.querySelector("#todayOpenFlow")?.textContent?.indexOf("Write the brief")).toBeLessThan(
      text.indexOf("Errands (2)")
    );
    expect(pageErrors(p)).toEqual([]);
  });

  it("creates an Errand from New Task with no Quest and no date", () => {
    const p = load([]);
    p.openNewTaskSheet();
    click(p, pill(p, "Quest", "Errand"));
    expect(pill(p, "Day", "No date")?.getAttribute("aria-pressed")).toBe("true");
    (p.document.getElementById("sheetTaskTitle") as HTMLInputElement).value = "Check the internet connection";
    p.eval("submitNewTaskFromSheet(true)");

    const created = (readState(p).tasks as (Row & { title: string })[]).find((t) => t.title === "Check the internet connection");
    expect(created).toMatchObject({ errand: true, questId: null });
    expect(created?.scheduledDate).toBeUndefined();
    expect(main(p).textContent).toContain("Errands (1)");
    expect(pageErrors(p)).toEqual([]);
  });

  it("hides No date again when the sheet leaves Errand, and a plain Task still gets today", () => {
    const p = load([]);
    p.openNewTaskSheet();
    click(p, pill(p, "Quest", "Errand"));
    click(p, pill(p, "Quest", "Other work"));
    expect(pill(p, "Day", "No date")?.hidden).toBe(true);
    expect(pill(p, "Day", "Today")?.getAttribute("aria-pressed")).toBe("true");
    (p.document.getElementById("sheetTaskTitle") as HTMLInputElement).value = "Tidy the inbox";
    p.eval("submitNewTaskFromSheet(true)");
    const created = (readState(p).tasks as (Row & { title: string })[]).find((t) => t.title === "Tidy the inbox");
    expect(created?.errand).toBeUndefined();
    expect(created?.scheduledDate).toBe(TODAY);
  });

  it("edits an Errand with a Day, no Quest and no Start focus; No date drops its reminder", () => {
    const p = load([task("tsk-call", "Call the bank", { errand: true, scheduledDate: TODAY, reminderTime: "17:30" })]);
    p.openTaskInspectorSheet("tsk-call");
    expect(sheet(p).textContent).toContain("Edit Errand");
    expect(byLabel(sheet(p), "Quest")).toBeNull();
    expect(sheet(p).textContent).not.toContain("Start focus");
    expect(byLabel(sheet(p), "Reminder time")).not.toBeNull();

    click(p, pill(p, "Day", "No date"));
    expect(row(p, "tsk-call")?.scheduledDate).toBeUndefined();
    expect(row(p, "tsk-call")?.reminderTime).toBeUndefined();
    // No date, no reminder field (a reminder needs a date).
    expect(byLabel(sheet(p), "Reminder time")).toBeNull();

    click(p, pill(p, "Day", "Tomorrow"));
    expect(row(p, "tsk-call")?.scheduledDate).toBe("2026-12-10");
    expect(pageErrors(p)).toEqual([]);
  });

  it("never starts Focus on an Errand, by id or as the next pick", () => {
    const p = load([task("tsk-call", "Call the bank", { errand: true })]);
    p.initializeFocus("tsk-call");
    expect(row(p, "tsk-call")?.status).toBe("queued");
    p.initializeFocus();
    expect(row(p, "tsk-call")?.status).toBe("queued");
    expect(pageErrors(p)).toEqual([]);
  });
});
