import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FocusSunArc, focusHourProgress } from "@/components/FocusSunArc";
import { FocusNeonTrack } from "@/components/FocusNeonTrack";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  document.head.querySelectorAll("style[data-globals]").forEach((s) => s.remove());
});

describe("focusHourProgress (the one progress source of both looks' Focus stage)", () => {
  it("runs 0 to 1 across each hour and counts the full hours", () => {
    expect(focusHourProgress(0)).toEqual({ hour: 0, fraction: 0, minutes: 0 });
    expect(focusHourProgress(1800)).toEqual({ hour: 0, fraction: 0.5, minutes: 30 });
    expect(focusHourProgress(3599).hour).toBe(0);
    expect(focusHourProgress(3600)).toEqual({ hour: 1, fraction: 0, minutes: 0 });
    expect(focusHourProgress(2 * 3600 + 900)).toEqual({ hour: 2, fraction: 0.25, minutes: 15 });
  });

  it("drops partial seconds and treats negative or non-finite input as the start", () => {
    expect(focusHourProgress(900.9)).toEqual({ hour: 0, fraction: 0.25, minutes: 15 });
    for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(focusHourProgress(bad), String(bad)).toEqual({ hour: 0, fraction: 0, minutes: 0 });
    }
  });
});

const track = () => screen.getByTestId("focus-neon-track");
const fill = () => screen.getByTestId("focus-neon-track-fill");
const head = () => screen.getByTestId("focus-neon-track-head");

describe("FocusNeonTrack", () => {
  it("is decoration hidden from assistive tech", () => {
    render(<FocusNeonTrack elapsedSeconds={1800} running />);
    expect(track()).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("lights the track and moves the head to the share of the hour elapsed", () => {
    render(<FocusNeonTrack elapsedSeconds={45 * 60} running />);
    expect(fill().style.transform).toBe("scaleX(0.75)");
    expect(head().style.transform).toBe("translateX(75%)");
    expect(track()).toHaveTextContent("0h1h");
  });

  it("starts the next hour from the left once an hour is logged", () => {
    render(<FocusNeonTrack elapsedSeconds={3600 + 6 * 60} running />);
    expect(fill().style.transform).toBe("scaleX(0.1)");
    expect(head().style.transform).toBe("translateX(10%)");
    expect(track()).toHaveTextContent("1h2h");
  });

  it("matches the sun arc's position for the same elapsed time", () => {
    const elapsed = 3600 + 42 * 60;
    render(
      <>
        <FocusSunArc elapsedSeconds={elapsed} />
        <FocusNeonTrack elapsedSeconds={elapsed} running />
      </>
    );
    expect(screen.getByRole("img", { name: "Minute 42 of hour 2 on this task" })).toBeInTheDocument();
    expect(fill().style.transform).toBe(`scaleX(${(42 * 60) / 3600})`);
  });

  it("keeps the same boxes when paused and only dims the head", () => {
    const { container, rerender } = render(<FocusNeonTrack elapsedSeconds={600} running />);
    const runningShape = Array.from(container.querySelectorAll("*"), (el) =>
      el.className.toString().replace(/\bopacity-\d+\b/, "")
    );
    const headBar = head().firstElementChild as HTMLElement;
    expect(headBar).toHaveClass("opacity-100");

    rerender(<FocusNeonTrack elapsedSeconds={600} running={false} />);
    expect(track()).toHaveAttribute("data-running", "false");
    expect(headBar).toHaveClass("opacity-50");
    expect(
      Array.from(container.querySelectorAll("*"), (el) =>
        el.className.toString().replace(/\bopacity-\d+\b/, "")
      )
    ).toEqual(runningShape);
  });

  it("renders statically under reduced motion: its only transition is switched off there", () => {
    const { container } = render(<FocusNeonTrack elapsedSeconds={600} running />);
    const animated = Array.from(container.querySelectorAll("*")).filter((el) =>
      /\b(transition|animate)-/.test(el.className.toString())
    );
    expect(animated).toHaveLength(1);
    expect(animated[0]).toHaveClass("transition-opacity", "motion-reduce:transition-none");
    // Progress moves by transform alone (no width/left changes, so no layout).
    expect(fill().style.width).toBe("");
    expect(head().style.left).toBe("");
  });
});

describe("look CSS (globals.css)", () => {
  // jsdom applies selectors and `display` but not @media, so this checks the look switch only;
  // the short-screen rule is the geometry suite's.
  function loadGlobals() {
    const css = fs.readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    const style = document.createElement("style");
    style.dataset.globals = "";
    style.textContent = css.replace(/@tailwind[^;]*;/g, "");
    document.head.appendChild(style);
  }

  function displayFigureFace(el: Element): string {
    for (const sheet of Array.from(document.styleSheets)) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule instanceof CSSStyleRule && rule.selectorText.includes(".display-figure") && el.matches(rule.selectorText)) {
          return rule.style.getPropertyValue("font-family");
        }
      }
    }
    return "";
  }

  function stage() {
    render(
      <>
        <FocusSunArc elapsedSeconds={600} />
        <FocusNeonTrack elapsedSeconds={600} running />
        <span data-testid="figure" className="display-figure">
          41
        </span>
      </>
    );
    return {
      arc: getComputedStyle(screen.getByTestId("focus-sun-arc")).display,
      track: getComputedStyle(track()).display,
      figure: getComputedStyle(screen.getByTestId("figure")),
      // The face the matching rule declares, or "" when no rule matches.
      figureFace: displayFigureFace(screen.getByTestId("figure")),
    };
  }

  it("shows Neon's track, not the sun arc, with no look set or in Neon", () => {
    loadGlobals();
    for (const look of [undefined, "neon"] as const) {
      if (look) document.documentElement.dataset.theme = look;
      const shown = stage();
      expect(shown.track, String(look)).toBe("block");
      expect(shown.arc, String(look)).toBe("none");
      // Space Grotesk's flagged 1 gives way to the numeric face (JetBrains Mono), drawn in.
      // (jsdom resolves the tracking token but not next/font's face variables.)
      expect(shown.figureFace, String(look)).toBe("var(--font-numeric)");
      expect(shown.figure.letterSpacing, String(look)).toBe("-0.64px");
      cleanup();
    }
  });

  it("shows the sun arc, not the track, in Dawn, and leaves Dawn's figures alone", () => {
    loadGlobals();
    document.documentElement.dataset.theme = "dawn";
    const shown = stage();
    expect(shown.arc).toBe("block");
    expect(shown.track).toBe("none");
    expect(shown.figureFace).toBe("");
    expect(shown.figure.letterSpacing).toBe("normal");
  });
});
