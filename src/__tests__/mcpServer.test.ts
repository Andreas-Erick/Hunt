// @vitest-environment node
// The MCP server end to end: a real MCP client, the real tools, and the real sync route over a
// temporary data folder. Only the network hop is replaced by a direct call to the route.
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createHuntClient } from "@/mcp/huntClient";
import { createHuntMcpServer } from "@/mcp/server";
import { habitTaskId } from "@/lib/dateUtils";
import type { Habit, List, Quest, Task, TimeLog } from "@/lib/domainTypes";
import { createEmptySyncPayload, type SyncPayload } from "@/lib/syncTypes";

const KEY = "k".repeat(64);
// Wednesday 2027-03-10, 10:00 local.
const NOW = new Date(2027, 2, 10, 10).getTime();
const TODAY = "2027-03-10";
const MADE = new Date(2027, 2, 1, 9).getTime();

let dir = "";
let mcp: Client;
let fetchStub: typeof fetch;
let requests: SyncPayload[] = [];

const syncFile = () => path.join(dir, "hunt-sync.json");
const stored = () => JSON.parse(fs.readFileSync(syncFile(), "utf8")) as SyncPayload;
const storedTask = (id: string) => stored().tasks.find((t) => t.id === id);
function seed(state: Partial<SyncPayload>) {
  fs.writeFileSync(syncFile(), JSON.stringify({ ...createEmptySyncPayload(), ...state }));
}

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, title: `Task ${id}`, notes: "", questId: null, status: "queued", rank: 1000, accumulatedSeconds: 0,
  scheduledDate: TODAY, createdAt: MADE, updatedAt: MADE, ...over,
});
const habit = (id: string, over: Partial<Habit> = {}): Habit => ({
  id, title: `Habit ${id}`, notes: "", questId: null, rank: 1000, createdAt: MADE, updatedAt: MADE, ...over,
});
const quest = (id: string, over: Partial<Quest> = {}): Quest => ({
  id, slotIndex: 0, code: id, title: `Quest ${id}`, description: "", accentColor: "cyan", targetWeeklyHours: 10,
  archived: false, createdAt: MADE, updatedAt: MADE, ...over,
});
const list = (over: Partial<List> = {}): List => ({
  id: "l1", title: "Groceries", items: [{ id: "i1", text: "Milk", done: false }], rank: 1000, createdAt: MADE,
  updatedAt: MADE, ...over,
});
const log = (taskId: string, questId: string | null, hours: number, dateKey: string): TimeLog => {
  const startTime = new Date(`${dateKey}T08:00:00`).getTime();
  return {
    id: `log-${startTime}-${taskId}`, taskId, taskTitleSnapshot: taskId, questId, questCodeSnapshot: "Q",
    accentColorSnapshot: "cyan", startTime, endTime: startTime + hours * 3_600_000, durationSeconds: hours * 3600, dateKey,
  };
};

async function raw(name: string, args: Record<string, unknown> = {}) {
  const result = await mcp.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  return { isError: result.isError === true, text: first.text };
}
/** One item of an answer, with the fields these tests read. */
interface Item {
  id: string;
  title: string;
  text: string;
  state: string;
  outcome: string;
  quest: object;
  habit_week: { outcome: string };
  items: Item[];
}
/** A tool's JSON answer: each tool fills only its own fields. */
interface Answer {
  changed: boolean;
  item: Item;
  date: string;
  hours_logged: number;
  focus: object;
  open_tasks: Item[];
  open_errands: Item[];
  done: Item[];
  tasks: Item[];
  habits: Item[];
  quests: Item[];
  days: Answer[];
}
async function call(name: string, args?: Record<string, unknown>): Promise<Answer> {
  const { isError, text } = await raw(name, args);
  if (isError) throw new Error(`${name} failed: ${text}`);
  return JSON.parse(text) as Answer;
}
/** The message of a refused call; the stored file must be untouched by it. */
async function refusal(name: string, args: Record<string, unknown>): Promise<string> {
  const before = fs.existsSync(syncFile()) ? fs.readFileSync(syncFile(), "utf8") : null;
  const { isError, text } = await raw(name, args);
  expect(isError, `${name} was accepted: ${text}`).toBe(true);
  expect(fs.existsSync(syncFile()) ? fs.readFileSync(syncFile(), "utf8") : null).toBe(before);
  return text;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "hunt-mcp-test-"));
  fs.writeFileSync(path.join(dir, "hunt-sync.key"), KEY);
  vi.stubEnv("HUNT_DATA_DIR", dir);
  vi.resetModules();
  const route = await import("@/app/api/sync/route");
  requests = [];
  fetchStub = async (url, init) => {
    const request = new Request(url as string, init);
    if (request.method === "GET") return route.GET(request);
    requests.push(JSON.parse(init?.body as string) as SyncPayload);
    return route.POST(request);
  };
  const server = createHuntMcpServer(
    createHuntClient({ dataDir: dir, port: 3000, fetch: (url, init) => fetchStub(url, init) })
  );
  mcp = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), mcp.connect(b)]);
});

