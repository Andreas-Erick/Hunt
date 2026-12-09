"use client";

import React from "react";
import type { HabitFrequency, Weekday } from "@/lib/domainTypes";
import { HABIT_WEEKDAYS, habitFrequencyLabel, MAX_TIMES_PER_WEEK } from "@/lib/habitFrequency";
import { hudAudio } from "@/lib/hudAudio";
import { CHIP, CHIP_OFF, CHIP_ON } from "./ui";
import { HeightReveal } from "./HeightReveal";

/** Whether a draft can be saved: chosen weekdays need at least one day. */
export function isHabitFrequencyValid(draft: HabitFrequency): boolean {
  return draft.type !== "weekdays" || draft.weekdays.length > 0;
}

/** A 1-7 or weekday chip: the shared chip, at least square and centred. */
const SMALL_CHIP = `${CHIP} min-w-9 coarse:min-w-11 justify-center`;

/** The N a fresh "Times a week" choice starts at. */
const DEFAULT_TIMES_PER_WEEK = 3;
const TIMES = Array.from({ length: MAX_TIMES_PER_WEEK }, (_, i) => i + 1);

/**
 * Frequency editor for a Habit: every day, chosen weekdays (Monday first), or
 * N times per Habit Week (1-7). Touch-sized chips; the weekday chips show only
 * for chosen weekdays, the 1-7 chips only for times a week, each row sliding
 * in rather than jumping the form. "Times a week" is left out when the
 * Habit's Kind may not use it (isFrequencyAllowedFor).
 */
export function HabitFrequencyPicker({
  value,
  onChange,
  label,
  allowPerWeek = true,
}: {
  value: HabitFrequency;
  onChange: (next: HabitFrequency) => void;
  /** Accessible name of the group. */
  label: string;
  /** Whether "Times a week" is offered (an Avoid Habit is judged day by day). */
  allowPerWeek?: boolean;
}) {
  const chosen = value.type === "weekdays" ? value.weekdays : null;
  const times = value.type === "perWeek" ? value.times : null;
  const needsDay = chosen !== null && chosen.length === 0;
  const pick = (next: HabitFrequency) => {
    hudAudio.playClick();
    onChange(next);
  };
  const toggleDay = (day: Weekday) => {
    if (!chosen) return;
    const weekdays = chosen.includes(day)
      ? chosen.filter((d) => d !== day)
      : [...chosen, day].sort((a, b) => a - b);
    pick({ type: "weekdays", weekdays });
  };

  return (
    <div role="group" aria-label={label} className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={value.type === "everyDay"}
          onClick={() => pick({ type: "everyDay" })}
          className={`${CHIP} ${value.type === "everyDay" ? CHIP_ON : CHIP_OFF}`}
        >
          Every day
        </button>
        <button
          type="button"
          aria-pressed={chosen !== null}
          onClick={() => {
            if (!chosen) pick({ type: "weekdays", weekdays: [] });
          }}
          className={`${CHIP} ${chosen ? CHIP_ON : CHIP_OFF}`}
        >
          Chosen days
        </button>
        {allowPerWeek && (
          <button
            type="button"
            aria-pressed={times !== null}
            onClick={() => {
              if (times === null) pick({ type: "perWeek", times: DEFAULT_TIMES_PER_WEEK });
            }}
            className={`${CHIP} ${times !== null ? CHIP_ON : CHIP_OFF}`}
          >
            Times a week
          </button>
        )}
      </div>
      <HeightReveal show={times !== null}>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {TIMES.map((n) => (
            <button
              key={n}
              type="button"
              aria-label={habitFrequencyLabel({ type: "perWeek", times: n })}
              aria-pressed={n === times}
              onClick={() => pick({ type: "perWeek", times: n })}
              className={`${SMALL_CHIP} tabular-nums ${n === times ? CHIP_ON : CHIP_OFF}`}
            >
              {n}
            </button>
          ))}
          <span className="text-xs text-hud-muted">per week, Monday to Sunday</span>
        </div>
      </HeightReveal>
      <HeightReveal show={chosen !== null}>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {HABIT_WEEKDAYS.map(({ day, label: short, name }) => {
            const on = chosen?.includes(day) ?? false;
            return (
              <button
                key={day}
                type="button"
                aria-label={name}
                aria-pressed={on}
                onClick={() => toggleDay(day)}
                className={`${SMALL_CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
              >
                {short}
              </button>
            );
          })}
          {/* Always laid out, so ticking the first day moves nothing. */}
          <span
            className={`text-xs text-hud-muted ${needsDay ? "" : "invisible"}`}
            aria-hidden={needsDay ? undefined : true}
          >
            Pick at least one day
          </span>
        </div>
      </HeightReveal>
    </div>
  );
}
