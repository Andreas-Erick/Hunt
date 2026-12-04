// RollingNumber: a changing figure rolls its characters (transform + opacity
// only), never on first mount or under reduced motion, and assistive tech
// reads the plain value.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { RollingNumber, ROLL_MS } from "@/components/RollingNumber";
import { CommandCenterView } from "@/components/CommandCenterView";
import { db } from "@/lib/db";
import { toLocalDateKey } from "@/lib/dateUtils";

type Frames = Keyframe[];
let calls: Array<{ frames: Frames; options: KeyframeAnimationOptions | number | undefined }>;
let finishers: Array<() => void>;

function stubAnimate() {
  calls = [];
  finishers = [];
  Element.prototype.animate = function (frames: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) {
    calls.push({ frames: frames as Frames, options });
    const animation = { cancel: vi.fn(), onfinish: null as null | (() => void) };
    finishers.push(() => animation.onfinish?.());
    return animation as unknown as Animation;
  };
}

function stubReducedMotion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const outgoing = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-rolling-out="true"]'));

describe("RollingNumber", () => {
  const originalMatchMedia = window.matchMedia;
  beforeEach(() => {
    stubAnimate();
    stubReducedMotion(false);
  });
  afterEach(() => {
    cleanup();
    delete (Element.prototype as { animate?: unknown }).animate;
    window.matchMedia = originalMatchMedia;
  });

  it("shows the value with tabular figures and no animation on first mount", () => {
    const { container } = render(<RollingNumber value="2.6h" />);
    expect(screen.getByText("2.6h")).toHaveClass("sr-only");
    expect(container.firstElementChild).toHaveClass("tabular-nums");
    expect(outgoing(container)).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it("rolls only the characters that changed, with transform and opacity, in about 300ms", () => {
    const { container, rerender } = render(<RollingNumber value="2.6h" />);
    rerender(<RollingNumber value="2.7h" />);

    // The new value is what assistive tech reads; the rolling layers are hidden.
    expect(screen.getByText("2.7h")).toHaveClass("sr-only");
    const out = outgoing(container);
    expect(out.map((el) => el.textContent)).toEqual(["6"]);
    expect(out[0].closest('[aria-hidden="true"]')).not.toBeNull();

    expect(calls).toHaveLength(2);
    for (const { frames, options } of calls) {
      for (const frame of frames) {
        expect(Object.keys(frame).sort()).toEqual(["opacity", "transform"]);
      }
      expect((options as KeyframeAnimationOptions).duration).toBe(ROLL_MS);
    }

    // When the roll ends, the old character leaves the DOM.
    act(() => finishers.forEach((finish) => finish()));
    expect(outgoing(container)).toHaveLength(0);
  });

  it("keeps each character's cell, so the old and new digit share one box while rolling", () => {
    const { container, rerender } = render(<RollingNumber value="19h" />);
    rerender(<RollingNumber value="18h" />);
    const [out] = outgoing(container);
    const cell = out.parentElement as HTMLElement;
    expect(cell).toHaveClass("inline-grid");
    for (const layer of Array.from(cell.children)) {
      expect(layer).toHaveClass("col-start-1", "row-start-1");
    }
  });

  it("under reduced motion shows the new value at once", () => {
    stubReducedMotion(true);
    const { container, rerender } = render(<RollingNumber value="2.6h" />);
    rerender(<RollingNumber value="3.1h" />);
    expect(screen.getByText("3.1h")).toHaveClass("sr-only");
    expect(outgoing(container)).toHaveLength(0);
    expect(calls).toHaveLength(0);
    const visual = container.querySelector('[aria-hidden="true"]');
    expect(visual?.textContent).toBe("3.1h");
  });

  it("marks only a point or colon cell, so .display-figure can draw it in", () => {
    const { container } = render(<RollingNumber value="12.8h" />);
    const marked = Array.from(container.querySelectorAll("[data-fig-sep]")).map((el) => el.textContent);
    expect(marked).toEqual(["."]);
  });

  it("visualOnly leaves the accessible text to the caller", () => {
    const { container } = render(<RollingNumber value="12.8h" visualOnly />);
    expect(container.querySelector(".sr-only")).toBeNull();
    expect(container.firstElementChild?.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Home's hour figures roll", () => {
  afterEach(async () => {
    cleanup();
    await Promise.all([db.quests.clear(), db.timeLogs.clear(), db.tasks.clear()]);
  });

  it("today's hours and the week's hours are RollingNumbers, read once by assistive tech", async () => {
    const now = Date.now();
    await db.quests.add({
      id: "q-0", slotIndex: 0, code: "Q", title: "Launch", description: "", accentColor: "cyan",
      targetWeeklyHours: 19, archived: false, createdAt: 1, updatedAt: 1,
    });
    await db.timeLogs.add({
      id: "log-1", taskId: "t", taskTitleSnapshot: "Session", questId: "q-0", questCodeSnapshot: "Q",
      accentColorSnapshot: "cyan", startTime: now - 5400_000, endTime: now, durationSeconds: 5400,
      dateKey: toLocalDateKey(now),
    });
    const { container } = render(<CommandCenterView />);
    expect(await screen.findByText("1.5h / 19h this week")).toHaveClass("sr-only");

    const today = screen.getByText("1.5h", { selector: ".sr-only" });
    expect(today.closest("[data-rolling-number]")).toHaveAttribute("data-rolling-number", "1.5h");
    const figures = Array.from(container.querySelectorAll("[data-rolling-number]"));
    expect(figures.map((f) => f.getAttribute("data-rolling-number"))).toEqual(["1.5h", "1.5h"]);
    // The week figure sits inside an aria-hidden copy of the sentence.
    expect(figures[1].closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
