"use client";

import React from "react";
import type { Quest } from "@/lib/domainTypes";
import { accentStyle } from "@/lib/questAccents";
import {
  formatTelemetryDuration,
  type PeriodBucket,
  type ReviewChartMetric,
  type ReviewHorizon,
  type ReviewScope,
} from "@/lib/reviewAnalytics";
import { EmptyState } from "./ui";

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";

/** Other work and quests that no longer exist: neutral, so they never pass for a quest. */
const OTHER_FILL = "bg-q-slate";
const REMOVED_FILL = "bg-edge-2";
const REMOVED_ID = "__removed__";

interface Series {
  id: string;
  name: string;
  fill: string;
}

interface Segment extends Series {
  seconds: number;
}

const BUCKET_NOUN: Record<ReviewHorizon, string> = {
  day: "by time block",
  week: "per day",
  month: "by week",
  quarter: "per month",
  year: "per month",
};

const CURRENT_NOUN: Record<ReviewHorizon, string> = {
  day: "current block",
  week: "today",
  month: "this week",
  quarter: "this month",
  year: "this month",
};

const GRID_COLS: Record<Exclude<ReviewHorizon, "month">, string> = {
  day: "grid-cols-6 gap-3 sm:gap-5",
  week: "grid-cols-7 gap-1.5 sm:gap-5",
  quarter: "grid-cols-3 gap-5 sm:gap-8",
  year: "grid-cols-12 gap-1.5 sm:gap-2.5",
};

const hoursText = (seconds: number) =>
  formatTelemetryDuration(seconds, { zeroAs: "0h", compactLarge: true });

/** The bucket's full name for screen readers and the table ("Tue Dec 1", "Days 1–7"). */
function bucketName(bucket: PeriodBucket, horizon: ReviewHorizon): string {
  return horizon === "week" ? `${bucket.label} ${bucket.detailLabel}` : bucket.detailLabel;
}

/**
 * A bucket's hours split into stacked segments, bottom up: quests in `questOrder`,
 * then quests no longer in the list, then Other work (only counted under All Quests).
 */
function segmentsFor(
  bucket: PeriodBucket,
  scope: ReviewScope,
  series: ReadonlyMap<string, Series>,
  questOrder: readonly string[]
): Segment[] {
  if (scope === "OTHER") {
    return bucket.seconds > 0
      ? [{ id: "OTHER", name: "Other", fill: OTHER_FILL, seconds: bucket.seconds }]
      : [];
  }
  const out: Segment[] = [];
  for (const id of questOrder) {
    const seconds = bucket.questSeconds[id] ?? 0;
    const s = series.get(id);
    if (seconds > 0 && s) out.push({ ...s, seconds });
  }
  const removed = Object.entries(bucket.questSeconds)
    .filter(([id]) => !series.has(id))
    .reduce((sum, [, sec]) => sum + sec, 0);
  if (removed > 0) out.push({ id: REMOVED_ID, name: "Removed quests", fill: REMOVED_FILL, seconds: removed });
  if (scope === "ALL" && bucket.otherSeconds > 0) {
    out.push({ id: "OTHER", name: "Other", fill: OTHER_FILL, seconds: bucket.otherSeconds });
  }
  return out;
}

/**
 * The Review's per-bucket chart: hours stacked by quest (each in its colour, Other in
 * a neutral), or completed tasks. The current bucket is marked by weight and an accent
 * underline, never by the warning colour. Every bar carries its numbers in its
 * accessible name, and a table view repeats them as text.
 */
