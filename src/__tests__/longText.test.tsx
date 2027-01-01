import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import type { Habit } from "@/lib/domainTypes";
import { HabitEditForm } from "@/components/HabitEditForm";
import { LongText } from "@/components/LongText";
import { QuestTextFields } from "@/components/QuestFormFields";

// jsdom has no layout, so the two numbers the component reads are supplied here:
// 20px lines, and one line per "\n"-separated line of text. e2e/longText.spec.ts
// checks the same behaviour with real layout in every view.
const LINE = 20;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
    return (this.textContent ?? "").split("\n").length * LINE;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");
const view = (text: string) => (
  <>
    <style>{`p { line-height: ${LINE}px; }`}</style>
    <LongText text={text} about="Gym" lines={2} />
  </>
);
const toggle = () => screen.queryByRole("button");

describe("LongText", () => {
  it("offers no button when the whole text fits", () => {
    render(view(lines(2)));
    expect(screen.getByText(/line 2/)).toBeVisible();
    expect(toggle()).toBeNull();
  });

  it("opens and closes a text that is cut off, and says which item it belongs to", () => {
    render(view(lines(6)));
    const text = screen.getByText(/line 6/);
    const more = screen.getByRole("button", { name: "Show more: Gym" });
    expect(text).toHaveClass("line-clamp-2");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(more).toHaveAttribute("aria-controls", text.id);

    fireEvent.click(more);
    expect(text).not.toHaveClass("line-clamp-2");
    expect(screen.getByRole("button", { name: "Show less: Gym" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: "Show less: Gym" }));
    expect(text).toHaveClass("line-clamp-2");
  });

  it("drops the button when an edit makes an open text short", () => {
    const { rerender } = render(view(lines(6)));
    fireEvent.click(screen.getByRole("button", { name: "Show more: Gym" }));
    rerender(view(lines(1)));
    expect(toggle()).toBeNull();
  });

  it("keeps the typed line breaks", () => {
    render(view(lines(2)));
    expect(screen.getByText(/line 2/)).toHaveClass("whitespace-pre-wrap");
  });
});

describe("editing a long description", () => {
  it("a Habit's notes keep their line breaks when edited, and Ctrl+Enter saves", async () => {
    const habit: Habit = { id: "hab-gym", title: "Gym", notes: "Why:\n- back", questId: null, rank: 1000, createdAt: 1 };
    await db.habits.put(habit);
    const onSaved = vi.fn();
    render(<HabitEditForm habit={habit} quests={[]} todayKey="2026-05-11" onSaved={onSaved} onCancel={() => {}} />);
    const notes = screen.getByLabelText("Default notes");
    expect(notes).toHaveValue("Why:\n- back");
    fireEvent.change(notes, { target: { value: "Why:\n- back\n- sleep" } });
    fireEvent.keyDown(notes, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await db.habits.get("hab-gym"))?.notes).toBe("Why:\n- back\n- sleep");
  });

  it("a Quest's description field shows its line breaks", () => {
    render(
      <QuestTextFields variant="drawer" idPrefix="q" title="Ship" onTitleChange={() => {}} description={"One\nTwo"} onDescriptionChange={() => {}} />
    );
    expect(screen.getByLabelText("Description")).toHaveValue("One\nTwo");
  });
});
