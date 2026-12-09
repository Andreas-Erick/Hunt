// The Ctrl/Cmd+K command palette in the top bar: opening, keyboard navigation, running
// commands, focus return, and staying shut in Focus and over other dialogs.
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import type { Task } from "@/lib/domainTypes";
import { hudAudio } from "@/lib/hudAudio";
import { useCommandStore } from "@/store/useCommandStore";
import { TopTelemetryBar } from "@/components/TopTelemetryBar";
import { resetStoreAroundEachTest } from "./helpers/storeFixtures";

resetStoreAroundEachTest();

const realInitializeFocus = useCommandStore.getState().initializeFocus;
const scrollIntoView = vi.fn();

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as unknown as Response)
  );
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
  hudAudio.muted = false;
  document.documentElement.dataset.theme = "neon";
});

afterEach(() => {
  useCommandStore.setState({ initializeFocus: realInitializeFocus, discardGuard: null });
  vi.unstubAllGlobals();
});

function makeTask(id: string, title: string, rank: number, extra: Partial<Task> = {}): Task {
  return {
    id,
    title,
    notes: "",
    questId: null,
    status: "queued",
    rank,
    accumulatedSeconds: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...extra,
  };
}

const pressCtrlK = (init: Partial<KeyboardEventInit> = { ctrlKey: true }) =>
  fireEvent.keyDown(document.activeElement ?? window, { key: "k", code: "KeyK", ...init });

const palette = () => screen.queryByRole("dialog", { name: "Command palette" });
const input = () => screen.getByRole("combobox", { name: "Search commands and tasks" });
const options = () => within(screen.getByRole("listbox")).getAllByRole("option");
const activeOption = () => {
  const id = input().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id) : null;
};

