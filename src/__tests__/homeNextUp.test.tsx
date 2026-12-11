// Home's Next up card: the first task of the (filtered) quest queue drawn as a
// hero with the view's one filled primary, the rest under "Up next (N)".
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { habitTaskId, toLocalDateKey } from "@/lib/dateUtils";
import type { Habit, Quest, Task } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { CommandCenterView } from "@/components/CommandCenterView";

const T0 = 1_700_000_000_000;
const realActions = (() => {
  const s = useCommandStore.getState();
  return { initializeFocus: s.initializeFocus, suspendTimer: s.suspendTimer };
})();

function quest(id: string, title: string, slotIndex: 0 | 1 | 2): Quest {
  return {
    id,
    slotIndex,
    code: title.slice(0, 10).toUpperCase(),
    title,
    description: "",
    accentColor: "cyan",
    targetWeeklyHours: 10,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  };
}

function task(id: string, title: string, questId: string | null, rank: number, extra: Partial<Task> = {}): Task {
  return {
    id,
    title,
    notes: "",
    questId,
    status: "queued",
    rank,
    accumulatedSeconds: 0,
    createdAt: T0,
    updatedAt: T0,
    ...extra,
  };
}

const nextUp = () => {
  const card = screen
    .getAllByTestId("task-row")
    .find((el) => el.dataset.nextUp === "true");
  if (!card) throw new Error("No Next up card");
  return card;
};
/** Buttons a sighted user sees as filled primaries (the accent fill). */
const filledPrimaries = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("button")).filter(
    (b) => /(^|\s)bg-accent(\s|$)/.test(b.className) && !b.closest("[inert]")
  );

