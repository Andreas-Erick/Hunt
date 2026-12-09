// Phone page: what a tap on a Task does (edit, never start a timer), how logged time reads, where the
// Plan strip starts, what an empty Review says, the sync sheet's Connection details, and the bottom
// sheet's keyboard lift.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { click, loadMobile, pageErrors, readState, type MobileWindow } from "./helpers/loadMobile";

const NOW = new Date("2026-11-18T10:00:00").getTime();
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

function localKey(ts: number): string {
  const d = new Date(ts);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const DAY = 86_400_000;

function quest(id: string, title: string) {
  return { id, slotIndex: 0, title, description: "", accentColor: "cyan", targetWeeklyHours: 5, updatedAt: 1 };
}
function task(id: string, title: string, extra: Record<string, unknown> = {}) {
  return { id, title, status: "queued", rank: 0, questId: "quest-1", accumulatedSeconds: 0, updatedAt: 1, ...extra };
}
function state(extra: Record<string, unknown> = {}) {
  return {
    quests: [quest("quest-1", "Launch")],
    tasks: [
      task("tsk-hero", "Write the brief", { rank: 100, accumulatedSeconds: 50 * 60 }),
      task("tsk-next", "Send the invoice", { rank: 200, accumulatedSeconds: 75 * 60 }),
      task("tsk-fresh", "Book the venue", { rank: 300 }),
    ],
    timeLogs: [],
    deletedQuestIds: [],
    deletedTaskIds: [],
    deletedLogIds: [],
    activeFocus: { activeTaskId: null, isRunning: false, sessionStartedAt: null, updatedAt: 0 },
    lastSyncedAt: 0,
    ...extra,
  };
}
function load(seedState: unknown = state()): MobileWindow {
  w = loadMobile({ seedState });
  return w;
}
function sheetKind(p: MobileWindow): string | null {
  const sc = p.document.getElementById("sheetContainer");
  return sc && sc.style.display !== "none" ? sc.dataset.sheet ?? null : null;
}
function card(p: MobileWindow, taskId: string): Element {
  const el = p.document.querySelector(`#mainContainer [data-flip-task-id="${taskId}"]`);
  if (!el) throw new Error("no card for " + taskId);
  return el;
}
const focusOf = (p: MobileWindow) => (readState(p) as unknown as { activeFocus: { activeTaskId: string | null } }).activeFocus;

describe("a tap on a Task", () => {
  it("on a queue row's title opens the Task for editing and starts no session; only play starts focus", () => {
    const p = load();
    click(p, card(p, "tsk-next").querySelector(".queue-item-body"));
    expect(sheetKind(p)).toBe("task:tsk-next");
    expect(p.document.getElementById("sheetTitle")?.textContent).toBe("Edit Task");
    expect(focusOf(p).activeTaskId).toBeNull();
    expect(p.document.body.getAttribute("data-view")).toBe("command");
    p.closeSheet();

    click(p, card(p, "tsk-next").querySelector(".mini-play-btn"));
    expect(focusOf(p).activeTaskId).toBe("tsk-next");
    expect(p.document.body.getAttribute("data-view")).toBe("focus");
    expect(pageErrors(p)).toEqual([]);
  });

  it("on the Next up title opens it for editing; Start focus is the button that starts", () => {
    const p = load();
    click(p, card(p, "tsk-hero").querySelector(".spotlight-title"));
    expect(sheetKind(p)).toBe("task:tsk-hero");
    expect(focusOf(p).activeTaskId).toBeNull();
    p.closeSheet();

    click(p, card(p, "tsk-hero").querySelector(".btn-primary-focus"));
    expect(focusOf(p).activeTaskId).toBe("tsk-hero");
  });

  it("renames the Task from the editor", () => {
    const p = load();
    p.openTaskInspectorSheet("tsk-next");
    const title = p.document.querySelector('#sheetContainer input[aria-label="Task name"]');
    if (!(title instanceof p.HTMLInputElement)) throw new Error("no title field");
    title.value = "Send the March invoice";
    title.dispatchEvent(new p.Event("change", { bubbles: true }));
    expect(readState(p).tasks.find((t) => t.id === "tsk-next")?.title).toBe("Send the March invoice");
  });
});

describe("time already logged on a Task", () => {
  it("reads as words beside the Task, never as a clock on a start button", () => {
    const p = load();
    const hero = card(p, "tsk-hero");
    expect(hero.querySelector(".spotlight-logged")?.textContent).toBe("50m logged");
    expect(hero.querySelector(".btn-primary-focus")?.textContent?.replace(/\s+/g, " ").trim()).toBe("Start focus");

    const row = card(p, "tsk-next");
    expect(row.querySelector(".logged-label")?.textContent).toBe("1h 15m logged");
    expect(row.querySelector(".mini-play-btn")?.textContent?.trim()).toBe("");
    expect(card(p, "tsk-fresh").querySelector(".logged-label")).toBeNull();
    expect(p.document.querySelector("#mainContainer .today-queue-pane")?.textContent).not.toMatch(/[0-9][0-9]:[0-9][0-9]/);
  });

  it("gives way to the live clock on the play button while a session runs on that Task", () => {
    const p = load();
    p.initializeFocus("tsk-next");
    p.switchView("command");
    const row = card(p, "tsk-next");
    expect(row.querySelector(".logged-label")).toBeNull();
    expect(row.querySelector(".mini-play-btn [data-task-timer]")?.textContent).toMatch(/^\d+:\d\d:\d\d$|^\d\d:\d\d$/);
  });
});

describe("Plan day strip", () => {
  const labels = (p: MobileWindow) =>
    Array.from(p.document.querySelectorAll(".plan-strip .plan-day-card")).map((c) => c.getAttribute("aria-label") ?? "");
  const longLabel = (ts: number) => new Date(ts).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

  it("starts at today and shows the next six days; the arrows page a week and Today returns", () => {
    const p = load();
    p.switchView("plan");
    expect(labels(p)).toHaveLength(7);
    expect(labels(p)[0]).toContain(longLabel(NOW) + ", today");
    expect(labels(p).map((l) => l.split(",").slice(0, 2).join(","))).toEqual([0, 1, 2, 3, 4, 5, 6].map((d) => longLabel(NOW + d * DAY)));
    expect(p.document.querySelector(".plan-day-card.active")?.getAttribute("aria-label")).toContain(", today");

    click(p, p.document.querySelector('[aria-label="Earlier days"]'));
    expect(labels(p).map((l) => l.split(",").slice(0, 2).join(","))).toEqual([-7, -6, -5, -4, -3, -2, -1].map((d) => longLabel(NOW + d * DAY)));

    click(p, Array.from(p.document.querySelectorAll(".step-chip")).find((b) => b.textContent === "Today") ?? null);
    expect(labels(p)[0]).toContain(", today");
    expect(pageErrors(p)).toEqual([]);
  });

  it("a Task added from a later day lands on that day", () => {
    const p = load();
    p.switchView("plan");
    click(p, p.document.querySelectorAll(".plan-strip .plan-day-card")[3]);
    click(p, p.document.getElementById("fabBtn"));
    const title = p.document.getElementById("sheetTaskTitle") as HTMLInputElement;
    title.value = "Rehearse the talk";
    click(p, Array.from(p.document.querySelectorAll("#sheetContainer button")).find((b) => b.textContent === "Add to top") ?? null);
    expect(readState(p).tasks.find((t) => t.title === "Rehearse the talk")?.scheduledDate).toBe(localKey(NOW + 3 * DAY));
  });
});

describe("a Quest's card", () => {
  it("lists its Tasks as rows that do not repeat the Quest's name", () => {
    const p = load();
    p.switchView("quests");
    const rows = Array.from(p.document.querySelectorAll(".quests-grid .quest-rows > .queue-item-card"));
    expect(rows.map((r) => r.querySelector(".queue-item-title")?.textContent)).toEqual(["Write the brief", "Send the invoice", "Book the venue"]);
    for (const row of rows) expect(row.querySelector(".quest-label-ellipsis")).toBeNull();
    // Today still names the quest on each row: there the rows sit outside any quest card.
    p.switchView("command");
    expect(card(p, "tsk-next").querySelector(".quest-label-ellipsis")?.textContent).toBe("Launch");
  });
});

describe("Review with nothing to show", () => {
  it("says so, with a way on, instead of cards and bars of zeros", () => {
    const p = load();
    p.switchView("telemetry");
    const main = p.document.getElementById("mainContainer");
    expect(main?.querySelector(".empty-card .empty-title")?.textContent).toBe("Nothing to review yet");
    expect(main?.querySelector(".review-kpi-grid")).toBeNull();
    expect(main?.querySelector("[data-review-heatmap]")).toBeNull();
    expect(main?.textContent).not.toContain("0.0h");
    click(p, main?.querySelector(".empty-card .empty-action.primary") ?? null);
    expect(p.document.body.getAttribute("data-view")).toBe("command");
  });

  it("keeps the heatmap when only this period is empty, and draws the figures once there is something", () => {
    const lastMonth = NOW - 20 * DAY;
    const log = {
      id: "log-1", taskId: "tsk-hero", taskTitleSnapshot: "Write the brief", questId: "quest-1", questCodeSnapshot: "Launch",
      accentColorSnapshot: "cyan", startTime: lastMonth, endTime: lastMonth + 3_600_000, durationSeconds: 3600, dateKey: localKey(lastMonth),
    };
    const p = load(state({ timeLogs: [log] }));
    p.switchView("telemetry");
    const main = p.document.getElementById("mainContainer");
    expect(main?.querySelector(".empty-card .empty-title")?.textContent).toBe("Nothing logged in this period");
    expect(main?.querySelector(".review-kpi-grid")).toBeNull();
    expect(main?.querySelector("[data-review-heatmap]")).not.toBeNull();

    click(p, Array.from(p.document.querySelectorAll(".review-horizon-btn")).find((b) => b.textContent === "Year") ?? null);
    expect(p.document.querySelector("#mainContainer .review-kpi-grid")?.textContent).toContain("1.0h");
    expect(p.document.querySelector("#mainContainer .empty-card")).toBeNull();
  });

  it("calls the rolling week what it is", () => {
    const p = load();
    expect(p.document.querySelector(".hero-stats-pill")?.textContent).toContain("last 7 days");
    p.switchView("telemetry");
    const steps = Array.from(p.document.querySelectorAll(".step-chip-row .step-chip")).map((b) => b.textContent);
    expect(steps).toContain("Last 7 days");
    expect(p.document.getElementById("mainContainer")?.textContent).not.toMatch(/This week|\bwk\b/);
  });
});

describe("sync sheet", () => {
  it("keeps the addresses behind Connection details, which the user opens and closes", () => {
    const p = load();
    p.openSyncSheet();
    const toggle = p.document.getElementById("syncDetailsToggle");
    const details = p.document.getElementById("syncDetails");
    if (!toggle || !details) throw new Error("no Connection details");
    expect(details.querySelector("#modalLaptopUrl")).not.toBeNull();
    expect(details.querySelector("#syncRoutePills")).not.toBeNull();
    // The status and the one primary sit above it.
    const order = Array.from(p.document.querySelectorAll("#syncStatusCard, #syncNowBtn, #syncDetailsToggle")).map((el) => el.id);
    expect(order).toEqual(["syncStatusCard", "syncNowBtn", "syncDetailsToggle"]);

    const wasOpen = !details.hasAttribute("hidden");
    click(p, toggle);
    expect(details.hasAttribute("hidden")).toBe(wasOpen);
    expect(toggle.getAttribute("aria-expanded")).toBe(String(!wasOpen));
    click(p, toggle);
    expect(details.hasAttribute("hidden")).toBe(!wasOpen);
    expect(pageErrors(p)).toEqual([]);
  });

  it("stays closed while sync is healthy and says so in one line", async () => {
    const answer = { payload: state(), lanUrls: [], peers: {} };
    w = loadMobile({
      seedState: state(),
      url: "http://localhost:3000/hunt-mobile.html",
      fetchImpl: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(answer), text: () => Promise.resolve(JSON.stringify(answer)) }),
    });
    const p = w;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(p.getSyncStatus().lastError).toBeFalsy();
    p.openSyncSheet();
    expect(p.document.getElementById("syncStatusCard")?.textContent).toMatch(/Synced with your laptop · /);
    expect(p.document.getElementById("syncDetails")?.hasAttribute("hidden")).toBe(true);
    expect(p.document.getElementById("syncDetailsToggle")?.getAttribute("aria-expanded")).toBe("false");
    expect(p.document.getElementById("sheetContainer")?.textContent).not.toMatch(/failover|Pairing key accepted|web companion/i);
  });
});

