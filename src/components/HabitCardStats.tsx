"use client";

import React from "react";
import type { HabitDaySummary } from "@/lib/habitDay";
import { habitSuccessRateLabel, habitWeekStrip, type HabitStripDay } from "@/lib/habitInsight";
import { habitMilestoneLabel } from "@/lib/habitMilestone";

const DISC = "h-5 w-5";

/**
 * One week-strip day. Each Outcome has its own shape, so the strip reads
 * without colour: Met is a filled disc with a tick, Missed a ring with a cross,
 * Skipped a dashed ring, Open (today) a plain ring, and a day the Frequency did
 * not ask for a short dash. Today's weekday letter sits on its own chip.
 */
function StripDay({ day, isToday, metClass }: { day: HabitStripDay; isToday: boolean; metClass: string }) {
  const { outcome } = day;
  let mark: React.ReactNode;
  if (outcome === "met") {
    mark = (
      <span className={`grid ${DISC} place-items-center rounded-full text-black ${metClass}`}>
        <svg data-testid="strip-glyph-met" viewBox="0 0 24 24" aria-hidden="true" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    );
  } else if (outcome === "missed") {
    mark = (
      <span className={`grid ${DISC} place-items-center rounded-full border border-white/25 text-white/60`}>
        <svg data-testid="strip-glyph-missed" viewBox="0 0 24 24" aria-hidden="true" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </span>
    );
  } else if (outcome === "skipped") {
    mark = <span className={`${DISC} rounded-full border border-dashed border-white/40`} />;
  } else if (outcome === "open") {
    mark = <span className={`${DISC} rounded-full border border-white/50`} />;
  } else {
    mark = (
      <span className={`grid ${DISC} place-items-center`}>
        <span className="h-0.5 w-2.5 rounded-full bg-white/[0.14]" />
      </span>
    );
  }
  return (
    <li
      aria-label={day.label}
      aria-current={isToday ? "date" : undefined}
      title={day.label}
      data-outcome={outcome ?? "none"}
      className="flex flex-col items-center gap-1"
    >
      {mark}
      <span
        aria-hidden="true"
        data-testid="strip-weekday"
        className={`rounded px-1 text-[11px] leading-none ${
          isToday ? "bg-white/[0.12] py-px font-semibold text-white" : "py-px text-hud-muted"
        }`}
      >
        {day.weekday}
      </span>
    </li>
  );
}

/**
 * A Habit card's insight row: the week strip of the last 7 days' Outcomes,
 * oldest first, then (for an N per week Habit) the Habit Week's progress
 * ("2 / 3 this week"), the Streak ("4d streak", or "3w streak" in Habit
 * Weeks) and the Success Rate ("75% met", over every day since it began).
 */
export function HabitCardStats({
  summary,
  todayKey,
  lastKey,
  metClass,
  milestone,
}: {
  summary: Pick<HabitDaySummary, "outcomeOn" | "streak" | "successRate"> &
    Partial<Pick<HabitDaySummary, "streakUnit" | "week">>;
  todayKey: string;
  /** The strip's last day: today, or an Ended Habit's end date. */
  lastKey?: string;
  /** The Habit's accent background class for a Met day. */
  metClass: string;
  /** A Streak milestone reached today (habitStreakMilestone), shown as a line under the Streak. */
  milestone?: number | null;
}) {
  const strip = habitWeekStrip(lastKey ?? todayKey, summary.outcomeOn, todayKey);
  const rate = habitSuccessRateLabel(summary.successRate());
  const unitWord = summary.streakUnit === "week" ? "week" : "day";
  return (
    <>
      <ul aria-label="Last 7 days" className="flex items-end gap-1">
        {strip.map((day) => (
          <StripDay key={day.dayKey} day={day} isToday={day.dayKey === todayKey} metClass={metClass} />
        ))}
      </ul>
      {summary.week && (
        <span className="text-xs tabular-nums text-hud-muted">
          {summary.week.met} / {summary.week.target} this week
        </span>
      )}
      {/* Streak and Success Rate keep one width for every value they can show
          ("365d streak", "100% met") and when empty, so a tick or Slip that
          changes them never slides the week strip. Both read "<figure> <word>". */}
      <span className="relative w-[5.25rem] shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-neutral-300">
        {summary.streak > 0 && (
          <span
            aria-label={`Streak: ${summary.streak} ${unitWord}${summary.streak === 1 ? "" : "s"} in a row`}
            title={`Streak: Met ${unitWord}s in a row`}
          >
            {summary.streak}
            {summary.streakUnit === "week" ? "w" : "d"} streak
          </span>
        )}
        {/* A milestone reached today: a line in the card's bottom padding, so
            nothing in the row moves when it comes or goes. */}
        {milestone != null && (
          <span
            role="status"
            data-testid="streak-milestone"
            className="pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap text-[11px] font-medium leading-none text-accent"
          >
            {habitMilestoneLabel(milestone)}
          </span>
        )}
      </span>
      {rate !== null ? (
        <span
          aria-label={`Success Rate ${rate}`}
          title={`Success Rate: Met ${unitWord}s out of Met and Missed ones since the habit began`}
          className="w-[4.25rem] shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-neutral-300"
        >
          {rate} met
        </span>
      ) : (
        <span aria-hidden="true" className="w-[4.25rem] shrink-0" />
      )}
    </>
  );
}