describe("Home: Next up card", () => {
  beforeEach(async () => {
    await Promise.all([db.quests.clear(), db.tasks.clear(), db.timeLogs.clear(), db.habits.clear()]);
    useCommandStore.setState({
      activeView: "command",
      activeTaskId: null,
      isRunning: false,
      sessionStartedAt: null,
      lastCompletedFeedback: null,
    });
  });

  afterEach(() => {
    cleanup();
    useCommandStore.setState({ ...realActions, activeTaskId: null, isRunning: false, sessionStartedAt: null });
    vi.restoreAllMocks();
  });

  it("draws the first queued task as the hero and the rest under Up next (N)", async () => {
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([
      task("tsk-a", "Write the pitch", "q-0", 1000, { notes: "Two paragraphs, no jargon." }),
      task("tsk-b", "Book the venue", "q-0", 2000),
      task("tsk-c", "Email the list", "q-0", 3000),
    ]);
    const { container } = render(<CommandCenterView />);
    await screen.findByRole("button", { name: "Write the pitch" });

    const card = nextUp();
    expect(card.dataset.taskId).toBe("tsk-a");
    expect(within(card).getByText("Next up")).toBeInTheDocument();
    expect(await within(card).findByText("Launch")).toBeInTheDocument();
    expect(within(card).getByText("Two paragraphs, no jargon.")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Write the pitch" })).toHaveClass("text-xl");
    expect(within(card).getByRole("button", { name: "Start focus: Write the pitch" })).toHaveTextContent(
      "Start focus"
    );
    expect(screen.getByText("Up next (2)")).toBeInTheDocument();
    // The other rows are ordinary queue rows, in order, after the hero.
    const order = screen.getAllByTestId("task-row").map((r) => r.dataset.taskId);
    expect(order).toEqual(["tsk-a", "tsk-b", "tsk-c"]);

    // Start focus is the view's one filled primary.
    expect(filledPrimaries(container)).toHaveLength(1);
    expect(filledPrimaries(container)[0]).toHaveAccessibleName("Start focus: Write the pitch");
  });

  it("shows the time already spent as a label beside Start focus, never as a clock inside it", async () => {
    const initializeFocus = vi.fn(async () => undefined);
    useCommandStore.setState({ initializeFocus });
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([task("tsk-a", "Draft", "q-0", 1000, { accumulatedSeconds: 50 * 60 })]);
    render(<CommandCenterView />);
    const start = await screen.findByRole("button", { name: "Start focus: Draft" });
    // "Start focus · 50:00" read as a 50-minute countdown; the button now says only what it does.
    expect(start).toHaveTextContent(/^Start focus$/);
    expect(within(nextUp()).getByText("50m logged")).toHaveClass("tabular-nums");

    fireEvent.click(start);
    expect(initializeFocus).toHaveBeenCalledWith("tsk-a");
  });

  it("shows a running session as Pause with its live time instead of Start, in the same slot", async () => {
    const suspendTimer = vi.fn(async () => undefined);
    useCommandStore.setState({ suspendTimer });
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([
      task("tsk-a", "Draft", "q-0", 1000, { status: "active", accumulatedSeconds: 60 }),
    ]);
    useCommandStore.setState({ activeTaskId: "tsk-a", isRunning: true, sessionStartedAt: Date.now() });
    const { container } = render(<CommandCenterView />);

    const pause = await screen.findByRole("button", { name: "Pause focus: Draft" });
    expect(pause).toHaveTextContent(/^Pause$/);
    // The live clock sits beside the button, in the slot the "logged" label uses when paused.
    const live = within(nextUp()).getByText(/^01:0\d$/);
    expect(live.closest("[data-slot-state]")).toHaveAttribute("data-slot-state", "live");
    expect(screen.queryByRole("button", { name: "Start focus: Draft" })).toBeNull();
    // The hidden Start keeps the slot's size but is out of reach.
    const hiddenStart = container.querySelector('[data-slot-state="start"]');
    expect(hiddenStart).toHaveAttribute("aria-hidden", "true");
    expect(pause.closest("[data-slot-state]")?.parentElement).toBe(hiddenStart?.parentElement);

    fireEvent.click(pause);
    expect(suspendTimer).toHaveBeenCalledTimes(1);
  });

  it("completing the hero promotes the next task into the card", async () => {
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([task("tsk-a", "First", "q-0", 1000), task("tsk-b", "Second", "q-0", 2000)]);
    render(<CommandCenterView />);
    await screen.findByRole("button", { name: "First" });
    expect(screen.getByText("Up next (1)")).toBeInTheDocument();

    fireEvent.click(within(nextUp()).getByRole("button", { name: "Mark complete" }));

    await waitFor(() => expect(nextUp().dataset.taskId).toBe("tsk-b"));
    expect(within(nextUp()).getByRole("button", { name: "Start focus: Second" })).toBeInTheDocument();
    expect(screen.queryByText(/^Up next/)).toBeNull();
    expect((await db.tasks.get("tsk-a"))?.status).toBe("completed");
  });

  it("follows the quest filter: the hero is the filtered queue's first task", async () => {
    await db.quests.bulkAdd([quest("q-0", "Launch", 0), quest("q-1", "Write", 1)]);
    await db.tasks.bulkAdd([task("tsk-a", "Launch task", "q-0", 1000), task("tsk-w", "Write task", "q-1", 2000)]);
    render(<CommandCenterView />);
    await screen.findByRole("button", { name: "Launch task" });
    const filters = screen.getByRole("group", { name: "Filter by quest" });
    fireEvent.click(await within(filters).findByRole("button", { name: "Write" }));

    expect(nextUp().dataset.taskId).toBe("tsk-w");
    // The filter already names the quest.
    expect(within(nextUp()).queryByText("Write")).toBeNull();
  });

  it("keeps the empty-queue copy when there is nothing to put up next", async () => {
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    render(<CommandCenterView />);
    expect(await screen.findByText("No Quest tasks queued")).toBeInTheDocument();
    expect(screen.queryByText("Next up")).toBeNull();
  });

  it("wraps a very long unbroken title inside the card and keeps the controls whole", async () => {
    const long = `L${"o".repeat(299)}`;
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([task("tsk-a", long, "q-0", 1000)]);
    render(<CommandCenterView />);
    const title = await screen.findByRole("button", { name: long });
    // Wraps anywhere and stops at 4 lines, so Start stays in view.
    expect(title).toHaveClass("w-full", "min-w-0", "line-clamp-4", "[overflow-wrap:anywhere]");
    expect(title).toHaveAttribute("title", long);
    expect(screen.getByRole("button", { name: `Start focus: ${long}` })).toHaveClass("whitespace-nowrap", "shrink-0");
    expect(within(nextUp()).getByTitle("Task notes & options").parentElement).toHaveClass("shrink-0");
  });

  it("an Avoid Habit's day as the hero offers Log a Slip, not a tick or Start focus", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 11, 10).getTime());
    try {
      const habit: Habit = {
        id: "hab-dry",
        title: "No alcohol",
        notes: "",
        questId: "q-0",
        rank: 1000,
        createdAt: 1000,
        updatedAt: 1000,
        kind: "avoid",
      };
      await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
      await db.habits.add(habit);
      render(<CommandCenterView />);

      const slip = await screen.findByRole("button", { name: "Log a Slip on No alcohol" });
      const card = nextUp();
      expect(card).toContainElement(slip);
      expect(within(card).getByText("Kept so far")).toBeInTheDocument();
      expect(within(card).queryByRole("button", { name: "Mark complete" })).toBeNull();
      expect(within(card).queryByRole("button", { name: /Start focus/ })).toBeNull();

      await act(async () => {
        fireEvent.click(slip);
      });
      await waitFor(async () => {
        const day = await db.tasks.get(habitTaskId(habit.id, toLocalDateKey()));
        expect(day?.slips).toBe(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("Alt+ArrowDown on the hero moves it under the next task and keeps focus on its Start focus", async () => {
    await db.quests.bulkAdd([quest("q-0", "Launch", 0)]);
    await db.tasks.bulkAdd([task("tsk-a", "Alpha", "q-0", 1000), task("tsk-b", "Bravo", "q-0", 2000)]);
    render(<CommandCenterView />);
    const start = await screen.findByRole("button", { name: "Start focus: Alpha" });
    act(() => start.focus());
    fireEvent.keyDown(start, { key: "ArrowDown", altKey: true });

    await waitFor(() => expect(nextUp().dataset.taskId).toBe("tsk-b"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start focus: Alpha" })).toHaveFocus()
    );
  });
});
