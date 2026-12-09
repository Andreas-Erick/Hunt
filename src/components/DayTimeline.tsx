"use client";

import React from "react";
import { CalendarClock, ChartPie } from "lucide-react";
import { readHomeDayView, saveHomeDayView, type HomeDayView } from "@/lib/homeDayView";
import { DayDial } from "./DayDial";
import { StableSlot } from "./StableSlot";
import { accentColor, accentStyle } from "@/lib/questAccents";
import type { Quest, Task, TimeLog } from "@/lib/domainTypes";
import { buildTimelineScale, layoutTimelineBlocks } from "@/lib/reviewAnalytics";

const HOUR_HEIGHT_PX = 52;
/** A folded run of empty hours ("13:00–17:00"). */
const GAP_HEIGHT_PX = 32;
/** Shortest drawn block (px): a short session still shows its title. */
const MIN_BLOCK_PX = 34;
const MIN_LIVE_BLOCK_PX = 36;
/** An hour label this close to the now line hides behind the now label. */
const NOW_LABEL_CLEARANCE_PX = 14;

/** "09:05" from a time. */
function clock(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
/** "09:00" from an hour of the day. */
function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

interface DayTimelineProps {
  /** Logs of the rolling quest week (undefined while loading); today's are drawn. */
  weekLogs: TimeLog[] | undefined;
  todayKey: string;
  /** The task that owns the focus session, if any. */
  activeTask: Task | undefined;
  isRunning: boolean;
  sessionStartedAt: number | null;
  /** Seconds of the running session so far. */
  liveSeconds: number;
  /** Current time (drives the "now" line). */
  nowMs: number;
  questMap: Map<string, Quest>;
}

/**
 * Home's right column: today's logged sessions and the running one on an
 * hourly grid (default 08:00–22:00, widened for early or late sessions).
 * Runs of three or more empty hours away from now fold into one short band,
 * and the now line carries the current time.
 */
export function DayTimeline({
  weekLogs,
  todayKey,
  activeTask,
  isRunning,
  sessionStartedAt,
  liveSeconds,
  nowMs,
  questMap,
}: DayTimelineProps) {
  // Read on first render: Home only renders on the client (the page waits for boot), and
  // reading it in an effect painted the timeline for a frame before a saved dial.
  const [dayView, setDayView] = React.useState<HomeDayView>(readHomeDayView);
  const switchDayView = () => {
    const next: HomeDayView = dayView === "dial" ? "timeline" : "dial";
    setDayView(next);
    saveHomeDayView(next);
  };
  const showDial = dayView === "dial";

  const todayLogs = React.useMemo(() => {
    return (weekLogs ?? [])
      .filter((l) => l.dateKey === todayKey)
      .sort((a, b) => a.startTime - b.startTime);
  }, [weekLogs, todayKey]);

  const timelineLayout = React.useMemo(() => {
    const items = todayLogs.map((l) => ({
      id: l.id,
      startTime: l.startTime,
      durationSeconds: l.durationSeconds,
    }));
    if (activeTask && isRunning && sessionStartedAt) {
      items.push({
        id: "__live_running__",
        startTime: sessionStartedAt,
        durationSeconds: Math.max(60, liveSeconds),
      });
    }
    return layoutTimelineBlocks(items, 8, 22);
  }, [todayLogs, activeTask, isRunning, sessionStartedAt, liveSeconds]);

  const TIMELINE_START_HOUR = timelineLayout.windowStartHour;
  const TIMELINE_END_HOUR = timelineLayout.windowEndHour;

  // Nothing logged and nothing running: below lg the timeline stacks under the
  // task lists, where 15 empty hour rows would only add a screen of scrolling;
  // the header's "0 sessions logged" says it all. On lg+ it is the side column.
  // Still loading counts as empty, so below lg the grid never shows and then collapses.
  const isEmptyDay =
    todayLogs.length === 0 && !(activeTask && isRunning && sessionStartedAt);

  const currentHourFloat = React.useMemo(() => {
    const d = new Date(nowMs);
    return d.getHours() + d.getMinutes() / 60;
  }, [nowMs]);
  const nowLabel = clock(new Date(nowMs));

  const hasLiveBlock = Boolean(activeTask && isRunning && sessionStartedAt);
  const scale = React.useMemo(() => {
    // Each block's drawn extent (it is at least MIN_BLOCK_PX tall) stays unfolded.
    const minHours = MIN_LIVE_BLOCK_PX / HOUR_HEIGHT_PX;
    const busy = Array.from(timelineLayout.placements.values()).map((p) => ({
      startHour: p.startHour,
      endHour: Math.max(
        p.endHour,
        p.startHour + minHours,
        p.id === "__live_running__" ? p.startHour + liveSeconds / 3600 : 0
      ),
    }));
    return buildTimelineScale({
      windowStartHour: TIMELINE_START_HOUR,
      windowEndHour: TIMELINE_END_HOUR,
      busy,
      nowHour: currentHourFloat,
      hourPx: HOUR_HEIGHT_PX,
      gapPx: GAP_HEIGHT_PX,
    });
  }, [timelineLayout, TIMELINE_START_HOUR, TIMELINE_END_HOUR, currentHourFloat, liveSeconds]);

  const nowVisible =
    currentHourFloat >= TIMELINE_START_HOUR && currentHourFloat <= TIMELINE_END_HOUR;
  const nowPx = scale.toPx(currentHourFloat);
  const nearNow = (px: number) =>
    nowVisible && Math.abs(px - nowPx) < NOW_LABEL_CLEARANCE_PX;

  return (
    <div className="min-w-0 lg:col-span-5">
      <div className={`flex min-h-8 coarse:min-h-11 items-center justify-between ${isEmptyDay ? "lg:mb-6" : "mb-6"}`}>
        <span className="text-sm font-semibold text-hud-muted">
          {showDial ? "Today's dial" : "Today's timeline"}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-hud-muted">
            {weekLogs === undefined
              ? "–"
              : `${todayLogs.length} session${todayLogs.length === 1 ? "" : "s"}`}{" "}
            logged
          </span>
          <button
            type="button"
            onClick={switchDayView}
            aria-pressed={showDial}
            aria-label={showDial ? "View timeline" : "View day dial"}
            title={showDial ? "View timeline" : "View day dial"}
            data-testid="day-view-switch"
            className="inline-flex min-h-8 coarse:min-h-11 coarse:min-w-11 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 text-xs text-neutral-300 transition-colors duration-150 ease-out hover:border-white/20 hover:text-white active:opacity-80"
          >
            {showDial ? (
              <CalendarClock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            ) : (
              <ChartPie className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            )}
            {/* Both labels share one cell, so toggling never resizes the button. */}
            <StableSlot
              className="hidden xl:inline-grid"
              active={showDial ? "timeline" : "dial"}
              states={{ timeline: "Timeline", dial: "Day dial" }}
            />
          </button>
        </div>
      </div>

      {showDial && (
        <div
          className={`rounded-2xl border border-white/[0.08] bg-surface shadow-card-rim p-5 sm:p-7 ${isEmptyDay ? "hidden lg:block" : ""}`}
        >
          <DayDial
            logs={todayLogs}
            live={
              activeTask && isRunning && sessionStartedAt
                ? {
                    startedAt: sessionStartedAt,
                    seconds: liveSeconds,
                    cssVar: accentStyle(
                      (activeTask.questId ? questMap.get(activeTask.questId)?.accentColor : undefined) ?? "slate"
                    ).cssVar,
                    title: activeTask.title,
                  }
                : null
            }
            nowMs={nowMs}
          />
        </div>
      )}

      <div
        data-testid="day-timeline-grid"
        className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface shadow-card-rim p-5 ${isEmptyDay ? "hidden lg:block" : ""} ${showDial ? "!hidden" : ""}`}
      >
        <div
          className="relative"
          style={{ height: `${scale.heightPx}px` }}
        >
          {/* Hour lines; a folded run of empty hours is one short band. An hour
              straight after a band keeps its line but not its label: the band
              already names that hour as its end. */}
          {scale.rows.map((row, i) =>
            row.kind === "hour" ? (
              <div
                key={`h${row.hour}`}
                data-testid="timeline-hour"
                style={{ top: `${row.topPx}px` }}
                className="absolute left-0 right-0 flex items-start"
              >
                <span
                  className={`w-12 -translate-y-2 font-mono text-xs tabular-nums text-hud-muted ${
                    nearNow(row.topPx) || scale.rows[i - 1]?.kind === "gap" ? "invisible" : ""
                  }`}
                >
                  {hourLabel(row.hour)}
                </span>
                <div className="flex-1 border-t border-white/[0.05]" />
              </div>
            ) : (
              <div
                key={`g${row.startHour}`}
                data-testid="timeline-gap"
                style={{ top: `${row.topPx}px`, height: `${row.heightPx}px` }}
                className="absolute left-0 right-0 flex items-center"
              >
                <div className="absolute left-12 right-0 top-0 border-t border-white/[0.05]" />
                <span className="font-mono text-xs tabular-nums text-hud-muted">
                  <span className="sr-only">No sessions </span>
                  {hourLabel(row.startHour)}–{hourLabel(row.endHour)}
                </span>
                <div className="ml-3 flex-1 border-t border-dashed border-white/[0.06]" />
              </div>
            )
          )}
          {/* The window's closing hour (a closing band already names it). */}
          <div
            style={{ top: `${scale.heightPx}px` }}
            className="absolute left-0 right-0 flex items-start"
          >
            <span
              className={`w-12 -translate-y-2 font-mono text-xs tabular-nums text-hud-muted ${
                nearNow(scale.heightPx) ||
                scale.rows[scale.rows.length - 1]?.kind === "gap"
                  ? "invisible"
                  : ""
              }`}
            >
              {hourLabel(TIMELINE_END_HOUR)}
            </span>
            <div className="flex-1 border-t border-white/[0.05]" />
          </div>

          {/* Logged Session Blocks (non-overlapping multi-lane layout) */}
          {todayLogs.map((log) => {
            const startD = new Date(log.startTime);
            const endD = new Date(log.endTime);
            const placement = timelineLayout.placements.get(log.id);
            const startHr =
              placement?.startHour ??
              startD.getHours() + startD.getMinutes() / 60;
            const durationHr = Math.max(0.35, log.durationSeconds / 3600);

            const clampedStart = Math.max(
              TIMELINE_START_HOUR,
              Math.min(TIMELINE_END_HOUR - 0.4, startHr)
            );
            const topPx = scale.toPx(clampedStart);
            const heightPx = Math.max(
              MIN_BLOCK_PX,
              scale.toPx(Math.min(TIMELINE_END_HOUR, clampedStart + durationHr)) - topPx
            );

            const colIndex = placement?.colIndex ?? 0;
            const totalCols = placement?.totalCols ?? 1;
            const leftExpr = `calc(3.5rem + (100% - 3.75rem) * ${colIndex} / ${totalCols})`;
            const widthExpr = `calc((100% - 3.75rem) / ${totalCols} - ${
              totalCols > 1 ? 4 : 0
            }px)`;

            const style = accentStyle(log.accentColorSnapshot);
            const startStr = clock(startD);
            const endStr = clock(endD);

            return (
              <div
                key={log.id}
                data-testid="timeline-block"
                data-col-index={colIndex}
                data-total-cols={totalCols}
                title={`${log.taskTitleSnapshot} (${startStr} – ${endStr})`}
                style={{
                  top: `${topPx}px`,
                  height: `${heightPx}px`,
                  left: leftExpr,
                  width: widthExpr,
                  ["--q" as string]: `var(${style.cssVar})`,
                }}
                className="timeline-block absolute overflow-hidden rounded-xl border px-3 py-2"
              >
                <div
                  className="bottom-0 left-0 top-0 w-1 absolute"
                  style={{ backgroundColor: accentColor(style) }}
                />
                {/* Two title lines once the block also fits its time row
                    (py-2 + 2 x 16px + ~17px time row); touch has no tooltip. */}
                <div
                  className={`break-words text-xs font-medium text-white ${
                    heightPx >= 68 ? "line-clamp-2" : "truncate"
                  }`}
                >
                  {log.taskTitleSnapshot}
                </div>
                {heightPx >= 46 && (
                  <div className="mt-0.5 truncate font-mono text-xs tabular-nums text-neutral-400">
                    {startStr} – {endStr}
                  </div>
                )}
              </div>
            );
          })}

          {/* Currently Running Session Live Block */}
          {activeTask && hasLiveBlock && sessionStartedAt && (
            (() => {
              const startD = new Date(sessionStartedAt);
              const placement =
                timelineLayout.placements.get("__live_running__");
              const startHr =
                placement?.startHour ??
                startD.getHours() + startD.getMinutes() / 60;
              const clampedStart = Math.max(
                TIMELINE_START_HOUR,
                Math.min(TIMELINE_END_HOUR - 0.4, startHr)
              );
              const topPx = scale.toPx(clampedStart);
              const heightPx = Math.max(
                MIN_LIVE_BLOCK_PX,
                scale.toPx(Math.min(TIMELINE_END_HOUR, clampedStart + liveSeconds / 3600)) - topPx
              );
              const colIndex = placement?.colIndex ?? 0;
              const totalCols = placement?.totalCols ?? 1;
              const leftExpr = `calc(3.5rem + (100% - 3.75rem) * ${colIndex} / ${totalCols})`;
              const widthExpr = `calc((100% - 3.75rem) / ${totalCols} - ${
                totalCols > 1 ? 4 : 0
              }px)`;
              const q = activeTask.questId
                ? questMap.get(activeTask.questId)
                : undefined;
              const style = accentStyle(q?.accentColor ?? "cyan");

              return (
                <div
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    left: leftExpr,
                    width: widthExpr,
                    backgroundColor: accentColor(style, 0.1),
                    borderColor: accentColor(style, 0.5),
                  }}
                  className="absolute overflow-hidden rounded-xl border px-3 py-2"
                >
                  <div className="truncate text-xs font-medium text-white">
                    {activeTask.title}
                  </div>
                </div>
              );
            })()
          )}

          {/* Now line, labelled with the current time */}
          {nowVisible && (
            <div
              data-testid="timeline-now"
              style={{ top: `${nowPx}px` }}
              className="pointer-events-none absolute left-0 right-0 flex -translate-y-1/2 items-center"
            >
              <span className="w-12 font-mono text-xs font-semibold tabular-nums text-now">
                <span className="sr-only">Now </span>
                {nowLabel}
              </span>
              <span className="h-2.5 w-2.5 shrink-0 -translate-x-1 rounded-full bg-now shadow-dot-now" />
              <div className="h-[1.5px] flex-1 bg-now/80" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
