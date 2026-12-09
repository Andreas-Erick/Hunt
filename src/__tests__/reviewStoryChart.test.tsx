// Review page: one headline (quest hours against target), a per-bucket chart stacked by
// quest colour, and the supporting figures in a strip whose labels say what they show.
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { db } from "@/lib/db";
import { dateFromKey } from "@/lib/dateUtils";
import type { Quest, QuestAccent, Task, TimeLog } from "@/lib/domainTypes";
import { TelemetryDashboardView } from "@/components/TelemetryDashboardView";

const T0 = 1_700_000_000_000;
const TODAY = "2026-03-30"; // a Monday

function quest(id: string, title: string, slotIndex: 0 | 1 | 2, accentColor: QuestAccent): Quest {
  return {
    id,
    slotIndex,
    code: title.toUpperCase(),
    title,
    description: "",
    accentColor,
    targetWeeklyHours: 10,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  };
}

function log(id: string, dateKey: string, questId: string | null, seconds: number): TimeLog {
  const startTime = dateFromKey(dateKey).getTime();
  return {
    id,
    taskId: "tsk-logged",
    taskTitleSnapshot: `Session ${id}`,
    questId,
    questCodeSnapshot: questId ? "QUEST" : "OTHER",
    accentColorSnapshot: questId ? "cyan" : "slate",
    startTime,
    endTime: startTime + seconds * 1000,
    durationSeconds: seconds,
    dateKey,
  };
}