afterEach(async () => {
  await mcp.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("what the assistant may do", () => {
  it("offers no tool that deletes, runs the timer, or creates Quests, Habits or Lists", async () => {
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "add_list_items", "add_task", "find_tasks", "get_day", "get_lists", "get_review", "get_week",
      "list_habits", "list_quests", "log_habit", "set_list_item_ticked", "set_task_done", "update_task",
    ]);
    const writes = ["add_list_items", "add_task", "log_habit", "set_list_item_ticked", "set_task_done", "update_task"];
    for (const t of tools) expect(t.annotations?.readOnlyHint, t.name).toBe(!writes.includes(t.name));
  });
});

describe("reading", () => {
  it("shows today with rolled-over work, Errands, done work, Habits and hours", async () => {
    seed({
      quests: [quest("q1")],
      tasks: [
        task("late", { scheduledDate: "2027-03-08", questId: "q1" }),
        task("next", { scheduledDate: "2027-03-11" }),
        task("call", { errand: true, scheduledDate: undefined }),
        task("ready", { status: "completed", completedAt: NOW - 1000 }),
      ],
      habits: [habit("h1")],
      timeLogs: [log("late", "q1", 1.5, TODAY)],
    });
    const day = await call("get_day");
    expect(day.date).toBe(TODAY);
    expect(day.open_tasks.map((t) => t.id)).toEqual(["late"]);
    expect(day.open_tasks[0].quest).toEqual({ id: "q1", title: "Quest q1" });
    expect(day.open_errands.map((t) => t.id)).toEqual(["call"]);
    expect(day.done.map((t) => t.id)).toEqual(["ready"]);
    expect(day.habits).toMatchObject([{ id: "h1", outcome: "open" }]);
    expect(day.hours_logged).toBe(1.5);
    expect((await call("get_day", { date: "2027-03-11" })).open_tasks.map((t) => t.id)).toEqual(["next"]);
    expect((await call("get_day", { date: "2027-03-08" })).open_tasks).toEqual([]);
  });

  it("shows a week, each Task under one day only", async () => {
    seed({ tasks: [task("a", { scheduledDate: "2027-03-08" }), task("b", { scheduledDate: "2027-03-12" })] });
    const week = await call("get_week", { start_date: "2027-03-08" });
    const days = Object.fromEntries(week.days.map((d) => [d.date, d.open_tasks.map((t) => t.id)]));
    expect(Object.keys(days)).toHaveLength(7);
    expect(days["2027-03-08"]).toEqual([]);
    expect(days[TODAY]).toEqual(["a"]);
    expect(days["2027-03-12"]).toEqual(["b"]);
  });

  it("finds Tasks by words, Quest and state, and never lists Habit days", async () => {
    seed({
      quests: [quest("q1")],
      tasks: [
        task("a", { title: "Write REPORT" }),
        task("b", { notes: "for the report", status: "completed", completedAt: NOW, questId: "q1" }),
        task("c"),
        task(habitTaskId("h1", TODAY), { habitId: "h1", title: "report habit" }),
      ],
    });
    const ids = async (args: Record<string, unknown>) => (await call("find_tasks", args)).tasks.map((t) => t.id);
    expect(await ids({ text: "report" })).toEqual(["a"]);
    expect(await ids({ text: "report", state: "any" })).toEqual(["a", "b"]);
    expect(await ids({ quest_id: "q1", state: "done" })).toEqual(["b"]);
    expect(await call("find_tasks", { limit: 1 })).toMatchObject({ total: 2, tasks: [{ id: "a" }] });
  });

  it("counts a Quest's hours over the last 7 days and reviews the same span", async () => {
    seed({
      quests: [quest("q1"), quest("old", { archived: true })],
      tasks: [task("a", { questId: "q1" })],
      timeLogs: [log("a", "q1", 2, TODAY), log("a", "q1", 3, "2027-03-04"), log("a", "q1", 4, "2027-03-03"), log("x", null, 1, TODAY)],
    });
    expect((await call("list_quests")).quests).toMatchObject([
      { id: "q1", hours_today: 2, hours_last_7_days: 5, percent_of_target: 50, open_tasks: 1 },
    ]);
    expect((await call("list_quests", { include_completed: true })).quests).toHaveLength(2);
    expect(await call("get_review")).toMatchObject({
      from: "2027-03-04", to: TODAY, hours_on_quests: 5, hours_on_other_work: 1, target_hours: 10,
    });
    expect(await call("get_review", { periods_ago: 1 })).toMatchObject({ to: "2027-03-03", hours_on_quests: 4 });
  });

  it("shows Streaks and a Count Habit's progress", async () => {
    const done = (d: string) => task(habitTaskId("h1", d), { habitId: "h1", scheduledDate: d, status: "completed", completedAt: NOW });
    seed({
      habits: [habit("h1"), habit("h2", { kind: "count", target: 3, unit: "miles", rank: 2000 })],
      tasks: [done("2027-03-08"), done("2027-03-09"), task(habitTaskId("h2", TODAY), { habitId: "h2", amount: 2 })],
    });
    const { habits } = await call("list_habits");
    expect(habits[0]).toMatchObject({ id: "h1", outcome: "open", streak: { length: 2, unit: "day" } });
    expect(habits[1]).toMatchObject({ id: "h2", progress: "2 / 3 miles" });
  });
});

