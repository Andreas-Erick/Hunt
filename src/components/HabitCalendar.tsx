"use client";

import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Habit } from "@/lib/domainTypes";
import {
  habitMonth,
  habitDayActions,
  habitStartKey,
  habitWeekSkipMark,
  type HabitCalendarDay,
  type HabitDayMark,
} from "@/lib/habitCalendar";
import type { HabitWeek } from "@/lib/habitWeek";
import type { HabitOutcome } from "@/lib/habitOutcome";
import { countProgressLabel, formatCountAmount, habitKindOf, parseCountAmount } from "@/lib/habitKind";
import { HABIT_WEEKDAYS, isHabitScheduledOn } from "@/lib/habitFrequency";
import { hudAudio } from "@/lib/hudAudio";
import { useCommandStore } from "@/store/useCommandStore";

const OUTCOME_LABEL: Record<HabitOutcome, string> = {
  met: "Met",
  missed: "Missed",
  skipped: "Skipped",
  open: "Open",
};

const LEGEND: [HabitOutcome | null, string][] = [
  ["met", "Met"],
  ["missed", "Missed"],
  ["skipped", "Skipped"],
  ["open", "Open"],
  [null, "No Outcome"],
];

/** A month / year step button of the Habit detail (Calendar and Statistics tabs). */
export const HABIT_NAV_BUTTON =
  "grid h-9 w-9 place-items-center rounded-lg text-neutral-300 transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:opacity-80 disabled:opacity-30 coarse:h-11 coarse:w-11";
const ACTION_BUTTON =
  "min-h-9 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-sm text-neutral-200 transition-colors duration-150 ease-out hover:bg-white/[0.07] hover:text-white active:opacity-80 coarse:min-h-11";
/**
 * The month grid's columns (CODING_STANDARDS: 7-column calendar exception): 8px apart while seven
 * 44px days still fit; on a narrower screen the gap shrinks first, so each day stays 44px wide.
 */
const CALENDAR_COLUMNS = "grid grid-cols-7 gap-x-[clamp(0px,calc((100%_-_308px)/6),8px)]";
/** Every month is laid out as six weeks, so stepping months never changes the grid's height. */
const CALENDAR_CELLS = 6 * 7;

/** The month's days padded with empty, non-interactive cells to six full weeks. */
function padCells<T>(cells: readonly (T | null)[]): (T | null)[] {
  const padded: (T | null)[] = [...cells];
  while (padded.length < CALENDAR_CELLS) padded.push(null);
  return padded;
}

function monthDate(monthKey: string): Date {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

/** A day's look by Outcome; colour is never the only cue (the label carries the Outcome). */
function dayLook(outcome: HabitOutcome | null, metClass: string): string {
  switch (outcome) {
    case "met":
      return `${metClass} border border-transparent font-semibold text-black`;
    case "missed":
      return "border border-danger/40 bg-danger/[0.08] text-neutral-300";
    case "skipped":
      return "border border-dashed border-white/35 text-hud-muted";
    case "open":
      return "border border-white/50 text-white";
    default:
      return "border border-transparent bg-white/[0.03] text-hud-muted";
  }
}

/** A Count Habit day's progress and its exact total, set through the shared Count rule. */
function DayTotalForm({
  habit,
  dayName,
  amount,
  onSave,
}: {
  habit: Habit;
  dayName: string;
  amount: number;
  onSave: (amount: number) => void;
}) {
  const [text, setText] = useState(formatCountAmount(amount));
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const value = parseCountAmount(text);
        if (value === null) setInvalid(true);
        else onSave(value);
      }}
      className="mt-2 flex flex-wrap items-center gap-2"
    >
      <span className="min-w-0 break-words text-xs tabular-nums text-neutral-300 [overflow-wrap:anywhere]">
        {countProgressLabel(habit, amount)}
      </span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(false);
        }}
        aria-label={`Total for ${dayName}`}
        aria-invalid={invalid}
        className={`min-h-9 w-20 rounded-lg border bg-black/40 px-2 text-sm tabular-nums text-white focus:outline-none coarse:min-h-11 ${
          invalid ? "border-danger" : "border-white/15 focus:border-accent"
        }`}
      />
      <button type="submit" className={ACTION_BUTTON}>
        Set total
      </button>
    </form>
  );
}

/**
 * The Habit detail's Calendar tab: a month of Outcomes with previous and next
 * month buttons, the Habit's notes, and, for a chosen day, Tick / Untick and
 * Skip / Undo skip (the shared correctHabitDayRow rule, so the change syncs;
 * an N per week Habit's Skip sets its whole Habit Week aside, habitSkipRows).
 * A Count Habit's day also shows its progress and takes an exact total.
 */
