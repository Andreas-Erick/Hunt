"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { AlignLeft, Check, Pause, Play } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import { formatChronoMMSS } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";
import { hudAudio } from "@/lib/hudAudio";
import { useCommandStore } from "@/store/useCommandStore";
import { ChecklistProgressBadge } from "./TaskChecklist";
import { HeightReveal } from "./HeightReveal";
import { ReminderBadge } from "./TaskReminderField";
import { StableSlot } from "./StableSlot";
import { AvoidRowSlip, useIsAvoidDay } from "./AvoidHabitControls";
import { DailyHabitBadge } from "./TaskRow";
import { QueueTaskDrawer, hasReminderSlot } from "./QueueTaskDrawer";
import type { QueueRowReorderHandlers } from "./useQueueReorder";

interface NextUpCardProps {
  task: Task;
  /** The task's quest, if it still exists. */
  quest: Quest | undefined;
  /** Home is filtered to this task's quest, so the filter already names it. */
  hideQuestPill?: boolean;
  /** This task owns the focus session (running or paused). */
  isCurrentlyActive: boolean;
  /** Seconds of the running session not yet in `accumulatedSeconds`. */
  liveSeconds: number;
  /** Arrival highlight while the completion animation plays. */
  isCompleting: boolean;
  /** Notes & options drawer open. */
  isExpanded: boolean;
  /** A dragged row hovers this one. */
  isDragOver: boolean;
  /** Quests offered in the drawer's "move to quest" pills. */
  activeQuests: Quest[];
  /** Bound to the notes toggle while the drawer is open (Escape returns focus). */
  expandedToggleRef: React.RefObject<HTMLButtonElement | null>;
  reorderHandlers: QueueRowReorderHandlers;
  /** Touch reorder in the drawer; undefined at the list ends. */
  onMoveDown?: () => void;
  onComplete: (taskId: string) => void;
  onToggleExpanded: () => void;
  /** Escape inside the drawer. */
  onCloseDrawer: () => void;
}

/**
 * The first task of Home's quest queue, drawn larger: a "Next up" chip, the
 * quest, a big title and its description, and the view's one filled primary
 * (Start focus) beside a complete tick. It keeps the queue row's contract
 * (`data-testid="task-row"`, drag and Alt+↑/↓ reorder, the same drawer), so
 * completing it promotes the next row in its place through the usual
 * two-beat completion glide. Mirrors the phone's spotlight card.
 */