describe("Tasks and Errands", () => {
  it("adds a Task for today at the end of the queue, sending only that row", async () => {
    seed({ quests: [quest("q1")], tasks: [task("a", { rank: 5000 })] });
    const { changed, item } = await call("add_task", { title: "  Plan trip ", quest_id: "q1", reminder_time: "17:30" });
    expect(changed).toBe(true);
    expect(storedTask(item.id)).toMatchObject({
      title: "Plan trip", questId: "q1", scheduledDate: TODAY, reminderTime: "17:30", status: "queued", rank: 6000,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].tasks.map((t) => t.id)).toEqual([item.id]);
  });

  it("keeps the order of several Tasks added at once", async () => {
    await Promise.all(["one", "two", "three"].map((title) => call("add_task", { title, date: "2027-03-11" })));
    const day = await call("get_day", { date: "2027-03-11" });
    expect(day.open_tasks.map((t) => t.title)).toEqual(["one", "two", "three"]);
  });

  it("adds an Errand without a date, and refuses it a Quest or a dateless reminder", async () => {
    seed({ quests: [quest("q1")] });
    const { item } = await call("add_task", { title: "Call bank", errand: true });
    expect(storedTask(item.id)).toMatchObject({ errand: true, questId: null });
    expect(storedTask(item.id)?.scheduledDate).toBeUndefined();
    expect(await refusal("add_task", { title: "x", errand: true, quest_id: "q1" })).toMatch(/no Quest/);
    expect(await refusal("add_task", { title: "x", errand: true, reminder_time: "09:00" })).toMatch(/needs a date/);
  });

  it("refuses an empty title, a day that does not exist, a bad time and an unknown or completed Quest", async () => {
    seed({ quests: [quest("old", { archived: true })] });
    expect(await refusal("add_task", { title: "  " })).toMatch(/title is empty/);
    expect(await refusal("add_task", { title: "x", date: "2027-02-30" })).toMatch(/not a real date/);
    expect(await refusal("add_task", { title: "x", reminder_time: "25:00" })).toMatch(/not a time/);
    expect(await refusal("add_task", { title: "x", quest_id: "nope" })).toMatch(/no Quest with id/);
    expect(await refusal("add_task", { title: "x", quest_id: "old" })).toMatch(/is completed/);
  });

  it("changes only the given fields and wins over a row stamped ahead of this clock", async () => {
    const ahead = NOW + 60_000;
    seed({ quests: [quest("q1")], tasks: [task("a", { notes: "keep", questId: "q1", reminderTime: "08:00", updatedAt: ahead })] });
    await call("update_task", { task_id: "a", date: "2027-03-12", reminder_time: null });
    expect(storedTask("a")).toMatchObject({ notes: "keep", questId: "q1", scheduledDate: "2027-03-12", updatedAt: ahead + 1 });
    expect(storedTask("a")?.reminderTime).toBeUndefined();
    expect((await call("update_task", { task_id: "a", notes: "keep" })).changed).toBe(false);
  });

  it("lets only an Errand lose its date, and its reminder with it", async () => {
    seed({ tasks: [task("a"), task("e", { errand: true, reminderTime: "08:00" })] });
    expect(await refusal("update_task", { task_id: "a", date: null })).toMatch(/Only an Errand/);
    await call("update_task", { task_id: "e", date: null });
    expect(storedTask("e")?.scheduledDate).toBeUndefined();
    expect(storedTask("e")?.reminderTime).toBeUndefined();
  });

  it("completes and reopens a Task, and says when nothing changed", async () => {
    seed({ tasks: [task("a")] });
    expect((await call("set_task_done", { task_id: "a", done: true })).item.state).toBe("done");
    expect(storedTask("a")).toMatchObject({ status: "completed", completedAt: NOW });
    expect((await call("set_task_done", { task_id: "a", done: true })).changed).toBe(false);
    await call("set_task_done", { task_id: "a", done: false });
    expect(storedTask("a")?.status).toBe("queued");
    expect(storedTask("a")?.completedAt).toBeUndefined();
  });

  it("leaves the Task in focus and the timer alone", async () => {
    const activeFocus = { activeTaskId: "a", isRunning: true, sessionStartedAt: NOW - 5000, updatedAt: NOW - 5000 };
    seed({ tasks: [task("a", { status: "active" })], activeFocus });
    expect(await refusal("set_task_done", { task_id: "a", done: true })).toMatch(/in focus/);
    await call("add_task", { title: "b" });
    expect(stored().activeFocus).toEqual(activeFocus);
    expect((await call("get_day")).focus).toMatchObject({ task_id: "a", running: true });
  });
});