describe("bottom sheet and the keyboard", () => {
  it("rides the native keyboard: the lift follows each frame the shell reports, and drops to 0 when it closes", () => {
    const p = load();
    p.openNewTaskSheet();
    const setIme = (p as unknown as { __huntSetIme(dp: number): void }).__huntSetIme;
    const lift = () => p.document.getElementById("sheetContainer")!.style.getPropertyValue("--kb-lift");
    setIme(120);
    expect(lift()).toBe("120px");
    setIme(320);
    expect(lift()).toBe("320px");
    setIme(0);
    expect(lift()).toBe("0px");
  });

  // A custom property written on the page root restyles every element, each keyboard frame (measured
  // ~9 ms a frame on a mid-range phone, against ~2 ms on the sheet host). Frames write only the hosts.
  it("writes no keyboard value on the page root while the keyboard slides; the settled height lands once", () => {
    vi.useFakeTimers();
    const p = load();
    p.openNewTaskSheet();
    const setIme = (p as unknown as { __huntSetIme(dp: number): void }).__huntSetIme;
    const root = p.document.documentElement.style;
    const before = root.cssText;
    for (const dp of [40, 120, 220, 290, 300]) setIme(dp);
    expect(root.cssText).toBe(before);
    expect(p.document.getElementById("toastHost")!.style.getPropertyValue("--kb")).toBe("300px");
    vi.advanceTimersByTime(200);
    expect(root.getPropertyValue("--kb-settled")).toBe("300px");
    expect(root.getPropertyValue("--kb")).toBe("300px");
    vi.useRealTimers();
  });

  it("is anchored to the bottom edge on a phone", () => {
    const p = load();
    p.openNewTaskSheet();
    const backdrop = p.document.getElementById("sheetContainer");
    if (!backdrop) throw new Error("no sheet container");
    // jsdom lays the page out at tablet width, so read the rules: bottom below 768px, a dialog from there up.
    const css = p.document.querySelector("style")?.textContent ?? "";
    const [phoneCss, tabletCss] = css.split("@media (min-width: 768px)");
    const rule = (text: string) => text.slice(text.indexOf(".sheet-backdrop {")).split("}")[0];
    expect(rule(phoneCss)).toContain("align-items: flex-end");
    expect(rule(tabletCss)).toContain("align-items: flex-start");
    const sheet = backdrop.querySelector(".bottom-sheet");
    expect(sheet?.getAttribute("role")).toBe("dialog");
    // One filled primary; its companion is an outline button.
    expect(backdrop.querySelectorAll(".sheet-actions .sheet-primary-btn")).toHaveLength(1);
    expect(backdrop.querySelector(".sheet-actions .sheet-secondary-btn")?.textContent).toBe("Add to bottom");
  });
});

