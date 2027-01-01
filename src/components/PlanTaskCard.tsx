"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Play, Repeat, Trash2 } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import { formatLoggedTime, isErrand } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";
import { hudAudio } from "@/lib/hudAudio";
import { SETTLING_COMPLETED_CARD_CLASS, reopenDotBgClass } from "@/lib/taskCompletionMotion";
import { LongText } from "./LongText";
import { ConfirmDeleteButton, ROW_DELETE_CLASS } from "./ConfirmDeleteButton";
import { RowTick } from "./RowTick";
import { useIsAvoidDay } from "./AvoidHabitControls";
import { TaskTitleField } from "./TaskTitleField";

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";
/**
 * One box for the title and its rename field: same border width, padding and
 * line, pulled out by the border + padding so the text stays aligned with the
 * Quest label. Renaming only colours the border; nothing moves.
 */
const TITLE_BOX =
  "-mx-[7px] w-[calc(100%+14px)] min-w-0 rounded-md border px-1.5 py-0.5 text-sm font-medium leading-snug coarse:min-h-11";
const MOVE_BUTTON = `flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs text-hud-muted hover:text-white ${PRESSABLE}`;

/**
 * A pending task on the Plan board: rename it (press the title), start focus on
 * it (the play button), tick it, delete it, or move it a day.
 */
