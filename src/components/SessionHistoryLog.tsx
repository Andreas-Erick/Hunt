"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import type { TimeLog } from "@/lib/domainTypes";
import { accentStyle } from "@/lib/questAccents";
import { dateFromKey, formatLoggedTime } from "@/lib/dateUtils";
import { ConfirmDeleteButton, ROW_DELETE_CLASS } from "./ConfirmDeleteButton";
import { HeightReveal } from "./HeightReveal";

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";
export const SESSION_LOG_PAGE_SIZE = 50;

/** "Mon, Dec 7", from a session's local date key. */
function dayHeading(dateKey: string): string {
  return dateFromKey(dateKey).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "09:15", the local time a session started. */
function startTimeLabel(startTime: number): string {
  return new Date(startTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/**
 * The Review's collapsible session log: the period's sessions in the current
 * scope, a page at a time, under a heading per day ("Mon, Dec 7"), each with
 * its start time, its length and a two-step Delete. The page resets when
 * `resetKey` (the period and scope) changes.
 */
export function SessionHistoryLog({
  logs,
  loaded,
  sessionUnitLabel,
  resetKey,
  onDeleteLog,
}: {
  /** The period's sessions in scope, in display order. */
  logs: readonly TimeLog[];
  /** False while the period's logs (or the Quests) load: the count shows '–'. */
  loaded: boolean;
  /** The period phrase after "sessions", e.g. "this week". */
  sessionUnitLabel: string;
  resetKey: string;
  onDeleteLog: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [visibleLogLimit, setVisibleLogLimit] = useState(SESSION_LOG_PAGE_SIZE);

  useEffect(() => {
    setVisibleLogLimit(SESSION_LOG_PAGE_SIZE);
  }, [resetKey]);

  return (
    <div className="mt-10">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`-mx-2 flex items-center gap-1.5 coarse:min-h-11 rounded-lg px-2 py-2 text-sm font-medium text-hud-muted hover:bg-white/[0.04] hover:text-neutral-300 ${PRESSABLE}`}
      >
        {/* One label in both states: the chevron and aria-expanded say open or shut,
            so the chevron never jumps sideways. */}
        <span className="tabular-nums">
          Session log ({loaded ? logs.length : "–"} sessions {sessionUnitLabel})
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}
        />
      </button>

      <HeightReveal show={open}>
        <div className="mt-4 rounded-2xl border border-white/[0.08] bg-surface shadow-card-rim px-4 sm:px-6 py-2">
          {loaded && logs.length === 0 && (
            <p className="py-3.5 text-sm text-hud-muted">
              No sessions logged {sessionUnitLabel}.
            </p>
          )}
          {logs.slice(0, visibleLogLimit).map((log, index, shown) => {
            const style = accentStyle(log.accentColorSnapshot);
            const startsDay = index === 0 || shown[index - 1].dateKey !== log.dateKey;
            return (
              <React.Fragment key={log.id}>
                {startsDay && (
                  <h3
                    data-testid="session-day"
                    className="pb-1 pt-4 text-xs font-semibold text-hud-muted first:pt-2"
                  >
                    {dayHeading(log.dateKey)}
                  </h3>
                )}
                <div
                  data-testid="session-row"
                  data-log-id={log.id}
                  className="group flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${style.bg}`} />
                    <span className="w-11 shrink-0 text-xs tabular-nums text-hud-muted">
                      {startTimeLabel(log.startTime)}
                    </span>
                    <span className="truncate text-neutral-200" title={log.taskTitleSnapshot}>
                      {log.taskTitleSnapshot}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs tabular-nums text-hud-muted">
                    <span>{formatLoggedTime(log.durationSeconds) || "0m"}</span>
                    <ConfirmDeleteButton
                      label="Delete session"
                      onConfirm={() => onDeleteLog(log.id)}
                      className={`whitespace-nowrap ${ROW_DELETE_CLASS}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </ConfirmDeleteButton>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
          {logs.length > visibleLogLimit && (
            <div className="py-3 text-center">
              <button
                type="button"
                data-testid="review-logs-show-more"
                onClick={() =>
                  setVisibleLogLimit((cur) => cur + SESSION_LOG_PAGE_SIZE)
                }
                className={`min-h-8 coarse:min-h-11 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1.5 text-xs font-medium text-neutral-200 hover:border-white/25 hover:text-white ${PRESSABLE}`}
              >
                Show more sessions ({logs.length - visibleLogLimit}{" "}
                remaining)
              </button>
            </div>
          )}
        </div>
      </HeightReveal>
    </div>
  );
}