describe("Habit days", () => {
  const dayOf = (id: string, d = TODAY) => storedTask(habitTaskId(id, d));

  it("ticks a day Hunt has not created yet, and takes the tick back", async () => {
    seed({ habits: [habit("h1")] });
    expect((await call("log_habit", { habit_id: "h1", action: "done" })).item.outcome).toBe("met");
    expect(dayOf("h1")).toMatchObject({ habitId: "h1", status: "completed", scheduledDate: TODAY });
    expect((await call("log_habit", { habit_id: "h1", action: "undo" })).item.outcome).toBe("open");
    await call("log_habit", { habit_id: "h1", action: "done", date: "2027-03-09" });
    expect(dayOf("h1", "2027-03-09")?.status).toBe("completed");
  });

  it("sets a Count Habit's total, which decides its Outcome", async () => {
    seed({ habits: [habit("h1", { kind: "count", target: 3 })] });
    const log = (amount: number) => call("log_habit", { habit_id: "h1", action: "set_amount", amount });
    expect((await log(2)).item).toMatchObject({ outcome: "open", progress: "2 / 3" });
    expect((await log(3)).item.outcome).toBe("met");
    expect(await refusal("log_habit", { habit_id: "h1", action: "set_amount" })).toMatch(/Give an amount/);
  });

  it("logs and undoes a Slip on an Avoid Habit, which has no tick", async () => {
    seed({ habits: [habit("h1", { kind: "avoid" }), habit("h2")] });
    expect((await call("log_habit", { habit_id: "h1", action: "slip" })).item).toMatchObject({ outcome: "missed", progress: "1 Slip" });
    expect((await call("log_habit", { habit_id: "h1", action: "undo_slip" })).item.outcome).toBe("open");
    expect(await refusal("log_habit", { habit_id: "h1", action: "done" })).toMatch(/Avoid Habit/);
    expect(await refusal("log_habit", { habit_id: "h2", action: "slip" })).toMatch(/not an Avoid Habit/);
  });

  it("skips a day, or the whole Habit Week of an N per week Habit", async () => {
    const perWeek = [{ effectiveFrom: "2027-03-01", frequency: { type: "perWeek" as const, times: 2 } }];
    seed({ habits: [habit("h1"), habit("h2", { frequencyHistory: perWeek })] });
    for (const id of ["h1", "h2"]) {
      const skipped = await call("log_habit", { habit_id: id, action: "skip" });
      expect(id === "h1" ? skipped.item.outcome : skipped.item.habit_week.outcome).toBe("skipped");
      const back = await call("log_habit", { habit_id: id, action: "undo_skip" });
      expect(id === "h1" ? back.item.outcome : back.item.habit_week.outcome).toBe("open");
    }
  });

  it("does not let undo take back a Skip, or undo_skip a tick", async () => {
    seed({ habits: [habit("h1"), habit("h2")] });
    await call("log_habit", { habit_id: "h1", action: "skip" });
    await call("log_habit", { habit_id: "h2", action: "done" });
    expect((await call("log_habit", { habit_id: "h1", action: "undo" })).changed).toBe(false);
    expect((await call("log_habit", { habit_id: "h2", action: "undo_skip" })).changed).toBe(false);
  });

  it("refuses days the Habit cannot have: to come, before it began, not asked for, or deleted", async () => {
    const mondays = [{ effectiveFrom: "2027-03-01", frequency: { type: "weekdays" as const, weekdays: [1 as const] } }];
    seed({ habits: [habit("h1"), habit("h2", { frequencyHistory: mondays })], deletedTaskIds: [habitTaskId("h1", TODAY)] });
    const log = (habit_id: string, date: string) => refusal("log_habit", { habit_id, action: "done", date });
    expect(await log("h1", "2027-03-11")).toMatch(/day to come/);
    expect(await log("h1", "2027-02-20")).toMatch(/had not begun/);
    expect(await log("h2", TODAY)).toMatch(/does not ask/);
    expect(await log("h1", TODAY)).toMatch(/was deleted/);
  });

  it("sends a Habit's day Task to log_habit", async () => {
    const id = habitTaskId("h1", TODAY);
    seed({ habits: [habit("h1")], tasks: [task(id, { habitId: "h1" })] });
    expect(await refusal("set_task_done", { task_id: id, done: true })).toMatch(/log_habit/);
    expect(await refusal("update_task", { task_id: id, title: "x" })).toMatch(/log_habit/);
  });
});

