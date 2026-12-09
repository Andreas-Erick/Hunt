"use client";

import React, { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { reads } from "@/lib/reads";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import {
  buildHorizonWindow,
  computeActivityHeatmap,
  computePeriodReport,
  formatTelemetryDuration,
  getHeatmapStartKey,
  type ReviewChartMetric,
  type ReviewHorizon,
  type ReviewScope,
} from "@/lib/reviewAnalytics";
import { hudAudio } from "@/lib/hudAudio";
import { useCommandStore } from "@/store/useCommandStore";
import { ReviewHeatmapCard } from "./ReviewHeatmapCard";
import { describeReviewScope, ReviewScopePicker } from "./ReviewScopePicker";
import { ReviewPeriodChart } from "./ReviewPeriodChart";
import { ReviewHero, ReviewStatStrip } from "./ReviewSummary";
import { CARD } from "./ui";
import { StableSlot } from "./StableSlot";
import { SessionHistoryLog } from "./SessionHistoryLog";
import { useTodayDateKey } from "./useTodayDateKey";

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";
const HEATMAP_WEEKS_DESKTOP = 26;

const HORIZON_OPTIONS: ReadonlyArray<{ id: ReviewHorizon; label: string }> = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "quarter", label: "Quarter" },
  { id: "year", label: "Year" },
];