export function NextUpCard({
  task,
  quest,
  hideQuestPill = false,
  isCurrentlyActive,
  liveSeconds,
  isCompleting,
  isExpanded,
  isDragOver,
  activeQuests,
  expandedToggleRef,
  reorderHandlers,
  onMoveDown,
  onComplete,
  onToggleExpanded,
  onCloseDrawer,
}: NextUpCardProps) {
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
  const style = accentStyle(quest?.accentColor ?? "cyan");
  const totalSec =
    (task.accumulatedSeconds || 0) + (isCurrentlyActive ? liveSeconds : 0);
  const timeLabel = formatChronoMMSS(totalSec).formatted;
  const avoidDay = useIsAvoidDay(task);
  const running = isCurrentlyActive && isRunning;
  const focusState: "start" | "resume" | "running" = running
    ? "running"
    : isCurrentlyActive && totalSec > 0
    ? "resume"
    : "start";

  const startButton = (label: string) => (
    <button
      type="button"
      onClick={startFocus}
      aria-label={`${label}: ${task.title}`}
      className="flex min-h-10 coarse:min-h-11 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-black transition-[background-color,opacity,transform] duration-150 ease-out hover:bg-accent-hi active:scale-[0.98]"
    >
      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
      <span>{label}</span>
      {totalSec > 0 && (
        <span className="font-mono text-xs tabular-nums opacity-80">· {timeLabel}</span>
      )}
    </button>
  );

  return (
    <div
      data-testid="task-row"
      data-task-id={task.id}
      data-next-up="true"
      {...reorderHandlers}
      draggable={!isExpanded}
      className={`group relative overflow-hidden rounded-2xl border transition-colors duration-200 ${
        isExpanded ? "" : "cursor-grab active:cursor-grabbing "
      }${
        isDragOver
          ? "border-white/40 bg-raised"
          : "border-accent/35 bg-surface shadow-card-accent"
      }`}
    >
      <div className={`absolute bottom-4 left-0 top-4 w-1 rounded-r-full ${style.bg}`} />

      <div className="p-5 pl-6 sm:p-6 sm:pl-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="shrink-0 whitespace-nowrap rounded-md bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-white">
              Next up
            </span>
            {quest && !hideQuestPill && (
              <span className={`flex min-w-0 max-w-full items-center gap-1.5 text-xs font-medium ${style.text}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${style.bg}`} />
                <span className="truncate" title={quest.title}>
                  {quest.title}
                </span>
              </span>
            )}
            {!avoidDay && task.habitId && <DailyHabitBadge />}
            <ChecklistProgressBadge task={task} />
            {hasReminderSlot(task) && task.reminderTime && <ReminderBadge time={task.reminderTime} />}
          </div>

          <div className="shrink-0">
            <button
              type="button"
              ref={isExpanded ? expandedToggleRef : undefined}
              onClick={onToggleExpanded}
              title="Task notes & options"
              aria-expanded={isExpanded}
              className={`-m-1.5 rounded-lg p-2 coarse:p-3.5 transition-colors duration-150 ease-out active:opacity-80 ${
                task.notes || isExpanded
                  ? "text-neutral-300 hover:text-white"
                  : "text-hud-muted hover:text-neutral-300"
              }`}
            >
              <AlignLeft className="h-4 w-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          data-task-title="true"
          onClick={startFocus}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          className="mt-3 block w-full min-w-0 cursor-pointer break-words text-left text-xl font-medium leading-snug tracking-tight text-white [overflow-wrap:anywhere] [text-wrap:pretty] transition-colors duration-150 ease-out hover:text-accent active:opacity-80 sm:text-2xl"
        >
          {task.title}
        </button>

        {!isExpanded && task.notes && (
          <p className="mt-2 max-w-[70ch] line-clamp-3 break-words text-sm leading-relaxed text-hud-muted">
            {task.notes}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {avoidDay && !isCurrentlyActive ? null : (
            <StableSlot
              active={focusState}
              states={{
                start: startButton("Start focus"),
                resume: startButton("Resume focus"),
                running: (
                  <button
                    type="button"
                    onClick={() => {
                      hudAudio.playClick();
                      suspendTimer();
                    }}
                    aria-label={`Pause focus: ${task.title}`}
                    className="flex min-h-10 coarse:min-h-11 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-success/40 bg-success/10 px-5 py-2 text-sm font-semibold text-success transition-[background-color,opacity,transform] duration-150 ease-out hover:bg-success/15 active:scale-[0.98]"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-success animate-pulse" aria-hidden="true" />
                    <span>Pause</span>
                    <span className="font-mono text-xs tabular-nums opacity-80">· {timeLabel}</span>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                  </button>
                ),
              }}
            />
          )}

          {avoidDay ? (
            <AvoidRowSlip title={task.title} onSlip={() => onComplete(task.id)} />
          ) : (
            <button
              type="button"
              onClick={(e) => {
                // The second click of a double-click would land on the
                // promoted next task, which takes this card's place.
                if (e.detail > 1) return;
                onComplete(task.id);
              }}
              title="Mark complete"
              aria-label="Mark complete"
              className={`flex h-10 w-10 coarse:h-11 coarse:w-11 shrink-0 items-center justify-center rounded-full border transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-90 active:opacity-80 ${
                isCompleting
                  ? `${style.bg} border-transparent text-black`
                  : "border-white/40 text-neutral-300 hover:border-success hover:text-success"
              }`}
            >
              <Check className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <HeightReveal show={isExpanded}>
        <QueueTaskDrawer
          task={task}
          activeQuests={activeQuests}
          onMoveDown={onMoveDown}
          onClose={onCloseDrawer}
        />
      </HeightReveal>
    </div>
  );
}
