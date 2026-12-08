// Home's composer rests as one title line and unfolds while it is in use.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Quest } from "@/lib/domainTypes";
import { TaskComposer } from "@/components/TaskComposer";

const LAUNCH: Quest = {
  id: "q-0",
  slotIndex: 0,
  code: "LAUNCH",
  title: "Launch",
  description: "",
  accentColor: "cyan",
  targetWeeklyHours: 10,
  archived: false,
  createdAt: 1,
  updatedAt: 1,
};

function renderComposer() {
  render(
    <div>
      <TaskComposer questsLoaded activeQuests={[LAUNCH]} activeQuestMap={new Map([[LAUNCH.id, LAUNCH]])} />
      <button type="button">Elsewhere</button>
    </div>
  );
  return screen.getByRole("textbox", { name: "Add a task" });
}

const description = () => screen.queryByRole("textbox", { name: "Task notes (optional)" });
const questGroup = () => screen.queryByRole("group", { name: "Quest for new task" });
const topButton = () => screen.queryByRole("button", { name: "Add to top" });
const folded = async () =>
  waitFor(() => {
    expect(description()).toBeNull();
    expect(questGroup()).toBeNull();
    expect(topButton()).toBeNull();
  });

describe("TaskComposer folding", () => {
  afterEach(cleanup);

  it("rests as a single title line", () => {
    renderComposer();
    expect(screen.getByTestId("task-composer")).toHaveAttribute("data-expanded", "false");
    expect(description()).toBeNull();
    expect(questGroup()).toBeNull();
    expect(topButton()).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to bottom" })).toBeNull();
  });

  it("unfolds the description, quest chips and Top / Bottom when the title is focused", () => {
    const title = renderComposer();
    act(() => title.focus());
    expect(description()).toBeInTheDocument();
    expect(within(questGroup()!).getByRole("button", { name: "Launch" })).toHaveAttribute("aria-pressed", "true");
    expect(topButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add to bottom" })).toBeDisabled();
  });

  it("folds back when focus leaves an empty composer", async () => {
    const title = renderComposer();
    act(() => title.focus());
    expect(description()).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    await folded();
  });

  it("stays open with a typed draft after focus leaves, and keeps the draft", () => {
    const title = renderComposer();
    act(() => title.focus());
    fireEvent.change(title, { target: { value: "Half a thought" } });
    fireEvent.change(description()!, { target: { value: "and its notes" } });
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());

    expect(title).toHaveValue("Half a thought");
    expect(description()).toHaveValue("and its notes");
    expect(topButton()).toBeEnabled();
  });

  it("a description alone also keeps it open", () => {
    const title = renderComposer();
    act(() => title.focus());
    fireEvent.change(description()!, { target: { value: "notes first" } });
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(description()).toHaveValue("notes first");
  });

  it("unfolds as soon as text arrives, even without a focus event", () => {
    const title = renderComposer();
    fireEvent.change(title, { target: { value: "Pasted" } });
    expect(topButton()).toBeEnabled();
  });

  it("Escape on an empty composer folds it and keeps focus on the title", async () => {
    const title = renderComposer();
    act(() => title.focus());
    act(() => description()!.focus());
    fireEvent.keyDown(description()!, { key: "Escape" });
    await folded();
    expect(title).toHaveFocus();

    // Typing opens it again.
    fireEvent.change(title, { target: { value: "x" } });
    expect(topButton()).toBeInTheDocument();
  });

  it("Escape with a draft keeps the composer and the draft", () => {
    const title = renderComposer();
    act(() => title.focus());
    fireEvent.change(title, { target: { value: "Keep me" } });
    fireEvent.keyDown(title, { key: "Escape" });
    expect(title).toHaveValue("Keep me");
    expect(topButton()).toBeInTheDocument();
  });

  it("pressing a quest chip keeps focus in the title, so the composer does not fold under the pointer", () => {
    const title = renderComposer();
    act(() => title.focus());
    const chip = within(questGroup()!).getByRole("button", { name: "Other work" });
    const notPrevented = fireEvent.mouseDown(chip);
    expect(notPrevented).toBe(false);
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(title).toHaveFocus();
  });
});