export function TelemetryDashboardView() {
  const deleteTimeLog = useCommandStore((s) => s.deleteTimeLog);
  const quests = useLiveQuery(reads.quests, []);

  const [horizon, setHorizon] = useState<ReviewHorizon>("week");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [scope, setScope] = useState<ReviewScope>("ALL");
  const [chartMetric, setChartMetric] = useState<ReviewChartMetric>("hours");

  const todayKey = useTodayDateKey();

  const windowSpec = React.useMemo(
    () => buildHorizonWindow(horizon, periodOffset, todayKey),
    [horizon, periodOffset, todayKey]
  );

  const periodId = `${horizon}:${periodOffset}:${windowSpec.startKey}:${windowSpec.endKey}`;

  // Each result carries its periodId so stepping to another week/month shows '–' until loaded.
  const periodResult = useLiveQuery(
    async () => ({
      periodId,
      logs: await reads.logsBetween(windowSpec.startKey, windowSpec.endKey),
    }),
    [horizon, periodOffset, todayKey]
  );

  const heatmapStartKey = React.useMemo(
    () => getHeatmapStartKey(HEATMAP_WEEKS_DESKTOP, todayKey),
    [todayKey]
  );

  const heatmapLogs = useLiveQuery(
    () => reads.logsBetween(heatmapStartKey, todayKey),
    [heatmapStartKey, todayKey]
  );

  const completedTasks = useLiveQuery(reads.completedTasks, []);

  const periodLogs =
    periodResult?.periodId === periodId ? periodResult.logs : undefined;
  const loading = periodLogs === undefined || quests === undefined;

  const selectedQuest = React.useMemo(() => {
    if (scope === "ALL" || scope === "OTHER") return null;
    return (quests ?? []).find((q) => q.id === scope) ?? null;
  }, [quests, scope]);

  // If the selected quest was deleted, fall back cleanly to ALL.
  const effectiveScope: ReviewScope =
    scope !== "ALL" && scope !== "OTHER" && quests !== undefined && !selectedQuest
      ? "ALL"
      : scope;

  const report = React.useMemo(
    () =>
      computePeriodReport({
        window: windowSpec,
        logs: periodLogs ?? [],
        tasks: completedTasks ?? [],
        quests: quests ?? [],
        scope: effectiveScope,
        todayKey,
      }),
    [windowSpec, periodLogs, completedTasks, quests, effectiveScope, todayKey]
  );

  const heatmap = React.useMemo(
    () =>
      computeActivityHeatmap({
        logs: heatmapLogs ?? [],
        tasks: completedTasks ?? [],
        scope: effectiveScope,
        weeksCount: HEATMAP_WEEKS_DESKTOP,
        todayKey,
      }),
    [heatmapLogs, completedTasks, effectiveScope, todayKey]
  );

  const { title: scopeTitle, style: scopeStyle } = describeReviewScope(effectiveScope, selectedQuest);

  // The chart stacks quests in the Hours by Quest order, largest first at the base.
  const stackOrder = React.useMemo(
    () => report.questBreakdown.map((item) => item.quest),
    [report.questBreakdown]
  );

  const maxQuestSeconds = Math.max(
    1800,
    ...report.questBreakdown.map((item) => item.seconds)
  );

  // Loaded, and neither a second of focus nor a completed task in the period and scope.
  const periodIsEmpty =
    !loading &&
    completedTasks !== undefined &&
    report.focusSeconds === 0 &&
    report.grandTotalSeconds === 0 &&
    report.completedTasksCount === 0;

  const handleHorizonChange = (next: ReviewHorizon) => {
    if (next === horizon) return;
    hudAudio.playClick();
    setHorizon(next);
    setPeriodOffset(0);
  };

  const handleScopeChange = (next: ReviewScope) => {
    hudAudio.playClick();
    setScope(next);
  };

  const handleDeleteLog = async (id: string) => {
    hudAudio.playClick();
    await deleteTimeLog(id);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:py-12">
      {/* ================================================================= */}
      {/* HEADER: Horizon Title + Scope Picker + Period Navigation          */}
      {/* ================================================================= */}
      <div className="mb-8 flex flex-col justify-between gap-5 sm:gap-6 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <h1 className="text-[clamp(1.625rem,2.2vw+1rem,2.25rem)] font-medium leading-tight tracking-tight text-white">
            {windowSpec.heading}
          </h1>
          <p className="mt-2 max-w-[65ch] text-sm text-hud-muted">
            {windowSpec.subtitle}
          </p>
        </div>

        {/* Every control here has a fixed width, so changing the period or the filter
            never re-wraps the toolbar (and never moves the page below it). */}
        <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3 lg:shrink-0 lg:flex-nowrap">
          {/* Quest Scope Filter Dropdown */}
          <ReviewScopePicker
            quests={quests ?? []}
            value={effectiveScope}
            onChange={handleScopeChange}
          />

          {/* The slot is kept with no filter, so setting one never pushes the controls after it. */}
          <StableSlot
            active={effectiveScope !== "ALL" ? "clear" : null}
            states={{
              clear: (
                <button
                  type="button"
                  onClick={() => handleScopeChange("ALL")}
                  aria-label="Clear filter"
                  title="Clear filter"
                  className={`-ml-1 flex h-8 w-8 coarse:h-11 coarse:w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-neutral-300 hover:border-white/30 hover:text-white ${PRESSABLE}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ),
            }}
          />

          {/* Horizon Segmented Selector */}
          <div
            role="group"
            aria-label="Review timeframe"
            className="flex max-w-full flex-wrap items-center rounded-2xl sm:rounded-full border border-white/10 bg-surface p-1"
          >
            {HORIZON_OPTIONS.map((opt) => {
              const active = horizon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleHorizonChange(opt.id)}
                  className={`min-h-8 coarse:min-h-11 rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-medium ${
                    active
                      ? "bg-white/[0.12] text-white"
                      : "text-hud-muted hover:text-neutral-200"
                  } ${PRESSABLE}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Period Stepper */}
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            <button
              type="button"
              onClick={() => setPeriodOffset((w) => w - 1)}
              aria-label={windowSpec.prevLabel}
              title={windowSpec.prevLabel}
              className={`inline-flex items-center justify-center coarse:min-h-11 coarse:min-w-11 rounded-lg p-2 text-neutral-400 hover:bg-white/[0.05] hover:text-white ${PRESSABLE}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              title={windowSpec.rangeLabel}
              className="w-[8.5rem] sm:w-[11rem] truncate text-center text-xs sm:text-sm text-neutral-200 tabular-nums"
            >
              {windowSpec.rangeLabel}
            </span>
            <button
              type="button"
              onClick={() => setPeriodOffset((w) => Math.min(0, w + 1))}
              disabled={periodOffset === 0}
              aria-label={windowSpec.nextLabel}
              title={windowSpec.nextLabel}
              className={`inline-flex items-center justify-center coarse:min-h-11 coarse:min-w-11 rounded-lg p-2 text-neutral-400 enabled:hover:bg-white/[0.05] enabled:hover:text-white disabled:cursor-not-allowed disabled:opacity-30 ${PRESSABLE}`}
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setPeriodOffset(0)}
              className={`sm:ml-1 flex min-w-[8.75rem] coarse:min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-surface px-3.5 sm:px-4 py-2 text-xs font-medium text-neutral-200 hover:border-white/25 ${PRESSABLE}`}
            >
              <Calendar className="h-3.5 w-3.5 text-neutral-400" />
              <span>{windowSpec.currentLabel}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STORY: quest hours against target, then the per-bucket chart,      */}
      {/* then the supporting figures in one compact strip.                  */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label="Period summary"
          className={`cq-card min-w-0 lg:col-span-7 flex flex-col p-5 sm:p-7 ${CARD}`}
        >
          <ReviewHero
            report={report}
            scope={effectiveScope}
            scopeStyle={scopeStyle}
            loading={loading}
            window={windowSpec}
          />

          <div className="mt-8 flex flex-1 flex-col">
            <ReviewPeriodChart
              buckets={report.buckets}
              horizon={horizon}
              scope={effectiveScope}
              quests={stackOrder}
              metric={chartMetric}
              onMetricChange={setChartMetric}
              empty={periodIsEmpty}
            />
          </div>

          {/* An empty period has no figures to support, so the strip shows dashes. It
              stays mounted so paging between an empty and an active period moves nothing. */}
          <div className="mt-6 border-t border-white/[0.08] pt-5">
            <ReviewStatStrip
              report={report}
              window={windowSpec}
              scope={effectiveScope}
              loading={loading || periodIsEmpty}
              tasksLoading={completedTasks === undefined || periodIsEmpty}
              streak={
                heatmapLogs === undefined
                  ? null
                  : { current: heatmap.currentStreak, best: heatmap.longestStreak }
              }
            />
          </div>
        </section>

        {/* Right (5 cols): HOURS & TASKS BY QUEST. Quest share sits in the stat strip;
            a second split bar here repeated the same two numbers. */}
        <div className="min-w-0 lg:col-span-5 flex flex-col gap-6">
          <div className={`cq-card flex-1 p-5 sm:p-7 ${CARD}`}>
            <div className="mb-6 flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-hud-muted">
                Hours and tasks by Quest
              </h2>
              {report.questBreakdown.length > 0 && (
                <span className="text-xs text-hud-muted">
                  Select a Quest to filter
                </span>
              )}
            </div>

            <div className="space-y-4">
              {quests !== undefined && report.questBreakdown.length === 0 && (
                <p className="text-sm text-hud-muted">
                  No Quests yet. Create one in Quests.
                </p>
              )}
              {report.questBreakdown.map(({ quest, seconds: qSeconds, completedTasks: qTasks }) => {
                const style = accentStyle(quest.accentColor);
                const isSelected = effectiveScope === quest.id;
                const widthPct =
                  qSeconds > 0
                    ? Math.max(8, Math.round((qSeconds / maxQuestSeconds) * 100))
                    : 0;

                return (
                  <button
                    key={quest.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`Inspect quest ${quest.title}`}
                    onClick={() =>
                      handleScopeChange(isSelected ? "ALL" : quest.id)
                    }
                    className={`block w-full rounded-xl border p-3 text-left text-sm ${
                      isSelected
                        ? "border-white/25 bg-white/[0.05]"
                        : "border-transparent hover:border-white/10 hover:bg-white/[0.02]"
                    } ${PRESSABLE}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${style.bg}`}
                        />
                        <span className="truncate text-neutral-200" title={quest.title}>
                          {quest.title}
                        </span>
                        {quest.archived && (
                          <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-xs text-hud-muted">
                            Completed
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-neutral-300">
                        <span className="text-hud-muted">
                          {qTasks} {qTasks === 1 ? "task" : "tasks"} ·{" "}
                        </span>
                        <span>
                          {formatTelemetryDuration(qSeconds, {
                            zeroAs: "0h",
                            compactLarge: true,
                          })}
                        </span>
                      </span>
                    </div>
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      {/* A full-width bar slid left: transform only, no layout per frame. */}
                      <div
                        className={`h-full w-full rounded-full ${style.bg} transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
                        style={{ transform: `translateX(${widthPct - 100}%)` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* ACTIVITY HEATMAP (26 Weeks, Scoped to All Quests or Quest X)      */}
      {/* ================================================================= */}
      <ReviewHeatmapCard
        loading={heatmapLogs === undefined}
        heatmap={heatmap}
        scopeTitle={scopeTitle}
        paletteAccent={
          selectedQuest
            ? selectedQuest.accentColor
            : effectiveScope === "OTHER"
            ? "slate"
            : "amber"
        }
      />

      {/* Collapsible Session History Log */}
      <SessionHistoryLog
        logs={report.filteredLogs}
        loaded={!loading}
        sessionUnitLabel={windowSpec.sessionUnitLabel}
        resetKey={`${periodId}|${effectiveScope}`}
        onDeleteLog={handleDeleteLog}
      />
    </div>
  );
}
