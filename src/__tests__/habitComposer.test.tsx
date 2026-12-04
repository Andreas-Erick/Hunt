import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { HabitsView } from "@/components/HabitsView";
import { resetStoreAroundEachTest } from "./helpers/storeFixtures";

resetStoreAroundEachTest();

// The desktop "Add a daily habit" composer rests as one line and its Add Habit
// button; the description, Kind, Frequency and Quest unfold while it is in
// use, and fold back only once it is left with nothing typed or chosen.

const title = () => screen.getByRole("textbox", { name: "Add a daily habit" });
const description = () => screen.queryByRole("textbox", { name: "Habit description (optional)" });
const kinds = () => screen.queryByRole("radiogroup", { name: "Habit Kind" });
const frequency = () => screen.queryByRole("group", { name: "Frequency for new habit" });

async function renderComposer() {
  render(<HabitsView />);
  await screen.findByText(/No habits yet/);
}

const expectFolded = () =>
  waitFor(() => {
    expect(description()).toBeNull();
    expect(kinds()).toBeNull();
    expect(frequency()).toBeNull();
  });

describe("new-habit composer", () => {
  it("rests as the title line and Add Habit, and unfolds the rest on focus", async () => {
    await renderComposer();
    expect(title()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Habit" })).toBeInTheDocument();
    expect(description()).toBeNull();
    expect(kinds()).toBeNull();
    expect(frequency()).toBeNull();
    expect(screen.queryByRole("group", { name: "Quest for new habit" })).toBeNull();

    fireEvent.focus(title());
    expect(description()).toBeInTheDocument();
    expect(kinds()).toBeInTheDocument();
    expect(frequency()).toBeInTheDocument();
  });

  it("folds back when left empty and untouched", async () => {
    await renderComposer();
    fireEvent.focus(title());
    expect(frequency()).toBeInTheDocument();
    fireEvent.blur(title());
    await expectFolded();
  });

  it("stays open, draft intact, when left holding text", async () => {
    await renderComposer();
    fireEvent.focus(title());
    fireEvent.change(title(), { target: { value: "Floss" } });
    fireEvent.change(description()!, { target: { value: "Before bed" } });
    fireEvent.blur(description()!);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(title()).toHaveValue("Floss");
    expect(description()).toHaveValue("Before bed");
  });

  it("stays open when left with only a description", async () => {
    await renderComposer();
    fireEvent.focus(title());
    fireEvent.change(description()!, { target: { value: "Two minutes" } });
    fireEvent.blur(description()!);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(description()).toHaveValue("Two minutes");
  });

  it("stays open when left with a Kind or Frequency chosen and no title yet", async () => {
    await renderComposer();
    fireEvent.focus(title());
    fireEvent.click(within(kinds()!).getByRole("radio", { name: "Count" }));
    fireEvent.click(within(frequency()!).getByRole("button", { name: "Times a week" }));
    fireEvent.blur(title());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(kinds()!).getByRole("radio", { name: "Count" })).toBeChecked();
  });

  it("moving focus within the composer keeps it open", async () => {
    await renderComposer();
    fireEvent.focus(title());
    const desc = description()!;
    fireEvent.blur(title(), { relatedTarget: desc });
    fireEvent.focus(desc);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(description()).toBeInTheDocument();
  });

  it("Escape folds an empty composer, but never a draft", async () => {
    await renderComposer();
    fireEvent.focus(title());
    fireEvent.keyDown(title(), { key: "Escape" });
    await expectFolded();

    fireEvent.change(title(), { target: { value: "Walk" } });
    expect(description()).toBeInTheDocument();
    fireEvent.keyDown(title(), { key: "Escape" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(title()).toHaveValue("Walk");
    expect(description()).toBeInTheDocument();
  });

  it("folds once left after a Habit is added, even with the Frequency kept for the next", async () => {
    await renderComposer();
    fireEvent.focus(title());
    fireEvent.change(title(), { target: { value: "Stretch" } });
    fireEvent.click(within(frequency()!).getByRole("button", { name: "Times a week" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Habit" }));
    await waitFor(async () => expect(await db.habits.count()).toBe(1));
    await waitFor(() => expect(title()).toHaveValue(""));
    fireEvent.blur(title());
    await expectFolded();
  });
});
