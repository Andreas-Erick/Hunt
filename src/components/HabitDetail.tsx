"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Habit, Quest } from "@/lib/domainTypes";
import type { HabitDaySummary } from "@/lib/habitDay";
import { HabitCalendar } from "./HabitCalendar";
import { HabitEditForm } from "./HabitEditForm";
import { confirmDiscard } from "./useDiscardGuard";
import { HabitStatistics } from "./HabitStatistics";
import { useModalDialog } from "./useModalDialog";

/** The detail screen's tabs, in order. */
const TABS = [
  { id: "calendar", label: "Calendar" },
  { id: "statistics", label: "Statistics" },
  { id: "edit", label: "Edit" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** The bottom sheet's exit: short, accelerating away (MOTION-POLISH-01). */
const SHEET_EXIT_MS = 140;
const SHEET_EXIT_EASE = "cubic-bezier(0.4, 0, 1, 1)";

/** True when the dialog shows as a bottom sheet (below sm) and motion is allowed. */
function sheetExitPlays(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return (
    window.matchMedia("(max-width: 639.98px)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * A Habit's detail screen: a dialog with one tab per view of the Habit
 * (Calendar, Statistics, Edit). Escape, the close button and a press on the
 * backdrop close it, asking first while the Edit tab holds unsaved edits.
 * While open the page behind is scroll-locked and inert, focus stays inside,
 * and it returns to the opener on close (useModalDialog).
 */
export function HabitDetail({
  habit,
  todayKey,
  summary,
  metClass,
  quests,
  onClose: close,
}: {
  habit: Habit;
  todayKey: string;
  /** The Habit's day summary: its Outcomes, Count totals and Habit Score. */
  summary: Pick<HabitDaySummary, "outcomeOn" | "amountOn" | "score" | "weekOn">;
  /** The Habit's accent background class for a Met day. */
  metClass: string;
  /** The active Quests the Edit tab can assign the Habit to. */
  quests: readonly Quest[];
  onClose: () => void;
}) {
  const ids = useId();
  const [tab, setTab] = useState<TabId>("calendar");
  const [editDirty, setEditDirty] = useState(false);
  // A bottom sheet slides away before it unmounts; the desktop modal closes at once.
  const [closing, setClosing] = useState(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (exitTimer.current !== null) clearTimeout(exitTimer.current);
    },
    []
  );
  const dismiss = () => {
    if (exitTimer.current !== null) return;
    if (!sheetExitPlays()) {
      close();
      return;
    }
    setClosing(true);
    exitTimer.current = setTimeout(close, SHEET_EXIT_MS);
  };
  const onClose = () => {
    if (confirmDiscard(tab === "edit" && editDirty)) dismiss();
  };
  /** Switches tab (asking first over unsaved edits); false when it stayed. */
  const selectTab = (next: TabId): boolean => {
    if (next === tab) return true;
    if (!confirmDiscard(tab === "edit" && editDirty)) return false;
    setEditDirty(false);
    setTab(next);
    return true;
  };
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const pressOnBackdrop = useRef(false);
  const { dialogRef, onKeyDown } = useModalDialog<HTMLDivElement>({ onClose, initialFocusRef: closeRef });
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  /** Arrow keys, Home and End move between the tabs (roving tabindex), as in the Guide. */
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = TABS.length;
    const target =
      e.key === "ArrowRight"
        ? TABS[(index + 1) % count]
        : e.key === "ArrowLeft"
        ? TABS[(index - 1 + count) % count]
        : e.key === "Home"
        ? TABS[0]
        : e.key === "End"
        ? TABS[count - 1]
        : null;
    if (!target) return;
    e.preventDefault();
    if (selectTab(target.id)) tabRefs.current[target.id]?.focus();
  };
  const exitTransition = `opacity ${SHEET_EXIT_MS}ms ${SHEET_EXIT_EASE}, transform ${SHEET_EXIT_MS}ms ${SHEET_EXIT_EASE}`;

  // Portalled to <body>: a Habit card is a size container, which would trap a fixed overlay.
  return createPortal(
    <div
      onMouseDown={(e) => {
        pressOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressOnBackdrop.current) onClose();
        pressOnBackdrop.current = false;
      }}
      className="hunt-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-scrim backdrop-blur-sm sm:items-start sm:p-4 sm:pt-[8vh]"
      style={closing ? { opacity: 0, pointerEvents: "none", transition: exitTransition } : undefined}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        onKeyDown={onKeyDown}
        // As a bottom sheet it keeps one height for every tab (the body scrolls inside),
        // so switching Calendar / Statistics / Edit never jumps the title and tabs.
        className="hunt-panel-enter flex h-[min(92dvh,44rem)] w-full max-w-md flex-col rounded-t-2xl border border-white/[0.1] bg-surface shadow-2xl sm:h-auto sm:max-h-[calc(92dvh-1rem)] sm:rounded-2xl"
        style={closing ? { transform: "translateY(12px)", transition: exitTransition } : undefined}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-3 pt-3 sm:px-5">
          <h2
            id={`${ids}-title`}
            title={habit.title}
            className="min-w-0 line-clamp-3 pt-1.5 text-base font-semibold leading-snug text-white [overflow-wrap:anywhere]"
          >
            {habit.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-hud-muted transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:opacity-80 coarse:h-11 coarse:w-11"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div role="tablist" aria-label="Habit views" className="mx-3 mt-2 flex shrink-0 gap-2 border-b border-white/[0.08] sm:mx-5">
          {TABS.map((t, index) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              id={`${ids}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`${ids}-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => selectTab(t.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`-mb-px min-h-9 border-b-2 px-3 text-sm transition-[color,border-color,opacity] duration-150 ease-out active:opacity-80 coarse:min-h-11 ${
                tab === t.id ? "border-accent text-white" : "border-transparent text-hud-muted hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5 sm:px-5">
        {tab === "calendar" && (
          <div id={`${ids}-panel-calendar`} role="tabpanel" aria-labelledby={`${ids}-tab-calendar`} className="pt-4">
            <HabitCalendar
              habit={habit}
              todayKey={todayKey}
              outcomeOn={summary.outcomeOn}
              amountOn={summary.amountOn}
              weekOn={summary.weekOn}
              metClass={metClass}
            />
          </div>
        )}
        {tab === "statistics" && (
          <div id={`${ids}-panel-statistics`} role="tabpanel" aria-labelledby={`${ids}-tab-statistics`} className="pt-4">
            <HabitStatistics
              habit={habit}
              todayKey={todayKey}
              score={summary.score()}
              amountOn={summary.amountOn}
              metClass={metClass}
            />
          </div>
        )}
        {tab === "edit" && (
          <div id={`${ids}-panel-edit`} role="tabpanel" aria-labelledby={`${ids}-tab-edit`} className="pt-4">
            <HabitEditForm habit={habit} todayKey={todayKey} quests={quests} onDirtyChange={setEditDirty} onSaved={dismiss} onCancel={dismiss} />
          </div>
        )}
        </div>
      </div>
    </div>,
    document.body
  );
}