export function ReviewPeriodChart({
  buckets,
  horizon,
  scope,
  quests,
  metric,
  onMetricChange,
  empty = false,
}: {
  buckets: readonly PeriodBucket[];
  horizon: ReviewHorizon;
  scope: ReviewScope;
  /** Quests in stacking order, bottom first (the Hours by Quest order). */
  quests: readonly Quest[];
  metric: ReviewChartMetric;
  onMetricChange: (next: ReviewChartMetric) => void;
  /**
   * Nothing was logged or completed in the period: the plot gives way to one
   * sentence (bars of "0h" say nothing), and the day or week labels stay so
   * the period is still readable.
   */
  empty?: boolean;
}) {
  const series = React.useMemo(
    () =>
      new Map<string, Series>(
        quests.map((q) => [q.id, { id: q.id, name: q.title, fill: accentStyle(q.accentColor).bg }])
      ),
    [quests]
  );
  const questOrder = React.useMemo(() => quests.map((q) => q.id), [quests]);

  const rows = buckets.map((bucket) => {
    const segments = segmentsFor(bucket, scope, series, questOrder);
    const totalSeconds = segments.reduce((sum, s) => sum + s.seconds, 0);
    return { bucket, segments, totalSeconds };
  });

  const maxValue =
    metric === "tasks"
      ? Math.max(4, ...buckets.map((b) => b.completedTasks))
      : Math.max(1800, ...rows.map((r) => r.totalSeconds));

  // Legend: the series that appear in this period, in stacking order (two or more only).
  const legend: Series[] = [];
  const seen = new Set<string>();
  for (const { segments } of rows) for (const s of segments) seen.add(s.id);
  const fixedSeries: Series[] = [
    { id: REMOVED_ID, name: "Removed quests", fill: REMOVED_FILL },
    { id: "OTHER", name: "Other", fill: OTHER_FILL },
  ];
  for (const s of [...series.values(), ...fixedSeries]) {
    if (seen.has(s.id)) legend.push(s);
  }
  const showLegend = metric === "hours" && legend.length >= 2;

  const title =
    metric === "tasks"
      ? "Completed tasks"
      : scope === "ALL"
      ? "Hours"
      : scope === "OTHER"
      ? "Other work hours"
      : "Quest hours";

  const gridCols =
    horizon === "month"
      ? buckets.length === 4
        ? "grid-cols-4 gap-4 sm:gap-6"
        : "grid-cols-5 gap-3 sm:gap-5"
      : GRID_COLS[horizon];

  const metricButton = (id: ReviewChartMetric, label: string) => (
    <button
      type="button"
      aria-pressed={metric === id}
      onClick={() => onMetricChange(id)}
      className={`min-h-8 coarse:min-h-11 rounded-full px-3 py-1.5 text-xs font-medium ${
        metric === id ? "bg-white/[0.12] text-white" : "text-hud-muted hover:text-neutral-200"
      } ${PRESSABLE}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-hud-muted">
          {title} {BUCKET_NOUN[horizon]}
        </h2>
        {/* Kept laid out (hidden) in an empty period, so paging to one moves nothing. */}
        <div
          role="group"
          aria-label="Chart metric"
          aria-hidden={empty ? true : undefined}
          inert={empty}
          className={`flex items-center gap-0.5 rounded-full border border-white/10 bg-base p-0.5 ${empty ? "invisible" : ""}`}
        >
          {metricButton("hours", "Hours")}
          {metricButton("tasks", "Tasks")}
        </div>
      </div>

      {/* The legend row keeps its line in every state (Tasks, one series, empty), so the
          bars below never change height when it would come or go. */}
      <ul
        aria-label="Chart legend"
        aria-hidden={showLegend ? undefined : true}
        className={`mt-4 flex min-h-4 flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-300 ${showLegend ? "" : "invisible"}`}
      >
        {legend.length >= 2 &&
          legend.map((s) => (
            <li key={s.id} className="flex min-w-0 max-w-full items-center gap-1.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-sm ${s.fill}`} />
              <span className="min-w-0 truncate" title={s.name}>
                {s.name}
              </span>
            </li>
          ))}
      </ul>

      {/* As tall as the bars it stands in for (14rem less the plot's top margin). */}
      {empty && (
        <EmptyState
          data-testid="review-empty"
          title="Nothing logged in this period"
          className="mt-6 min-h-[12.5rem] justify-center"
        >
          Start a focus session on a task and its time appears here, day by day and Quest by Quest.
        </EmptyState>
      )}

      <div
        className={
          horizon === "year"
            ? "scroll-shadow-x mt-6 flex flex-1 flex-col overflow-x-auto pb-1"
            : "mt-6 flex flex-1 flex-col"
        }
      >
        {/* Bars grow with the card, never below 14rem. */}
        <div className={`grid flex-1 ${horizon === "year" ? "min-w-[21rem] " : ""}${gridCols}`}>
          {rows.map(({ bucket, segments, totalSeconds }) => {
            const rawValue = metric === "hours" ? totalSeconds : bucket.completedTasks;
            const barPct = rawValue > 0 ? Math.max(8, Math.round((rawValue / maxValue) * 100)) : 2;
            const valueLabel =
              metric === "hours"
                ? horizon === "year" && totalSeconds >= 36000
                  ? // Year columns are ~28px wide: whole hours fit, "42.5h" truncates.
                    `${Math.round(totalSeconds / 3600)}h`
                  : hoursText(totalSeconds)
                : bucket.completedTasks >= 1000
                ? `${(bucket.completedTasks / 1000).toFixed(1)}k`
                : `${bucket.completedTasks}`;
            const name = bucketName(bucket, horizon);
            const breakdown =
              metric === "hours"
                ? `${hoursText(totalSeconds)}${
                    segments.length > 0
                      ? ` (${segments.map((s) => `${s.name} ${hoursText(s.seconds)}`).join(", ")})`
                      : ""
                  }`
                : `${bucket.completedTasks} ${bucket.completedTasks === 1 ? "task" : "tasks"} completed`;
            const ariaLabel = `${name}: ${breakdown}${bucket.isCurrent ? `, ${CURRENT_NOUN[horizon]}` : ""}`;

            return (
              <div
                key={bucket.key}
                role="img"
                aria-label={ariaLabel}
                title={ariaLabel}
                aria-current={bucket.isCurrent ? "date" : undefined}
                data-testid={horizon === "week" ? "review-day" : "review-bucket"}
                data-date-key={bucket.dateKey}
                className="flex min-w-0 flex-col items-center"
              >
                {/* The value rides on its bar: the bar's height leaves room for the
                    label (1rem line + 0.5rem gap) above the tallest bar. */}
                {!empty && (
                <div className="flex min-h-56 w-full flex-1 flex-col items-center justify-end">
                  <span
                    className={`mb-2 max-w-full truncate whitespace-nowrap ${
                      "text-xs"
                    } tabular-nums ${
                      bucket.isCurrent
                        ? "font-semibold text-white"
                        : rawValue > 0
                        ? "text-neutral-300"
                        : "text-hud-muted"
                    }`}
                  >
                    {valueLabel}
                  </span>
                  <div
                    data-testid="review-bar"
                    style={{ height: `calc((100% - 1.5rem) * ${barPct / 100})` }}
                    className={`flex w-full max-w-6 shrink-0 flex-col-reverse gap-0.5 overflow-hidden rounded-t transition-[height] duration-300 ease-out ${
                      rawValue <= 0 ? "bg-white/[0.06]" : metric === "tasks" ? "bg-edge-2" : ""
                    }`}
                  >
                    {metric === "hours" &&
                      segments.map((s) => (
                        <div
                          key={s.id}
                          data-testid="review-segment"
                          data-series={s.id}
                          className={`min-h-0.5 w-full ${s.fill}`}
                          style={{ flex: `${s.seconds} 1 0px` }}
                        />
                      ))}
                  </div>
                </div>
                )}

                <span
                  className={`mt-3 max-w-full truncate text-xs ${
                    bucket.isCurrent ? "font-semibold text-white" : "text-hud-muted"
                  }`}
                >
                  {bucket.label}
                </span>
                <span
                  aria-hidden="true"
                  data-testid={bucket.isCurrent ? "review-current-marker" : undefined}
                  className={`mt-1 h-0.5 w-4 rounded-full ${bucket.isCurrent ? "bg-accent" : "bg-transparent"}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Hidden, not removed, in an empty period: its row keeps the card's height. */}
      <details
        className={`group mt-4 ${empty ? "invisible" : ""}`}
        aria-hidden={empty ? true : undefined}
        inert={empty}
      >
        <summary
          className={`inline-flex min-h-8 coarse:min-h-11 cursor-pointer items-center rounded-full px-2 text-xs text-hud-muted hover:text-neutral-200 ${PRESSABLE}`}
        >
          <span className="group-open:hidden">Show as table</span>
          <span className="hidden group-open:inline">Hide table</span>
        </summary>
        <div className="mt-2 overflow-x-auto px-1 py-1">
          <table className="w-full text-left text-xs tabular-nums">
            <caption className="sr-only">
              {title} {BUCKET_NOUN[horizon]}
            </caption>
            <thead className="text-hud-muted">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-medium">Period</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                  {scope === "OTHER" ? "Other" : "Quest hours"}
                </th>
                {scope === "ALL" && (
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Other</th>
                )}
                <th scope="col" className="py-1.5 text-right font-medium">Tasks</th>
              </tr>
            </thead>
            <tbody className="text-neutral-200">
              {rows.map(({ bucket }) => (
                <tr key={bucket.key} className="border-t border-white/[0.06]">
                  <th scope="row" className={`py-1.5 pr-3 ${bucket.isCurrent ? "font-semibold" : "font-normal"}`}>
                    {bucketName(bucket, horizon)}
                  </th>
                  <td className="py-1.5 pr-3 text-right">{hoursText(bucket.seconds)}</td>
                  {scope === "ALL" && (
                    <td className="py-1.5 pr-3 text-right">{hoursText(bucket.otherSeconds)}</td>
                  )}
                  <td className="py-1.5 text-right">{bucket.completedTasks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
