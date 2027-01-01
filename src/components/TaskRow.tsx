"use client";

import React from "react";
import { motion } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { Check, ChevronDown, Pause, Play, Repeat, Trash2 } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import { formatChronoMMSS, formatLoggedTime, isErrand } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";
import { hudAudio } from "@/lib/hudAudio";
import {
  SETTLING_COMPLETED_CARD_CLASS,
  reopenDotBgClass,
} from "@/lib/taskCompletionMotion";
import { useCommandStore } from "@/store/useCommandStore";
import { ChecklistProgressBadge } from "./TaskChecklist";
import { ConfirmDeleteButton, ROW_DELETE_CLASS } from "./ConfirmDeleteButton";
import type { QueueRowReorderHandlers } from "./useQueueReorder";
import { HeightReveal } from "./HeightReveal";
import { StableSlot } from "./StableSlot";
import { ReminderBadge } from "./TaskReminderField";
import { QueueTaskDrawer, hasReminderSlot } from "./QueueTaskDrawer";
import { AvoidRowSlip, useIsAvoidDay } from "./AvoidHabitControls";

interface OpenTaskRowBase {
  task: Task;
  /** This task owns the focus session (running or paused). */
  isCurrentlyActive: boolean;
  /** Seconds of the running session not yet in `accumulatedSeconds`. */
  liveSeconds: number;
  /** Arrival highlight while the completion animation plays. */
  isCompleting: boolean;
  /** Name, notes & options drawer open. */
  isExpanded: boolean;
  /** Quests offered in the drawer's "move to quest" pills. */
  activeQuests: Quest[];
  /** Bound to the drawer toggle while the drawer is open (Escape returns focus). */
  expandedToggleRef: React.RefObject<HTMLButtonElement | null>;
  onComplete: (taskId: string) => void;
  onToggleExpanded: () => void;
  /** Escape inside the drawer. */
  onCloseDrawer: () => void;
}

