import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { habitTaskId } from "@/lib/dateUtils";
import type { Habit, Task } from "@/lib/domainTypes";
import { HabitsView } from "@/components/HabitsView";

// Desktop Habit card: ticking the day that brings a Streak to a milestone
// (7, 30, 100, 365 days) shows "7-day streak" by the Streak and plays one ring
// on the tick; a card that opens on a milestone day shows the line but no ring,
// and undoing the tick takes both away.

// Monday 11 May 2026, 10:00 local.
const NOW = new Date(2026, 4, 11, 10).getTime();
const BEGAN = new Date(2026, 4, 5, 9).getTime(); // Tue 5 May: six days before today

const HABIT: Habit = { id: "hab-read", title: "Read", notes: "", questId: null, rank: 1000, createdAt: BEGAN };

function dayTask(dateKey: string, overrides: Partial<Task> = {}): Task {
  return {
    id: habitTaskId(HABIT.id, dateKey),
    title: HABIT.title,
    notes: "",
    questId: null,
    habitId: HABIT.id,
    status: "queued",
    rank: 1000,
    accumulatedSeconds: 0,
    scheduledDate: dateKey,
    createdAt: BEGAN,
    updatedAt: BEGAN,
    ...overrides,
  };
}

const SIX_MET_DAYS = ["2026-05-05", "2026-05-06", "2026-05-07", "2026-05-08", "2026-05-09", "2026-05-10"].map((d) =>
  dayTask(d, { status: "completed", completedAt: new Date(`${d}T12:00:00`).getTime() })
);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await Promise.all([db.quests.clear(), db.tasks.clear(), db.timeLogs.clear(), db.habits.clear()]);
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("desktop Streak milestone", () => {
  it("ticking the seventh day in a row shows the milestone once, and undoing the tick removes it", async () => {
    await db.habits.put(HABIT);
    await db.tasks.bulkPut([...SIX_MET_DAYS, dayTask("2026-05-11")]);
    render(<HabitsView />);
    const row = (await screen.findAllByTestId("habit-row"))[0];
    await within(row).findByText("6d streak");
    expect(within(row).queryByTestId("streak-milestone")).toBeNull();
    expect(within(row).queryByTestId("milestone-ring")).toBeNull();

    fireEvent.click(within(row).getByRole("button", { name: "Complete today's habit: Read" }));
    const line = await within(row).findByRole("status");
    expect(line).toHaveTextContent("7-day streak");
    expect(within(row).getByText("7d streak")).toBeInTheDocument();
    expect(await within(row).findByTestId("milestone-ring")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: "Reopen today's habit: Read" }));
    await within(row).findByText("6d streak");
    expect(within(row).queryByTestId("streak-milestone")).toBeNull();
    expect(within(row).queryByTestId("milestone-ring")).toBeNull();
  });

  it("a card opening on a milestone already reached today shows the line, without replaying the ring", async () => {
    await db.habits.put(HABIT);
    await db.tasks.bulkPut([...SIX_MET_DAYS, dayTask("2026-05-11", { status: "completed", completedAt: NOW - 60_000 })]);
    render(<HabitsView />);
    const row = (await screen.findAllByTestId("habit-row"))[0];
    expect(await within(row).findByTestId("streak-milestone")).toHaveTextContent("7-day streak");
    // Let every effect of the load settle: a replayed ring would mount by then.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(within(row).queryByTestId("milestone-ring")).toBeNull();
  });

  it("ticking a day that does not land on a milestone shows nothing", async () => {
    await db.habits.put(HABIT);
    await db.tasks.bulkPut([...SIX_MET_DAYS.slice(1), dayTask("2026-05-11")]);
    render(<HabitsView />);
    const row = (await screen.findAllByTestId("habit-row"))[0];
    fireEvent.click(await within(row).findByRole("button", { name: "Complete today's habit: Read" }));
    await within(row).findByText("6d streak");
    await waitFor(() => expect(within(row).queryByTestId("streak-milestone")).toBeNull());
    expect(within(row).queryByTestId("milestone-ring")).toBeNull();
  });
});
