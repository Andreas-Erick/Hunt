"use client";

import React from "react";
import { RollingNumber } from "./RollingNumber";
import type { QuestAccentStyle } from "@/lib/questAccents";
import {
  formatTelemetryDuration,
  type HorizonWindow,
  type PeriodReport,
  type ReviewHorizon,
  type ReviewScope,
} from "@/lib/reviewAnalytics";

/** What the report's peak bucket is at each horizon: it is the best bucket, not a time window. */
const BEST_BUCKET_LABEL: Record<ReviewHorizon, string> = {
  day: "Best block",
  week: "Best day",
  month: "Best week",
  quarter: "Best month",
  year: "Best month",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The Review's one headline: the period's quest hours against their target, with a
 * target meter. Other work has no target, so it shows the hours alone.
 */
export function ReviewHero({
  report,
  scope,
  scopeStyle,
  loading,
  window,
}: {
  report: PeriodReport;
  scope: ReviewScope;
  /** The period's length and how much of it has passed, to put the target in context. */
  window: Pick<HorizonWindow, "elapsedDays" | "totalDays">;
  /** The selected quest's (or Other's) accent; null for all quests. */
  scopeStyle: QuestAccentStyle | null;
  loading: boolean;
}) {
  const isOther = scope === "OTHER";
  const hasTarget = !isOther && report.targetHours > 0;
  const hours = loading ? "–" : formatTelemetryDuration(report.focusSeconds);
  const fillPct = Math.min(100, Math.max(0, report.targetPct));
  // A month seven days in is not behind at 15%: say where in the period this is.
  const unfinished = window.elapsedDays < window.totalDays;

  return (
    <div data-testid="review-hero" className="min-w-0">
      <div className="text-sm font-medium text-hud-muted">
        {isOther ? "Other work hours" : "Quest hours"}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
        <span className="display-figure text-5xl font-medium tracking-tight text-white sm:text-6xl">
          {loading ? hours : <RollingNumber value={hours} />}
        </span>
        {hasTarget && (
          <span className="text-lg text-hud-muted sm:text-xl">
            of {loading ? "–" : `${report.targetHours}h`}
          </span>
        )}
      </div>

      {hasTarget ? (
        <>
          <div
            role="meter"
            aria-label="Quest hours against target"
            aria-valuemin={0}
            aria-valuemax={report.targetHours}
            aria-valuenow={loading ? 0 : Number((report.focusSeconds / 3600).toFixed(1))}
            aria-valuetext={
              loading ? "Loading" : `${hours} of ${report.targetHours}h, ${report.targetPct}%`
            }
            className="mt-4 h-2 w-full max-w-xl overflow-hidden rounded-full bg-white/[0.06]"
          >
            <div
              data-testid="review-target-fill"
              className={`h-full w-full rounded-full ${scopeStyle ? scopeStyle.bg : "bg-accent"} transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
              style={{ transform: `translateX(${(loading ? 0 : fillPct) - 100}%)` }}
            />
          </div>
          <p className="mt-2 text-sm text-hud-muted tabular-nums">
            {loading ? "– of target" : `${report.targetPct}% of target`}
            {!loading && unfinished && (
              <span data-testid="review-period-progress">
                {" "}
                · day {window.elapsedDays} of {window.totalDays}
              </span>
            )}
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-hud-muted">
          {isOther ? "Sessions on tasks outside any Quest" : "No weekly target set"}
        </p>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  testId,
}: {
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="min-w-0">
      <dt className="text-xs font-medium text-hud-muted">{label}</dt>
      <dd className="mt-1 truncate text-lg font-medium text-white tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-xs text-hud-muted tabular-nums [overflow-wrap:anywhere]">{detail}</dd>
    </div>
  );
}

/** The period's supporting figures, one compact strip under the headline and chart. */
export function ReviewStatStrip({
  report,
  window,
  scope,
  loading,
  tasksLoading,
  streak,
}: {
  report: PeriodReport;
  window: Pick<HorizonWindow, "horizon" | "elapsedDays">;
  scope: ReviewScope;
  loading: boolean;
  tasksLoading: boolean;
  /** Current and best streak over the heatmap's 26 weeks; null while it loads. */
  streak: { current: number; best: number } | null;
}) {
  const dash = "–";
  const peak = report.peakBucket;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
      <Stat
        label="Average per focus day"
        value={loading ? dash : formatTelemetryDuration(report.dailyAverageSeconds)}
        detail={
          loading
            ? "– active days"
            : `${report.activeDaysCount} of ${plural(window.elapsedDays, "day", "days")} active (${report.consistencyPct}%)`
        }
      />
      <Stat
        label={scope === "ALL" ? "Quest share" : "Share of all focus"}
        value={loading ? dash : `${report.focusSharePct}%`}
        detail={
          loading
            ? "– focus split"
            : scope === "ALL"
            ? `${formatTelemetryDuration(report.questSeconds)} quest · ${formatTelemetryDuration(report.otherSeconds)} other (${plural(report.otherTasksCompleted, "task", "tasks")})`
            : `Of ${formatTelemetryDuration(report.grandTotalSeconds)} total logged`
        }
      />
      <Stat
        testId="stat-tasks-completed"
        label="Tasks completed"
        value={tasksLoading ? dash : report.completedTasksCount}
        detail={
          tasksLoading
            ? dash
            : `${plural(report.stepTasksCompleted, "step", "steps")} · ${plural(report.habitTasksCompleted, "habit", "habits")}`
        }
      />
      <Stat
        testId="stat-focus-bouts"
        label={scope === "OTHER" ? "Other sessions" : "Quest sessions"}
        value={loading ? dash : report.sessionsCount}
        detail={
          loading
            ? dash
            : report.sessionsCount > 0
            ? `Avg ${report.avgSessionMinutes}m · Max ${report.longestSessionMinutes}m`
            : "No sessions yet"
        }
      />
      <Stat
        testId="stat-focus-streak"
        label="Active streak"
        value={streak ? `${streak.current}d` : dash}
        detail={streak ? `Best ${streak.best}d in last 26 wks` : dash}
      />
      <Stat
        testId="stat-peak-bucket"
        label={BEST_BUCKET_LABEL[window.horizon]}
        value={loading ? dash : peak ? peak.detailLabel : "None"}
        detail={
          loading
            ? dash
            : peak
            ? `${formatTelemetryDuration(peak.seconds, { zeroAs: "0h", compactLarge: true })} · ${plural(peak.completedTasks, "task", "tasks")}`
            : "No activity in period"
        }
      />
    </dl>
  );
}
