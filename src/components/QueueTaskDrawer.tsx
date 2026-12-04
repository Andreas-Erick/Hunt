"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import type { Quest, Task } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { TaskNotesField } from "./TaskNotesField";
import { TaskChecklistEditor } from "./TaskChecklist";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { TaskReminderField } from "./TaskReminderField";

/** A dated Task that is not a habit day can carry one reminder time (habit reminders live on the Habit). */
export function hasReminderSlot(task: Task): boolean {
  return Boolean(task.scheduledDate) && !task.habitId;
}

/**
 * A queue task's notes & options drawer (notes, checklist, touch reorder,
 * reminder, move to quest, delete). Home's queue rows and its Next up card
 * open the same drawer under a HeightReveal.
 */
export function QueueTaskDrawer({
  task,
  activeQuests,
  onMoveUp,
  onMoveDown,
  onClose,
}: {
  task: Task;
  activeQuests: Quest[];
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** Escape inside the drawer. */
  onClose: () => void;
}) {
  const { updateTask, deleteTask } = useCommandStore(
    useShallow((s) => ({ updateTask: s.updateTask, deleteTask: s.deleteTask }))
  );
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      // cursor-auto: the row's grab cursor is inherited, and
      // the notes field should keep its text cursor.
      className="cursor-auto border-t border-white/[0.06] bg-sunken px-6 py-4 space-y-3"
    >
      <TaskNotesField
        key={task.id}
        taskId={task.id}
        notes={task.notes}
        rows={2}
        placeholder="Add session notes..."
        aria-label={`Notes for ${task.title}`}
        className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-neutral-200 placeholder:text-hud-muted focus:border-accent/50 focus:outline-none"
      />

      <TaskChecklistEditor task={task} />
      {/* Touch screens can't drag rows or press Alt+↑/↓. */}
      {(onMoveUp || onMoveDown) && (
        <div className="hidden items-center gap-2 text-xs hoverless:flex">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={!onMoveUp}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-neutral-300 transition-colors duration-150 ease-out active:opacity-80 disabled:opacity-40"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            Move up
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={!onMoveDown}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-neutral-300 transition-colors duration-150 ease-out active:opacity-80 disabled:opacity-40"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            Move down
          </button>
        </div>
      )}
      {hasReminderSlot(task) && (
        <TaskReminderField taskId={task.id} taskTitle={task.title} reminderTime={task.reminderTime} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {activeQuests.map((q) => {
            const qStyle = accentStyle(q.accentColor);
            const isCurrentQuest = task.questId === q.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => updateTask(task.id, { questId: q.id })}
                aria-pressed={isCurrentQuest}
                className={`flex min-h-8 coarse:min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors duration-150 ease-out active:opacity-80 ${
                  isCurrentQuest
                    ? "border-white/25 bg-white/10 text-white"
                    : "border-transparent text-hud-muted hover:text-neutral-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${qStyle.bg}`}
                />
                <span className="truncate" title={q.title}>
                  {q.title}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => updateTask(task.id, { questId: null })}
            className="min-h-8 coarse:min-h-11 rounded-full px-3 py-1.5 text-hud-muted hover:text-neutral-300 transition-colors duration-150 ease-out active:opacity-80"
          >
            Move to Other
          </button>
        </div>

        <ConfirmDeleteButton
          label="Delete task"
          onConfirm={() => deleteTask(task.id)}
          className="-my-1.5 -mr-2 flex min-h-8 coarse:min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-hud-muted hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete</span>
        </ConfirmDeleteButton>
      </div>
    </div>
  );
}