describe("command palette", () => {
  it("opens on Ctrl+K and Cmd+K with the search field focused, and Ctrl+K again closes it", () => {
    render(<TopTelemetryBar />);
    expect(palette()).toBeNull();

    pressCtrlK();
    expect(palette()).not.toBeNull();
    expect(document.activeElement).toBe(input());
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(input().getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);

    pressCtrlK();
    expect(palette()).toBeNull();

    pressCtrlK({ metaKey: true });
    expect(palette()).not.toBeNull();
  });

  it("opens with Ctrl+K while typing in another field, but plain K there types", () => {
    render(
      <>
        <input aria-label="Other field" />
        <TopTelemetryBar />
      </>
    );
    const other = screen.getByRole("textbox", { name: "Other field" });
    other.focus();
    fireEvent.keyDown(other, { key: "k", code: "KeyK" });
    expect(palette()).toBeNull();
    const event = fireEvent.keyDown(other, { key: "k", code: "KeyK", ctrlKey: true });
    expect(event).toBe(false); // default prevented: the browser's own Ctrl+K does not run
    expect(palette()).not.toBeNull();
  });

  it("has a labelled top-bar button that opens it and gets focus back on Escape", () => {
    render(<TopTelemetryBar />);
    const trigger = screen.getByRole("button", { name: "Search commands" });
    expect(trigger.getAttribute("aria-keyshortcuts")).toBe("Control+K Meta+K");
    expect(trigger.getAttribute("title")).toContain("Ctrl+K");

    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(input());

    fireEvent.keyDown(input(), { key: "Escape" });
    expect(palette()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes from its close button and the backdrop", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.click(screen.getByRole("button", { name: "Close command palette" }));
    expect(palette()).toBeNull();

    pressCtrlK();
    const backdrop = palette()!;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(palette()).toBeNull();
  });

  it("moves the active option with ArrowDown / ArrowUp (wrapping), Home and End, scrolling it into view", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    const all = options();
    expect(all.map((o) => o.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("Home"), expect.stringContaining("Guide")])
    );
    expect(activeOption()).toBe(all[0]);
    expect(all[0].getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(activeOption()).toBe(options()[1]);
    expect(options()[1].getAttribute("aria-selected")).toBe("true");
    expect(options()[0].getAttribute("aria-selected")).toBe("false");
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });

    fireEvent.keyDown(input(), { key: "ArrowUp" });
    fireEvent.keyDown(input(), { key: "ArrowUp" });
    expect(activeOption()).toBe(options()[options().length - 1]);

    fireEvent.keyDown(input(), { key: "Home" });
    expect(activeOption()).toBe(options()[0]);
    fireEvent.keyDown(input(), { key: "End" });
    expect(activeOption()).toBe(options()[options().length - 1]);
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(activeOption()).toBe(options()[0]);
  });

  it("goes to the view the query finds on Enter, and closes", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "hab" } });
    expect(activeOption()?.textContent).toContain("Habits");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(useCommandStore.getState().activeView).toBe("habits");
    expect(palette()).toBeNull();
  });

  it("runs a clicked option", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    const review = options().find((o) => o.textContent?.startsWith("Review"))!;
    fireEvent.click(review);
    expect(useCommandStore.getState().activeView).toBe("telemetry");
    expect(palette()).toBeNull();
  });

  it("starts focus on an open task found by its title, never on a finished one", async () => {
    await db.tasks.bulkAdd([
      makeTask("t-draft", "Draft the grant letter", 1),
      makeTask("t-done", "Draft the old letter", 2, { status: "completed" }),
    ]);
    const initializeFocus = vi.fn(async () => undefined);
    useCommandStore.setState({ initializeFocus });
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "grant" } });
    await waitFor(() => expect(activeOption()?.textContent).toContain("Draft the grant letter"));
    expect(activeOption()?.textContent).toContain("Start focus");
    expect(options().some((o) => o.textContent?.includes("old letter"))).toBe(false);

    fireEvent.keyDown(input(), { key: "Enter" });
    expect(initializeFocus).toHaveBeenCalledWith("t-draft");
    expect(palette()).toBeNull();
  });

  it("keeps the view when its unsaved-edit guard declines starting focus", async () => {
    await db.tasks.add(makeTask("t-1", "Call the bank", 1));
    const initializeFocus = vi.fn(async () => undefined);
    useCommandStore.setState({ initializeFocus, discardGuard: () => false });
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "bank" } });
    await waitFor(() => expect(activeOption()?.textContent).toContain("Call the bank"));
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(initializeFocus).not.toHaveBeenCalled();
  });

  it("adds the typed text as a task from the last row, then shows Home", async () => {
    useCommandStore.setState({ activeView: "habits" });
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "  Buy stamps  " } });
    const rows = options();
    expect(rows[rows.length - 1].textContent).toContain("Add task “Buy stamps”");
    fireEvent.keyDown(input(), { key: "End" });
    await act(async () => {
      fireEvent.keyDown(input(), { key: "Enter" });
    });
    await waitFor(() => expect(useCommandStore.getState().activeView).toBe("command"));
    const tasks = await db.tasks.toArray();
    expect(tasks.map((t) => t.title)).toEqual(["Buy stamps"]);
    expect(palette()).toBeNull();
  });

  it("offers no add-task row before anything is typed", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    expect(options().some((o) => o.textContent?.includes("Add task"))).toBe(false);
  });

  it("switches the look and the sound, and the top bar's own buttons follow", () => {
    render(<TopTelemetryBar />);
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "dawn" } });
    expect(activeOption()?.textContent).toContain("Switch to Dawn look");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(document.documentElement.dataset.theme).toBe("dawn");
    expect(screen.getByTestId("look-switch").getAttribute("aria-label")).toBe(
      "Look: Dawn. Choose a look"
    );

    // The look you are on is not offered again; the other three are.
    pressCtrlK();
    fireEvent.change(input(), { target: { value: "look" } });
    const lookRows = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(lookRows.some((t) => t.includes("Switch to Dawn look"))).toBe(false);
    for (const name of ["Ember", "Neon", "Journal"]) {
      expect(lookRows.some((t) => t.includes(`Switch to ${name} look`))).toBe(true);
    }
    fireEvent.keyDown(input(), { key: "Escape" });

    pressCtrlK();
    fireEvent.change(input(), { target: { value: "mute" } });
    expect(activeOption()?.textContent).toContain("Turn sound off");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(hudAudio.muted).toBe(true);
    expect(screen.getByRole("button", { name: "Unmute interface audio" })).toBeTruthy();

    pressCtrlK();
    fireEvent.change(input(), { target: { value: "sound" } });
    expect(activeOption()?.textContent).toContain("Turn sound on");
  });

  it("stays shut in Focus, which hides the top bar to stay distraction-free", () => {
    useCommandStore.setState({ activeView: "focus" });
    render(<TopTelemetryBar />);
    const event = pressCtrlK();
    expect(event).toBe(true); // not prevented: the palette does not claim the key in Focus
    expect(palette()).toBeNull();

    act(() => useCommandStore.setState({ activeView: "command" }));
    pressCtrlK();
    expect(palette()).not.toBeNull();
  });

  it("does not open over another modal dialog", () => {
    render(
      <>
        <div role="dialog" aria-modal="true" aria-label="Other sheet" />
        <TopTelemetryBar />
      </>
    );
    pressCtrlK();
    expect(palette()).toBeNull();
  });

  it("removes its key listener when the top bar unmounts", () => {
    const view = render(<TopTelemetryBar />);
    view.unmount();
    const event = pressCtrlK();
    expect(event).toBe(true);
  });
});