const doneTask: Task = {
  id: "tsk-done",
  title: "Shipped",
  notes: "",
  questId: "q-alpha",
  status: "completed",
  rank: 1000,
  accumulatedSeconds: 0,
  scheduledDate: TODAY,
  completedAt: dateFromKey(TODAY).getTime(),
  createdAt: T0,
  updatedAt: T0,
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(dateFromKey(TODAY));
  await db.quests.clear();
  await db.tasks.clear();
  await db.timeLogs.clear();
  await db.quests.bulkAdd([
    quest("q-alpha", "Alpha", 0, "emerald"),
    quest("q-beta", "Beta", 1, "purple"),
  ]);
  await db.tasks.bulkAdd([doneTask]);
  await db.timeLogs.bulkAdd([
    log("l-a", TODAY, "q-alpha", 7200), // 2.0h
    log("l-b", TODAY, "q-beta", 3600), // 1.0h
    log("l-o", TODAY, null, 1800), // 0.5h Other
  ]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const todayBar = () =>
  screen.getAllByTestId("review-day").find((el) => el.dataset.dateKey === TODAY)!;
const segmentClasses = (bar: HTMLElement) =>
  within(bar)
    .queryAllByTestId("review-segment")
    .map((s) => s.className.split(" ").find((c) => c.startsWith("bg-")));

describe("Review headline", () => {
  it("leads with quest hours against the target, in text ink with an accent meter", async () => {
    render(<TelemetryDashboardView />);
    const meter = await screen.findByRole("meter", { name: "Quest hours against target" });
    expect(meter).toHaveAttribute("aria-valuetext", "3.0h of 20h, 15%");

    const hero = screen.getByTestId("review-hero");
    // The figure is a RollingNumber: its readable copy sits inside the styled figure.
    expect(within(hero).getByText("3.0h").closest(".display-figure")).toHaveClass("text-white");
    expect(within(hero).getByText("of 20h")).toBeInTheDocument();
    expect(within(hero).getByText("15% of target")).toBeInTheDocument();
    expect(screen.getByTestId("review-target-fill")).toHaveClass("bg-accent");
    expect(screen.getByTestId("review-target-fill")).toHaveStyle({ transform: "translateX(-85%)" });
    // No equal-box KPI cards: the figures sit in one strip under the chart.
    expect(screen.queryByText("Daily average")).toBeNull();
    expect(screen.queryByText("Quest work vs Other")).toBeNull();
  });
});

describe("Review chart stacked by quest", () => {
  it("stacks each quest in its colour with Other neutral, names every segment, and marks today without the warning colour", async () => {
    render(<TelemetryDashboardView />);
    await screen.findByRole("meter", { name: "Quest hours against target" });

    const bar = todayBar();
    expect(bar).toHaveAttribute(
      "aria-label",
      "Mon Mar 30: 3.5h (Alpha 2.0h, Beta 1.0h, Other 0.5h), today"
    );
    expect(bar).toHaveAttribute("aria-current", "date");
    expect(segmentClasses(bar)).toEqual(["bg-q-emerald", "bg-q-purple", "bg-q-slate"]);
    expect(within(bar).getByTestId("review-current-marker")).toHaveClass("bg-accent");
    expect(within(bar).getByText("Mon")).toHaveClass("font-semibold", "text-white");
    // `now` is Neon's warning yellow: it reads as an alert, so the chart never wears it.
    const warningInk = [bar, ...bar.querySelectorAll("*")].filter((el) =>
      /(?:^|\s)(?:bg|text)-(?:now|warning)/.test(el.getAttribute("class") ?? "")
    );
    expect(warningInk).toEqual([]);

    const legend = screen.getByRole("list", { name: "Chart legend" });
    expect(within(legend).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Alpha",
      "Beta",
      "Other",
    ]);
    expect(screen.getByRole("heading", { name: "Hours per day" })).toBeInTheDocument();
  });

  it("shows only the filtered quest's segments", async () => {
    render(<TelemetryDashboardView />);
    fireEvent.click(await screen.findByRole("button", { name: "Inspect quest Beta" }));
    expect(await within(screen.getByTestId("review-hero")).findByText("1.0h")).toBeInTheDocument();

    const bar = todayBar();
    expect(segmentClasses(bar)).toEqual(["bg-q-purple"]);
    expect(bar).toHaveAttribute("aria-label", "Mon Mar 30: 1.0h (Beta 1.0h), today");
    expect(screen.queryByRole("list", { name: "Chart legend" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Quest hours per day" })).toBeInTheDocument();
  });

  it("keeps the Hours/Tasks toggle: Tasks draws plain bars named by their task count", async () => {
    render(<TelemetryDashboardView />);
    await screen.findByRole("meter", { name: "Quest hours against target" });
    fireEvent.click(screen.getByRole("button", { name: "Tasks" }));

    expect(screen.getByRole("heading", { name: "Completed tasks per day" })).toBeInTheDocument();
    const bar = todayBar();
    expect(segmentClasses(bar)).toEqual([]);
    expect(bar).toHaveAttribute("aria-label", "Mon Mar 30: 1 task completed, today");
    expect(within(bar).getByText("1")).toBeInTheDocument();
  });

  it("repeats the numbers as text in a table view", async () => {
    render(<TelemetryDashboardView />);
    await screen.findByRole("meter", { name: "Quest hours against target" });
    fireEvent.click(screen.getByText("Show as table"));
    const table = screen.getByRole("table", { name: "Hours per day" });
    const today = within(table).getByRole("row", { name: /Mon Mar 30/ });
    expect(
      within(today)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["3.0h", "0.5h", "1"]);
  });
});

describe("Review stat strip labels", () => {
  it("names the best bucket for what it is at each horizon, and the other figures truthfully", async () => {
    render(<TelemetryDashboardView />);
    const best = await screen.findByTestId("stat-peak-bucket");
    expect(await within(best).findByText("Mar 30")).toBeInTheDocument();
    expect(within(best).getByText("Best day")).toBeInTheDocument();
    expect(screen.queryByText("Peak window")).toBeNull();

    expect(screen.getByText("Average per focus day")).toBeInTheDocument();
    expect(within(screen.getByText("Quest share").parentElement!).getByText("86%")).toBeInTheDocument();
    expect(within(screen.getByTestId("stat-focus-bouts")).getByText("Quest sessions")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(await within(screen.getByTestId("stat-peak-bucket")).findByText("Best week")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(await within(screen.getByTestId("stat-peak-bucket")).findByText("Best block")).toBeInTheDocument();
  });
});
