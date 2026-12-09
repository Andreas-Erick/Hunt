"use client";

import React from "react";
import { dateKeyFromOffset } from "@/lib/dateUtils";
import { CHIP, CHIP_OFF, CHIP_ON, FIELD, FIELD_LABEL } from "./ui";

/**
 * An Errand's day (ADR-0011): No date, Today, Tomorrow or any later day. Undated or past, an
 * undone Errand shows on Today anyway (it rolls over); a reminder needs a day. `value` undefined
 * is No date.
 */
export function ErrandDayField({
  value,
  todayKey,
  onChange,
}: {
  value: string | undefined;
  todayKey: string;
  onChange: (dateKey: string | null) => void;
}) {
  const tomorrowKey = dateKeyFromOffset(todayKey, 1);
  const choices: [string, string | null][] = [
    ["No date", null],
    ["Today", todayKey],
    ["Tomorrow", tomorrowKey],
  ];
  const isOther = value !== undefined && value !== todayKey && value !== tomorrowKey;
  return (
    <div className="space-y-1.5">
      <span className={FIELD_LABEL}>Day</span>
      <div role="group" aria-label="Day" className="flex min-w-0 flex-wrap items-center gap-2">
        {choices.map(([label, key]) => {
          const on = key === null ? value === undefined : value === key;
          return (
            <button
              key={label}
              type="button"
              onClick={() => onChange(key)}
              aria-pressed={on}
              className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
            >
              {label}
            </button>
          );
        })}
        <input
          type="date"
          aria-label="Pick a day"
          value={isOther ? value : ""}
          min={todayKey}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          className={`${FIELD} w-auto py-1.5 ${isOther ? "border-white/25" : ""}`}
        />
      </div>
    </div>
  );
}