export function PlanTaskCard({
  task,
  quest,
  dateKey,
  isHero,
  isRunningHere,
  isCompleting,
  isDragged,
  onDragStart,
  onDragEnd,
  onKeyDown,
  onOpen,
  onComplete,
  onDelete,
  onMove,
}: {
  task: Task;
  quest: Quest | undefined;
  dateKey: string;
  /** Today's first card (highlighted). */
  isHero: boolean;
  isRunningHere: boolean;
  isCompleting: boolean;
  isDragged: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  /** Alt+Shift+←/→ moves the task a day. */
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
  /** Start a focus session on this task. */
  onOpen: () => void;
  onComplete: () => void;
  onDelete: () => void;
  /** One day earlier (-1) or later (1): the touch equivalent of drag and Alt+Shift+arrows. */
  onMove: (step: -1 | 1) => void;
}) {
  const style = accentStyle(quest?.accentColor);
  const avoidDay = useIsAvoidDay(task);
  const questLabel = quest ? quest.title : isErrand(task) ? "Errand" : "Other";
  const [renaming, setRenaming] = useState(false);
  return (
    <div
      data-testid="task-row"
      data-task-id={task.id}
      data-date-key={dateKey}
      // Not draggable while renaming, so selecting text never starts a drag.
      draggable={!renaming}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onKeyDown={onKeyDown}
      className={`group relative overflow-hidden rounded-xl border p-3 pl-4 transition-[border-color,background-color,opacity] duration-200 ${
        renaming ? "" : "cursor-grab active:cursor-grabbing "
      }${isDragged ? "opacity-40 " : ""}${
        isHero ? "border-white/[0.18] bg-raised" : "border-white/[0.08] bg-surface hover:border-white/20"
      }`}
    >
      <div className={`absolute bottom-3 left-0 top-3 w-1 rounded-r-full ${style.bg}`} />

      {/* The quest, named above the title (colour alone would not tell quests apart). */}
      <div className={`mb-1 truncate text-xs ${quest ? style.text : "text-hud-muted"}`} title={questLabel}>
        {questLabel}
      </div>

      {renaming ? (
        <TaskTitleField
          multiline
          taskId={task.id}
          title={task.title}
          autoFocus
          aria-label={`Rename ${task.title}`}
          onBlur={() => setRenaming(false)}
          onDone={() => setRenaming(false)}
          className={`${TITLE_BOX} cursor-text border-accent/60 bg-black/40 text-white focus:outline-none`}
        />
      ) : (
        <button
          type="button"
          data-card-title
          data-task-title="true"
          onClick={() => setRenaming(true)}
          title="Rename"
          aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
          className={`${TITLE_BOX} flex cursor-text items-center border-transparent [text-wrap:pretty] text-left text-white hover:text-accent ${PRESSABLE}`}
        >
          {/* A long or unbroken title (a pasted link) wraps anywhere and stops at 3 lines, so one card
              cannot clip it or stretch a day column; the rename field shows it whole. */}
          <span className="min-w-0 line-clamp-3 [overflow-wrap:anywhere]">{task.title}</span>
        </button>
      )}

      {task.notes && (
        <LongText text={task.notes} about={task.title} lines={2} className="mt-1 text-xs" />
      )}

      {/* One line: the tick and what is logged on the left, Start focus and
          Delete on the right. An Avoid day swaps the tick for
          "Kept so far" + Log a Slip, too wide for a narrow day column, so that
          group wraps instead of squeezing the button to one word per line. */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className={`flex min-w-0 flex-1 items-center gap-2 ${avoidDay ? "flex-wrap gap-y-1.5" : ""}`}>
          <RowTick
            task={task}
            onComplete={onComplete}
            className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full border before:absolute before:-inset-2.5 coarse:before:-inset-3.5 before:content-[''] transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-90 active:opacity-80 ${
              isCompleting
                ? `${style.bg} border-transparent text-black`
                : "border-white/40 text-transparent hover:border-success hover:text-success"
            }`}
          />

          {task.habitId && (
            <span title="Daily habit" aria-label="Daily habit" className="inline-flex shrink-0 items-center text-hud-muted">
              <Repeat className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {/* Shrinks and truncates (the shared label never shrinks) so it cannot run under Start focus. */}
          {task.accumulatedSeconds > 0 && (
            <span className="min-w-0 truncate text-xs tabular-nums text-hud-muted">
              {formatLoggedTime(task.accumulatedSeconds)} logged
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isRunningHere && <span className="h-2 w-2 rounded-full bg-success animate-pulse" />}
          {/* An Errand is never focused (ADR-0011). */}
          {!avoidDay && !isErrand(task) && (
            <button
              type="button"
              onClick={() => {
                hudAudio.playLockOn();
                onOpen();
              }}
              aria-label={`Start focus: ${task.title}`}
              className={`-my-2 flex h-8 w-8 coarse:h-11 coarse:w-11 shrink-0 items-center justify-center rounded-lg text-neutral-300 hover:bg-white/[0.06] hover:text-white ${PRESSABLE}`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          )}
          {/* ROW_DELETE_CLASS: revealed on row hover for mice, always visible
              (muted) on touch, padded target. */}
          <ConfirmDeleteButton
            label="Delete task"
            onConfirm={onDelete}
            className={`${ROW_DELETE_CLASS} whitespace-nowrap text-xs`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </ConfirmDeleteButton>
        </div>
      </div>

      {/* Touch screens can't drag or press Alt+Shift+arrows: a move row instead. */}
      <div className="mt-3 hidden items-center justify-between gap-2 hoverless:flex">
        <button
          type="button"
          onClick={() => onMove(-1)}
          aria-label={`Move "${task.title}" to the previous day`}
          className={MOVE_BUTTON}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Earlier
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          aria-label={`Move "${task.title}" to the next day`}
          className={MOVE_BUTTON}
        >
          Later
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * A completed task on the Plan board: its struck-through title, the Reopen dot
 * and its quest, and a hover-revealed two-step Delete. Only the accent bar and
 * the dot are dimmed, so the title keeps AA contrast.
 */
export function PlanCompletedCard({
  task,
  quest,
  dateKey,
  isJustCompleted,
  onReopen,
  onDelete,
}: {
  task: Task;
  quest: Quest | undefined;
  dateKey: string;
  /** Settling-in highlight right after completion. */
  isJustCompleted: boolean;
  onReopen: () => void;
  onDelete: () => void;
}) {
  const style = accentStyle(quest?.accentColor);
  const questLabel = quest ? quest.title : isErrand(task) ? "Errand" : "Other";
  return (
    <div
      data-testid="task-row"
      data-task-id={task.id}
      data-completed-row="true"
      data-date-key={dateKey}
      className={`group relative overflow-hidden rounded-xl border p-3 pl-4 transition-[border-color,background-color,box-shadow] duration-500 ease-out ${
        isJustCompleted ? SETTLING_COMPLETED_CARD_CLASS : "border-white/[0.05] bg-surface/50"
      }`}
    >
      <div
        className={`absolute bottom-3 left-0 top-3 w-1 rounded-r-full ${style.bg} opacity-40 transition-opacity duration-150 ease-out group-hover:opacity-60`}
      />
      <div className="break-words text-sm text-hud-muted line-through">{task.title}</div>
      <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onReopen}
            title="Reopen task"
            aria-label="Reopen task"
            className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${reopenDotBgClass(style)} text-black opacity-65 before:absolute before:-inset-2.5 coarse:before:-inset-3.5 before:content-[''] transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-90 hover:opacity-95 focus-visible:opacity-100 active:opacity-80`}
          >
            {isJustCompleted ? (
              <motion.span
                initial={{ scale: 0.72 }}
                animate={{ scale: [0.72, 1.16, 1] }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center justify-center"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="h-2.5 w-2.5"
                >
                  <motion.path
                    d="M20 6 9 17l-5-5"
                    strokeDasharray={24}
                    initial={{ strokeDashoffset: 24 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  />
                </svg>
              </motion.span>
            ) : (
              <Check className="h-2.5 w-2.5 stroke-[2.5]" />
            )}
          </button>
          <span className="min-w-0 truncate text-xs text-hud-muted" title={questLabel}>
            {questLabel}
          </span>
        </div>

        <ConfirmDeleteButton
          label="Delete task"
          onConfirm={onDelete}
          className={`${ROW_DELETE_CLASS} whitespace-nowrap text-xs`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </ConfirmDeleteButton>
      </div>
    </div>
  );
}