describe("first run", () => {
  it("offers New Task as the one primary on a clean slate, with New Quest beside it", () => {
    const p = load({ ...state(), quests: [], tasks: [] });
    const actions = Array.from(p.document.querySelectorAll("#mainContainer .empty-card .empty-action"));
    expect(p.document.querySelector("#mainContainer .empty-title")?.textContent).toBe("A clean slate");
    expect(actions.map((b) => [b.textContent, b.classList.contains("primary")])).toEqual([["New Task", true], ["New Quest", false]]);
    // The floating New Task button waits, so the view has one primary.
    expect(p.document.getElementById("fabBtn")?.style.display).toBe("none");
    click(p, actions[0]);
    expect(sheetKind(p)).toBe("newTask");
  });
});

describe("a new List", () => {
  it("puts the cursor in its own Add an item field, so the next lines typed become its items", () => {
    const p = load({ ...state(), lists: [] });
    p.switchView("lists");
    const name = p.document.getElementById("listCreateNew") as HTMLInputElement;
    name.value = "Packing";
    name.dispatchEvent(new p.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const list = (readState(p) as unknown as { lists: Array<{ id: string; title: string; items: unknown[] }> }).lists[0];
    expect(list.title).toBe("Packing");
    expect(p.document.activeElement?.id).toBe("listNew-" + list.id);

    const item = p.document.activeElement as HTMLInputElement;
    item.value = "Running shoes";
    item.dispatchEvent(new p.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const lists = (readState(p) as unknown as { lists: Array<{ items: Array<{ text: string }> }> }).lists;
    expect(lists).toHaveLength(1);
    expect(lists[0].items.map((i) => i.text)).toEqual(["Running shoes"]);
    expect(p.document.activeElement?.id).toBe("listNew-" + list.id);
  });
});
