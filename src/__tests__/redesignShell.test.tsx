// The redesign's shell choices: the four looks in the look menu, docking the
// view tabs as a side rail on desktop, and Home's day dial.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { hudAudio } from "@/lib/hudAudio";
import { LOOK_STORAGE_KEY } from "@/lib/lookPreference";
import {
  NAV_PLACEMENT_KEY,
  getNavPlacement,
  resetNavPlacementForTests,
  setNavPlacement,
} from "@/lib/navPlacement";
import { HOME_DAY_VIEW_KEY } from "@/lib/homeDayView";
import { toLocalDateKey } from "@/lib/dateUtils";
import type { TimeLog } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { TopTelemetryBar } from "@/components/TopTelemetryBar";
import { SideRail } from "@/components/SideRail";
import { DayTimeline } from "@/components/DayTimeline";
import { DayDial, arcPath } from "@/components/DayDial";
import { resetStoreAroundEachTest } from "./helpers/storeFixtures";

resetStoreAroundEachTest();

/** A desktop window with a mouse (the rail's media query) or a phone. */
function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as unknown as Response)
  );
  hudAudio.muted = true;
  resetNavPlacementForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

describe("look menu", () => {
  it("offers all four looks, marks the current one, and applies and remembers a pick", () => {
    render(<TopTelemetryBar />);
    const trigger = screen.getByTestId("look-switch");
    expect(trigger).toHaveAttribute("aria-label", "Look: Ember. Choose a look");

    fireEvent.click(trigger);
    const menu = screen.getByRole("listbox", { name: "Looks" });
    const options = within(menu).getAllByRole("option");
    expect(options.map((o) => o.getAttribute("data-look"))).toEqual(["ember", "neon", "dawn", "journal"]);
    expect(within(menu).getByRole("option", { selected: true })).toHaveAttribute("data-look", "ember");

    fireEvent.click(options[3]);
    expect(document.documentElement.dataset.theme).toBe("journal");
    expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe("journal");
    expect(screen.queryByRole("listbox", { name: "Looks" })).toBeNull();
    expect(trigger).toHaveAttribute("aria-label", "Look: Journal. Choose a look");
  });

  it("closes on Escape and gives focus back to the trigger", () => {
    render(<TopTelemetryBar />);
    const trigger = screen.getByTestId("look-switch");
    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "Looks" })).toBeNull();
    expect(trigger).toHaveFocus();
  });
});

describe("side rail (desktop)", () => {
  it("phones and narrow windows never get the grip, so the tabs stay on top", () => {
    stubMatchMedia(false);
    render(<TopTelemetryBar />);
    expect(screen.queryByTestId("nav-grip")).toBeNull();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
  });

  it("the grip docks the tabs on the left (a click as well as a drag), and the top bar drops its tabs", () => {
    stubMatchMedia(true);
    render(<TopTelemetryBar />);
    const grip = screen.getByTestId("nav-grip");
    expect(grip).toHaveAttribute("draggable", "true");

    fireEvent.click(grip);
    expect(getNavPlacement()).toBe("rail");
    expect(localStorage.getItem(NAV_PLACEMENT_KEY)).toBe("rail");
    expect(screen.queryByRole("button", { name: "Home" })).toBeNull();
  });

  it("the rail lists every view, marks the current one, and moves the tabs back to the top", () => {
    stubMatchMedia(true);
    act(() => setNavPlacement("rail"));
    useCommandStore.setState({ activeView: "habits" });
    render(<SideRail />);
    const rail = screen.getByRole("navigation", { name: "Views" });
    for (const label of ["Home", "Plan", "Focus", "Quests", "Habits", "Lists", "Review", "Guide"]) {
      expect(within(rail).getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(within(rail).getByRole("button", { name: "Habits" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(within(rail).getByRole("button", { name: "Plan" }));
    expect(useCommandStore.getState().activeView).toBe("plan");

    fireEvent.click(screen.getByTestId("rail-to-top"));
    expect(getNavPlacement()).toBe("top");
  });

  it("the command palette docks and undocks the tabs for keyboard users", () => {
    stubMatchMedia(true);
    render(<TopTelemetryBar />);
    fireEvent.keyDown(window, { key: "k", code: "KeyK", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "Search commands and tasks" });
    fireEvent.change(input, { target: { value: "dock tabs" } });
    const id = input.getAttribute("aria-activedescendant");
    expect(id && document.getElementById(id)?.textContent).toContain("Dock tabs on the left");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(getNavPlacement()).toBe("rail");
  });
});

describe("day dial", () => {
  const at = (h: number, m = 0) => new Date(2026, 4, 11, h, m).getTime();
  const todayKey = toLocalDateKey(at(12));
  const log = (id: string, startH: number, minutes: number): TimeLog => ({
    id,
    taskId: "t",
    taskTitleSnapshot: `Session ${id}`,
    questId: "q",
    questCodeSnapshot: "Q",
    accentColorSnapshot: "cyan",
    startTime: at(startH),
    endTime: at(startH) + minutes * 60_000,
    durationSeconds: minutes * 60,
    dateKey: todayKey,
  });

  it("puts midnight at the top and 06:00 at the right", () => {
    // Centre 200, radius 160: 00:00 is (200, 40), 06:00 is (360, 200).
    expect(arcPath(0, 6)).toBe("M 200.00 40.00 A 160 160 0 0 1 360.00 200.00");
  });

  it("draws one arc per session plus the running one, and totals them in the centre", () => {
    render(
      <DayDial
        logs={[log("a", 9, 60), log("b", 13, 30)]}
        live={{ startedAt: at(15), seconds: 1800, cssVar: "--q-cyan", title: "Live task" }}
        nowMs={at(15, 30)}
      />
    );
    expect(screen.getAllByTestId("day-dial-arc")).toHaveLength(2);
    expect(screen.getByTestId("day-dial-live")).toBeInTheDocument();
    expect(screen.getByText("2.0h")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /3 sessions, 2\.0h in all\. Now 15:30/ })).toBeInTheDocument();
  });

  it("Home switches between the timeline and the dial, and remembers the choice", () => {
    const props = {
      weekLogs: [log("a", 9, 60)],
      todayKey,
      activeTask: undefined,
      isRunning: false,
      sessionStartedAt: null,
      liveSeconds: 0,
      nowMs: at(14),
      questMap: new Map(),
    };
    const { unmount } = render(<DayTimeline {...props} />);
    expect(screen.queryByTestId("day-dial")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "View day dial" }));
    expect(screen.getByTestId("day-dial")).toBeInTheDocument();
    expect(screen.getByText("Today's dial")).toBeInTheDocument();
    expect(localStorage.getItem(HOME_DAY_VIEW_KEY)).toBe("dial");
    unmount();

    render(<DayTimeline {...props} />);
    expect(screen.getByTestId("day-dial")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View timeline" }));
    expect(screen.queryByTestId("day-dial")).toBeNull();
    expect(localStorage.getItem(HOME_DAY_VIEW_KEY)).toBe("timeline");
  });
});
