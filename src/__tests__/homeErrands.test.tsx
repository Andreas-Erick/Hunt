// Errands on the desktop (ADR-0011): their own section on Home, no play button, never focused,
// created from the composer with no Quest and no date, and given a day (or none) from their drawer.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { dateKeyFromOffset, toLocalDateKey } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { CommandCenterView } from "@/components/CommandCenterView";

const T0 = 1_700_000_000_000;
const real = (() => {
  const s = useCommandStore.getState();
  return { syncNow: s.syncNow, requestSync: s.requestSync };
})();

const quest: Quest = {
  id: "qst-1", slotIndex: 0, code: "SHIP", title: "Ship the app", description: "",
  accentColor: "cyan", targetWeeklyHours: 10, archived: false, createdAt: T0, updatedAt: T0,
};

function task(id: string, title: string, extra: Partial<Task> = {}): Task {
  return { id, title, notes: "", questId: null, status: "queued", rank: 1000, accumulatedSeconds: 0, createdAt: T0, updatedAt: T0, ...extra };
}

const section = () => screen.getByTestId("errands-section");

describe("Errands on Home", () => {
  beforeEach(async () => {
    await db.quests.clear();
    await db.tasks.clear();
    await db.timeLogs.clear();
    useCommandStore.setState({
      activeView: "command", activeTaskId: null, isRunning: false, sessionStartedAt: null,
      syncNow: vi.fn(async () => true), requestSync: vi.fn(),
    });
  });
  afterEach(() => {
    cleanup();
    useCommandStore.setState({ ...real, activeTaskId: null, isRunning: false, sessionStartedAt: null, actionError: null });
  });

  it("lists open Errands, rolled over and undated, in their own section without a play button", async () => {
    const yesterday = dateKeyFromOffset(toLocalDateKey(), -1);
    await db.quests.add(quest);
    await db.tasks.bulkAdd([
      task("tsk-quest", "Write release notes", { questId: "qst-1", rank: 3000 }),
      task("tsk-other", "Tidy the inbox", { rank: 2000 }),
      task("tsk-call", "Call the bank", { errand: true, rank: 1, scheduledDate: yesterday }),
      task("tsk-buy", "Buy batteries", { errand: true, rank: 2 }),
    ]);
    render(<CommandCenterView />);

    await screen.findByText("Errands (2)");
    const s = within(section());
    expect(s.getByRole("button", { name: "Call the bank" })).toBeInTheDocument();
    expect(s.getByRole("button", { name: "Buy batteries" })).toBeInTheDocument();
    expect(s.queryByRole("button", { name: /^Start focus/ })).toBeNull();
    // Ranked first, an Errand still never becomes Next up; Other work keeps its own play button.
    expect(screen.getByRole("button", { name: "Start focus: Tidy the inbox" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start focus: Call the bank" })).toBeNull();
  });

  it("creates an Errand from the composer with no Quest and no date", async () => {
    await db.quests.add(quest);
    render(<CommandCenterView />);
    const title = await screen.findByPlaceholderText("Add a task...");
    act(() => title.focus());
    fireEvent.click(await screen.findByRole("button", { name: "Errand" }));
    fireEvent.change(title, { target: { value: "Check the internet connection" } });
    fireEvent.keyDown(title, { key: "Enter" });

    await waitFor(async () => expect(await db.tasks.count()).toBe(1));
    const [row] = await db.tasks.toArray();
    expect(row).toMatchObject({ title: "Check the internet connection", errand: true, questId: null });
    expect(row.scheduledDate).toBeUndefined();
    expect(await within(await screen.findByTestId("errands-section")).findByRole("button", { name: "Check the internet connection" })).toBeInTheDocument();
  });

  it("gives an Errand a day from its drawer instead of a Quest, and takes it away again", async () => {
    await db.tasks.add(task("tsk-call", "Call the bank", { errand: true }));
    render(<CommandCenterView />);
    fireEvent.click(await screen.findByRole("button", { name: "Notes and options: Call the bank" }));

    expect(screen.queryByRole("group", { name: "Quest" })).toBeNull();
    const day = await screen.findByRole("group", { name: "Day" });
    expect(within(day).getByRole("button", { name: "No date" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(day).getByRole("button", { name: "Tomorrow" }));
    const tomorrow = dateKeyFromOffset(toLocalDateKey(), 1);
    await waitFor(async () => expect((await db.tasks.get("tsk-call"))?.scheduledDate).toBe(tomorrow));
  });

  it("drops the reminder when an Errand goes back to No date", async () => {
    await db.tasks.add(task("tsk-call", "Call the bank", { errand: true, scheduledDate: toLocalDateKey(), reminderTime: "17:30" }));
    await useCommandStore.getState().updateTask("tsk-call", { scheduledDate: null });
    const row = await db.tasks.get("tsk-call");
    expect(row?.scheduledDate).toBeUndefined();
    expect(row?.reminderTime).toBeUndefined();
  });

  it("never starts Focus on an Errand, even when asked by id", async () => {
    await db.tasks.add(task("tsk-call", "Call the bank", { errand: true }));
    await useCommandStore.getState().initializeFocus("tsk-call");
    expect(useCommandStore.getState().activeTaskId).toBeNull();
    expect((await db.tasks.get("tsk-call"))?.status).toBe("queued");
  });

  it("never joins a Quest by edit", async () => {
    await db.tasks.add(task("tsk-call", "Call the bank", { errand: true }));
    await useCommandStore.getState().updateTask("tsk-call", { questId: "qst-1" });
    expect((await db.tasks.get("tsk-call"))?.questId).toBeNull();
  });
});