interface QueueTaskRowProps extends OpenTaskRowBase {
  variant: "queue";
  /** The task's quest, if it still exists. */
  quest: Quest | undefined;
  /** Home is filtered to this task's quest, so the filter already names it:
   *  the row keeps its accent bar and drops the quest name. */
  hideQuestPill?: boolean;
  /** First row of the queue. */
  isTopTask: boolean;
  /** A dragged row hovers this one. */
  isDragOver: boolean;
  reorderHandlers: QueueRowReorderHandlers;
  /** Touch reorder in the drawer (no drag or Alt+↑/↓ there); undefined at the list ends. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

interface MaintenanceTaskRowProps extends OpenTaskRowBase {
  variant: "maintenance";
}

/** An Errand (ADR-0011): no Quest, never focused, so no play button. */
interface ErrandTaskRowProps extends OpenTaskRowBase {
  variant: "errand";
}

interface CompletedTaskRowProps {
  variant: "completed";
  task: Task;
  quest: Quest | undefined;
  /** Settling-in highlight right after completion. */
  isJustCompleted: boolean;
}

export type TaskRowProps =
  | QueueTaskRowProps
  | MaintenanceTaskRowProps
  | ErrandTaskRowProps
  | CompletedTaskRowProps;

/** Small "Daily" badge of a task materialized from a habit. */
export function DailyHabitBadge() {
  return (
    <span
      title="Daily habit"
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-hud-muted"
    >
      <Repeat className="h-3 w-3" aria-hidden="true" />
      <span>Daily</span>
    </span>
  );
}

/** A quest's dot and name, as a row's quiet meta label. */
export function QuestLabel({ title, dotClass }: { title: string; dotClass: string }) {
  return (
    <span className="flex min-w-0 max-w-[14rem] items-center gap-1.5 text-xs text-neutral-300">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
      <span className="truncate" title={title}>
        {title}
      </span>
    </span>
  );
}

/** Time already logged on a task ("50m logged"); nothing when none. */
export function LoggedTimeLabel({ seconds, className = "" }: { seconds: number; className?: string }) {
  const label = formatLoggedTime(seconds);
  if (!label) return null;
  return (
    <span className={`shrink-0 whitespace-nowrap text-xs tabular-nums text-hud-muted ${className}`}>
      {label} logged
    </span>
  );
}

/** Icon-only row delete (two-step) of a Completed row. */
function RowDeleteButton({ onConfirm }: { onConfirm: () => void }) {
  return (
    <ConfirmDeleteButton
      label="Delete task"
      onConfirm={onConfirm}
      className={ROW_DELETE_CLASS}
    >
      <Trash2 className="h-4 w-4" />
    </ConfirmDeleteButton>
  );
}

const TICK_CLASS =
  "relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border before:absolute before:-inset-3 before:content-[''] transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-90 active:opacity-80";

const ROW_ICON_BUTTON =
  "flex h-8 w-8 coarse:h-11 coarse:w-11 shrink-0 items-center justify-center rounded-lg transition-[color,background-color,opacity] duration-150 ease-out active:opacity-80";

/**
 * One task row on Home. `variant` picks the list it sits in:
 * - `queue`: a quest task (draggable, Alt+↑/↓ reorder)
 * - `maintenance`: an Other work task
 * - `errand`: an Errand (no play button: never focused)
 * - `completed`: a task completed today (reopen, settling highlight)
 *
 * An open row is one line: the tick, the title, its meta, then Start focus
 * and the drawer toggle. Pressing the title opens the drawer (name, notes,
 * checklist, reminder, quest, delete); only the play button starts a session.
 */
export function TaskRow(props: TaskRowProps) {
  switch (props.variant) {
    case "queue":
      return <OpenTaskRow {...props} />;
    case "maintenance":
    case "errand":
      return <OpenTaskRow {...props} />;
    case "completed":
      return <CompletedTaskRow {...props} />;
  }
}

function OpenTaskRow(props: QueueTaskRowProps | MaintenanceTaskRowProps | ErrandTaskRowProps) {
  const {
    task,
    isCurrentlyActive,
    liveSeconds,
    isCompleting,
    isExpanded,
    activeQuests,
    expandedToggleRef,
    onComplete,
    onToggleExpanded,
    onCloseDrawer,
  } = props;
  const inQueue = props.variant === "queue";
  const errand = props.variant === "errand";
  const quest = inQueue ? props.quest : undefined;
  const showQuest = inQueue && quest && !props.hideQuestPill;
  const isDragOver = inQueue && props.isDragOver;

  const { isRunning, initializeFocus, suspendTimer } = useCommandStore(
    useShallow((s) => ({
      isRunning: s.isRunning,
      initializeFocus: s.initializeFocus,
      suspendTimer: s.suspendTimer,
    }))
  );
  const startFocus = () => {
    hudAudio.playLockOn();
    initializeFocus(task.id);
  };
  const style = accentStyle(quest?.accentColor ?? (inQueue ? "cyan" : "slate"));
  const taskTotalSec =
    (task.accumulatedSeconds || 0) + (isCurrentlyActive ? liveSeconds : 0);
  const avoidDay = useIsAvoidDay(task);
  const running = isCurrentlyActive && isRunning;

  return (
    <div
      data-testid="task-row"
      data-task-id={task.id}
      {...(inQueue ? props.reorderHandlers : {})}
      // Not draggable while the drawer is open, so selecting text or placing
      // the caret in a field never starts a drag.
      draggable={inQueue ? !isExpanded : undefined}
      className={`group relative overflow-hidden rounded-xl border transition-colors duration-200 ${
        inQueue && !isExpanded ? "cursor-grab active:cursor-grabbing " : ""
      }${
        isDragOver
          ? "border-white/40 bg-raised"
          : isExpanded
          ? "border-white/[0.16] bg-surface"
          : "border-white/[0.07] bg-surface hover:border-white/[0.16]"
      }`}
    >
      <div
        className={`absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r-full ${inQueue ? style.bg : "bg-neutral-600"}`}
      />

      <div className="flex items-start gap-3 py-2 pl-5 pr-2 coarse:py-1">
        {/* The tick (an Avoid day has a labelled Slip button in the meta instead). */}
        {!avoidDay && (
          <span className="flex h-8 shrink-0 items-center coarse:h-11">
            <button
              type="button"
              onClick={(e) => {
                // The second click of a double-click would hit
                // the next row, which slides up under the cursor.
                if (e.detail > 1) return;
                onComplete(task.id);
              }}
              title="Mark complete"
              aria-label="Mark complete"
              className={`${TICK_CLASS} ${
                isCompleting
                  ? `${inQueue ? style.bg : "bg-slate-400"} border-transparent text-black`
                  : "border-white/40 text-transparent hover:border-success hover:text-success"
              }`}
            >
              <Check className="h-3 w-3" />
            </button>
          </span>
        )}

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5">
          <button
            type="button"
            data-task-title="true"
            onClick={onToggleExpanded}
            aria-expanded={isExpanded}
            aria-keyshortcuts={inQueue ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
            // Clamped in both states: the drawer's Task name field holds the full title, and
            // unclamping on open would grow the row instantly while the drawer slides.
            className="min-h-8 coarse:min-h-11 min-w-0 flex-1 basis-56 cursor-pointer break-words py-1 text-left text-sm font-medium leading-snug text-white [overflow-wrap:anywhere] transition-colors duration-150 ease-out hover:text-accent active:opacity-80 line-clamp-2"
          >
            {task.title}
          </button>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1">
            {showQuest && <QuestLabel title={quest.title} dotClass={style.bg} />}
            {avoidDay ? (
              <AvoidRowSlip title={task.title} onSlip={() => onComplete(task.id)} />
            ) : (
              task.habitId && <DailyHabitBadge />
            )}
            <ChecklistProgressBadge task={task} />
            {hasReminderSlot(task) && task.reminderTime && <ReminderBadge time={task.reminderTime} />}
            {/* Pause swaps the live clock for "Xm logged" in place: both sit in one
                cell, so the row never rewraps (NextUpCard does the same). */}
            {(running || taskTotalSec > 0) && (
            <StableSlot
              className="shrink-0"
              active={running ? "live" : "logged"}
              states={{
                live: (
                  <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-xs tabular-nums text-success">
                    <span className="h-2 w-2 rounded-full bg-success animate-pulse" aria-hidden="true" />
                    {formatChronoMMSS(taskTotalSec).formatted}
                  </span>
                ),
                logged: <LoggedTimeLabel seconds={taskTotalSec} />,
              }}
            />
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {errand || (avoidDay && !isCurrentlyActive) ? null : running ? (
            <button
              type="button"
              onClick={() => {
                hudAudio.playClick();
                suspendTimer();
              }}
              aria-label={`Pause focus: ${task.title}`}
              className={`${ROW_ICON_BUTTON} text-success hover:bg-white/[0.06]`}
            >
              <Pause className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={startFocus}
              aria-label={`Start focus: ${task.title}`}
              className={`${ROW_ICON_BUTTON} text-neutral-300 hover:bg-white/[0.06] hover:text-white`}
            >
              <Play className="h-4 w-4 fill-current" />
            </button>
          )}

          <button
            type="button"
            ref={isExpanded ? expandedToggleRef : undefined}
            onClick={onToggleExpanded}
            title="Task notes & options"
            aria-label={`Notes and options: ${task.title}`}
            aria-expanded={isExpanded}
            className={`${ROW_ICON_BUTTON} hover:bg-white/[0.06] hover:text-white ${
              isExpanded ? "text-white" : "text-hud-muted"
            }`}
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ease-out ${isExpanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Stays while the drawer is open, so opening it only pushes what is below. */}
      {task.notes && (
        // The padding is on the wrapper: on the clamped text itself the second line shows in it.
        <div className={`-mt-1 pb-2.5 pr-4 ${avoidDay ? "pl-5" : "pl-[3.25rem]"}`}>
          <p className="max-w-[70ch] line-clamp-1 break-words text-xs leading-relaxed text-hud-muted">{task.notes}</p>
        </div>
      )}

      {/* Inline name, notes & options drawer */}
      <HeightReveal show={isExpanded}>
        <QueueTaskDrawer
          task={task}
          activeQuests={activeQuests}
          onMoveUp={inQueue ? props.onMoveUp : undefined}
          onMoveDown={inQueue ? props.onMoveDown : undefined}
          onClose={onCloseDrawer}
        />
      </HeightReveal>
    </div>
  );
}

function CompletedTaskRow({
  task,
  quest,
  isJustCompleted,
}: CompletedTaskRowProps) {
  const deleteTask = useCommandStore((s) => s.deleteTask);
  const reopenTaskById = useCommandStore((s) => s.reopenTaskById);
  const style = accentStyle(quest?.accentColor ?? "slate");
  const questLabel = quest ? quest.title : isErrand(task) ? "Errand" : "Other work";

  // Only the accent bar and the check are dimmed (dimming the card took the
  // title below AA contrast). While settling in (`isJustCompleted`), the row
  // uses a solid elevated surface with a subtle success border highlight.
  return (
    <div
      data-testid="completed-task-row"
      data-task-id={task.id}
      className={`group relative overflow-hidden rounded-xl border transition-[border-color,background-color,box-shadow] duration-500 ease-out ${
        isJustCompleted
          ? SETTLING_COMPLETED_CARD_CLASS
          : "border-white/[0.05] bg-sunken/60"
      }`}
    >
      <div
        className={`absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r-full ${style.bg} opacity-40 transition-opacity duration-150 ease-out group-hover:opacity-60`}
      />

      <div className="flex items-start gap-3 py-2 pl-5 pr-2 coarse:py-1">
        <span className="flex h-8 shrink-0 items-center coarse:h-11">
          <button
            type="button"
            onClick={() => {
              hudAudio.playClick();
              reopenTaskById(task.id);
            }}
            title="Reopen task"
            aria-label="Reopen task"
            className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full before:absolute before:-inset-3 before:content-[''] ${reopenDotBgClass(style)} text-black opacity-65 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-90 group-hover:opacity-95 focus-visible:opacity-100`}
          >
            {isJustCompleted ? (
              <motion.span
                initial={{ scale: 0.72 }}
                animate={{ scale: [0.72, 1.16, 1] }}
                transition={{
                  duration: 0.26,
                  ease: [0.22, 1, 0.36, 1],
                }}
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
                  className="h-3 w-3"
                >
                  <motion.path
                    d="M20 6 9 17l-5-5"
                    strokeDasharray={24}
                    initial={{ strokeDashoffset: 24 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{
                      duration: 0.22,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                </svg>
              </motion.span>
            ) : (
              <Check className="h-3 w-3 stroke-[2.5]" />
            )}
          </button>
        </span>

        <div className="flex min-h-8 coarse:min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5">
          <div className="min-w-0 flex-1 basis-56 break-words py-1 text-sm leading-snug text-hud-muted line-through [overflow-wrap:anywhere]">
            {task.title}
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex min-w-0 max-w-[14rem] items-center gap-1.5 text-xs text-neutral-400">
              <span className={`h-2 w-2 shrink-0 rounded-full ${style.bg}`} />
              <span className="truncate" title={questLabel}>
                {questLabel}
              </span>
            </span>
            <ChecklistProgressBadge task={task} />
            <LoggedTimeLabel seconds={task.accumulatedSeconds} />
          </div>
        </div>

        <span className="flex h-8 shrink-0 items-center coarse:h-11">
          <RowDeleteButton onConfirm={() => deleteTask(task.id)} />
        </span>
      </div>
    </div>
  );
}