describe("Lists", () => {
  it("adds items in order and ticks one", async () => {
    seed({ lists: [list()] });
    const added = await call("add_list_items", { list_id: "l1", items: ["Eggs", "Bread"] });
    expect(added.item.items.map((i) => i.text)).toEqual(["Milk", "Eggs", "Bread"]);
    await call("set_list_item_ticked", { list_id: "l1", item_id: "i1", ticked: true });
    expect((await call("set_list_item_ticked", { list_id: "l1", item_id: "i1", ticked: true })).changed).toBe(false);
    expect(stored().lists?.[0].items.map((i) => i.done)).toEqual([true, false, false]);
  });

  it("adds nothing when not every item fits or one is empty", async () => {
    const items = Array.from({ length: 199 }, (_, i) => ({ id: `i${i}`, text: `${i}`, done: false }));
    seed({ lists: [list({ items })] });
    expect(await refusal("add_list_items", { list_id: "l1", items: ["a", "b"] })).toMatch(/is full/);
    expect(await refusal("add_list_items", { list_id: "l1", items: ["a", " "] })).toMatch(/is empty/);
  });
});

describe("when Hunt cannot answer", () => {
  it("says Hunt is not running, and writes nothing", async () => {
    fetchStub = async () => { throw new TypeError("fetch failed"); };
    expect(await refusal("get_day", {})).toMatch(/not running/);
    expect(await refusal("add_task", { title: "x" })).toMatch(/not running/);
  });

  it("explains a missing key without creating one, and a wrong key without printing it", async () => {
    const keyFile = path.join(dir, "hunt-sync.key");
    const real = fetchStub;
    fetchStub = (url, init) => real(url, { ...init, headers: { ...(init?.headers as object), "X-Hunt-Token": "wrong" } });
    const refused = await refusal("get_day", {});
    expect(refused).toMatch(/refused the pairing key/);
    expect(refused).not.toContain(KEY);
    fs.rmSync(keyFile);
    expect(await refusal("get_day", {})).toMatch(/no pairing key yet/);
    expect(fs.existsSync(keyFile)).toBe(false);
  });

  it("does not report a change the hub dropped", async () => {
    seed({ tasks: [task("a")] });
    const real = fetchStub;
    fetchStub = async (url, init) => {
      // The phone's deletion arrives between this edit's read and its write.
      if (init?.method === "POST") seed({ deletedTaskIds: ["a"] });
      return real(url, init);
    };
    const { isError, text } = await raw("set_task_done", { task_id: "a", done: true });
    expect(isError).toBe(true);
    expect(text).toMatch(/did not take effect/);
  });

  it("keeps working after a failed edit, and warns when a save's answer was lost", async () => {
    const real = fetchStub;
    fetchStub = async (url, init) => {
      if (init?.method === "POST") throw new TypeError("socket closed");
      return real(url, init);
    };
    expect((await raw("add_task", { title: "x" })).text).toMatch(/may or may not have been saved/);
    fetchStub = real;
    expect((await call("add_task", { title: "y" })).changed).toBe(true);
  });
});
