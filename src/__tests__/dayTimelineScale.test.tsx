// Home's day timeline: long runs of empty hours fold into one short band, and
// the now line carries the current time.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildTimelineScale } from "@/lib/dayTimelineLayout";
import { toLocalDateKey } from "@/lib/dateUtils";
import type { TimeLog } from "@/lib/domainTypes";
import { DayTimeline } from "@/components/DayTimeline";

const HOUR = 52;
const GAP = 32;

describe("buildTimelineScale", () => {
  const base = { windowStartHour: 8, windowEndHour: 22, hourPx: HOUR, gapPx: GAP };

  it("folds runs of three or more empty hours and keeps shorter runs at full height", () => {
    // Session 9:00–10:00, now 14:30 (13–15 stay open around it).
    const scale = buildTimelineScale({ ...base, busy: [{ startHour: 9, endHour: 10 }], nowHour: 14.5 });
    const shape = scale.rows.map((r) => (r.kind === "hour" ? r.hour : `${r.startHour}-${r.endHour}`));
    expect(shape).toEqual([8, 9, "10-13", 13, 14, 15, "16-22"]);
    expect(scale.heightPx).toBe(5 * HOUR + 2 * GAP);
  });

  it("puts sessions and now where an unfolded grid puts them within their hour", () => {
    const scale = buildTimelineScale({ ...base, busy: [{ startHour: 9.25, endHour: 9.75 }], nowHour: 14.5 });
    expect(scale.toPx(9.25)).toBe(HOUR + 0.25 * HOUR);
    expect(scale.toPx(9.75) - scale.toPx(9.25)).toBe(0.5 * HOUR);
    // 8, 9 full; 10–13 folded; 13 full; then half of 14.
    expect(scale.toPx(14.5)).toBe(2 * HOUR + GAP + HOUR + 0.5 * HOUR);
  });

  it("is continuous and never decreases across the window", () => {
    const scale = buildTimelineScale({ ...base, busy: [{ startHour: 17, endHour: 18.5 }], nowHour: 10.2 });
    let last = -1;
    for (let h = 8; h <= 22; h += 0.05) {
      const px = scale.toPx(h);
      expect(px).toBeGreaterThanOrEqual(last - 1e-9);
      last = px;
    }
    expect(scale.toPx(8)).toBe(0);
    expect(scale.toPx(22)).toBeCloseTo(scale.heightPx);
    // Clamped outside the window.
    expect(scale.toPx(3)).toBe(0);
    expect(scale.toPx(23.5)).toBeCloseTo(scale.heightPx);
  });

  it("keeps every hour when a full day is busy, and two empty hours stay unfolded", () => {
    const busy = [
      { startHour: 8, endHour: 12 },
      { startHour: 14, endHour: 22 },
    ];
    const scale = buildTimelineScale({ ...base, busy, nowHour: null });
    expect(scale.rows.every((r) => r.kind === "hour")).toBe(true);
    expect(scale.heightPx).toBe(14 * HOUR);
  });

  it("keeps a session that spans a folded run's edge open across every hour it touches", () => {
    const scale = buildTimelineScale({ ...base, busy: [{ startHour: 11.8, endHour: 13.2 }], nowHour: null });
    const kept = scale.rows.flatMap((r) => (r.kind === "hour" ? [r.hour] : []));
    expect(kept).toEqual(expect.arrayContaining([11, 12, 13]));
  });

  it("with nothing logged and now outside the window, the whole window is one band", () => {
    const scale = buildTimelineScale({ ...base, busy: [], nowHour: 2 });
    expect(scale.rows).toEqual([{ kind: "gap", startHour: 8, endHour: 22, topPx: 0, heightPx: GAP }]);
  });
});

describe("DayTimeline", () => {
  afterEach(cleanup);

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
  const renderAt = (nowMs: number, logs: TimeLog[]) =>
    render(
      <DayTimeline
        weekLogs={logs}
        todayKey={todayKey}
        activeTask={undefined}
        isRunning={false}
        sessionStartedAt={null}
        liveSeconds={0}
        nowMs={nowMs}
        questMap={new Map()}
      />
    );

  it("labels the now line with the current time in the now colour, with tabular figures", () => {
    renderAt(at(14, 37), [log("a", 9, 60)]);
    const now = screen.getByTestId("timeline-now");
    const label = screen.getByText("14:37");
    expect(now).toContainElement(label);
    expect(label).toHaveClass("text-now", "tabular-nums");
  });

  it("folds empty hours far from now into one compact row, and places sessions and now on the folded scale", () => {
    renderAt(at(14, 30), [log("a", 9, 60)]);
    const gaps = screen.getAllByTestId("timeline-gap").map((g) => g.textContent);
    expect(gaps).toEqual(["No sessions 10:00–13:00", "No sessions 16:00–22:00"]);
    // 08:00 and 09:00 rows are full height, so the 09:00 session starts one hour down.
    expect(screen.getByTestId("timeline-block").style.top).toBe(`${HOUR}px`);
    // 8, 9, folded 10–13, 13, then half of 14.
    expect(screen.getByTestId("timeline-now").style.top).toBe(`${2 * HOUR + GAP + HOUR + HOUR / 2}px`);
    // The grid is shorter than an unfolded 08:00–22:00 day.
    const grid = screen.getByTestId("day-timeline-grid").firstElementChild as HTMLElement;
    expect(grid.style.height).toBe(`${5 * HOUR + 2 * GAP}px`);
  });

  it("hides an hour label the now label would cover", () => {
    renderAt(at(14, 5), [log("a", 9, 60)]);
    const fourteen = screen
      .getAllByTestId("timeline-hour")
      .find((row) => row.textContent === "14:00");
    expect(fourteen?.firstElementChild).toHaveClass("invisible");
  });
});