export function HabitCalendar({
  habit,
  todayKey,
  outcomeOn,
  amountOn,
  weekOn,
  metClass,
}: {
  habit: Habit;
  todayKey: string;
  outcomeOn: (dayKey: string) => HabitOutcome | null;
  /** A Count Habit's total on a day. */
  amountOn: (dayKey: string) => number;
  /** The Habit Week holding a day of an N per week Habit, else null. */
  weekOn: (dayKey: string) => HabitWeek | null;
  metClass: string;
}) {
  const correctHabitDay = useCommandStore((s) => s.correctHabitDay);
  const setHabitDaySkipped = useCommandStore((s) => s.setHabitDaySkipped);
  const logHabitAmount = useCommandStore((s) => s.logHabitAmount);
  const isCount = habitKindOf(habit) === "count";
  const [monthKey, setMonthKey] = useState(todayKey.slice(0, 7));
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const month = habitMonth({
    monthKey,
    todayKey,
    startKey: habitStartKey(habit, todayKey),
    outcomeOn,
    askedOn: (dayKey) => isHabitScheduledOn(habit, dayKey),
    weekOn,
  });
  const monthName = monthDate(month.monthKey).toLocaleDateString("en-US", { month: "long" });
  const dayName = (d: HabitCalendarDay) => `${d.day} ${monthName}`;
  const chosen = month.weeks.flat().find((d) => d?.dayKey === chosenKey && d.correctable) ?? null;

  const goTo = (key: string | null) => {
    if (!key) return;
    hudAudio.playClick();
    setMonthKey(key);
    setChosenKey(null);
  };
  const chosenWeek = chosen ? weekOn(chosen.dayKey) : null;
  const mark = (day: HabitCalendarDay, to: HabitDayMark) => {
    hudAudio.playClick();
    const weekSkip = habitWeekSkipMark(habit, day.dayKey, to, day.outcome);
    if (weekSkip === null) void correctHabitDay(habit.id, day.dayKey, to);
    else void setHabitDaySkipped(habit.id, day.dayKey, weekSkip);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => goTo(month.prevMonthKey)} disabled={!month.prevMonthKey} aria-label="Previous month" className={HABIT_NAV_BUTTON}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-medium text-white" aria-live="polite">
          {monthDate(month.monthKey).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        </div>
        <button type="button" onClick={() => goTo(month.nextMonthKey)} disabled={!month.nextMonthKey} aria-label="Next month" className={HABIT_NAV_BUTTON}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className={`mt-3 ${CALENDAR_COLUMNS} text-center text-xs text-hud-muted`} aria-hidden="true">
        {HABIT_WEEKDAYS.map(({ label: w }) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className={`mt-1 ${CALENDAR_COLUMNS} gap-y-2`}>
        {padCells(month.weeks.flat()).map((d, i) => {
          if (!d) return <span key={`blank-${i}`} aria-hidden="true" className="h-11" />;
          const label = `${dayName(d)}: ${d.outcome ? OUTCOME_LABEL[d.outcome] : "no Outcome"}`;
          const look = `flex h-11 w-full items-center justify-center rounded-lg text-xs tabular-nums ${dayLook(d.outcome, metClass)}`;
          if (!d.correctable) {
            return (
              <span key={d.dayKey} aria-label={label} title={label} className={look}>
                {d.day}
              </span>
            );
          }
          return (
            <button
              key={d.dayKey}
              type="button"
              onClick={() => setChosenKey(d.dayKey === chosenKey ? null : d.dayKey)}
              aria-label={label}
              aria-pressed={d.dayKey === chosen?.dayKey}
              title={label}
              className={`${look} transition-[transform,opacity] duration-150 ease-out active:scale-95 ${
                d.dayKey === chosen?.dayKey ? "ring-2 ring-accent ring-offset-1 ring-offset-surface" : ""
              }`}
            >
              {d.day}
            </button>
          );
        })}
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-hud-muted" aria-label="Legend">
        {LEGEND.map(([outcome, text]) => (
          <li key={text} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded ${dayLook(outcome, metClass)}`} aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>

      <div className={`mt-3 ${isCount ? "min-h-[8.5rem] coarse:min-h-[10.5rem]" : "min-h-[6.5rem] coarse:min-h-[7rem]"} rounded-xl border border-white/[0.06] bg-sunken px-3 py-2.5`}>
        {chosen ? (
          <div>
            <div className="text-sm text-white">
              {dayName(chosen)}
              {chosen.outcome && (
                <>
                  {" · "}
                  <span className="text-hud-muted">{OUTCOME_LABEL[chosen.outcome]}</span>
                </>
              )}
            </div>
            {chosenWeek?.outcome && (
              <div className="mt-0.5 text-xs text-hud-muted">
                <span>Habit Week: {OUTCOME_LABEL[chosenWeek.outcome]}</span>
                <span className="tabular-nums">
                  {" "}
                  · {chosenWeek.met} of {chosenWeek.target} Met
                </span>
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {habitDayActions(habit, chosen.outcome).map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => mark(chosen, a.mark)}
                  aria-label={`${a.label} ${dayName(chosen)}`}
                  className={ACTION_BUTTON}
                >
                  {a.label}
                </button>
              ))}
            </div>
            {isCount && (
              <DayTotalForm
                key={`${chosen.dayKey}:${amountOn(chosen.dayKey)}`}
                habit={habit}
                dayName={dayName(chosen)}
                amount={amountOn(chosen.dayKey)}
                onSave={(amount) => {
                  hudAudio.playClick();
                  void logHabitAmount(habit.id, chosen.dayKey, amount);
                }}
              />
            )}
          </div>
        ) : (
          <p className="text-xs text-hud-muted">Choose a day to tick, untick or Skip it. A Skipped day neither breaks nor adds to the streak.</p>
        )}
      </div>

      <div className="mt-4">
        <div className="text-xs text-neutral-400">Notes</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-neutral-200 [overflow-wrap:anywhere]">
          {habit.notes || <span className="text-hud-muted">No notes.</span>}
        </p>
      </div>
    </div>
  );
}
