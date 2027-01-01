"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import type { Quest, Task } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { TaskNotesField } from "./TaskNotesField";
import { TaskTitleField } from "./TaskTitleField";
import { BTN_DANGER, BTN_SECONDARY, CHIP, CHIP_OFF, CHIP_ON, FIELD, FIELD_LABEL, GROWS_WITH_TEXT } from "./ui";
import { TaskChecklistEditor } from "./TaskChecklist";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { TaskReminderField } from "./TaskReminderField";
import { ErrandDayField } from "./ErrandDayField";
import { isErrand, toLocalDateKey } from "@/lib/dateUtils";

/** A dated Task that is not a habit day can carry one reminder time (habit reminders live on the Habit). */
export function hasReminderSlot(task: Task): boolean {
  return Boolean(task.scheduledDate) && !task.habitId;
}

/**
 * A task's drawer on Home: its name, notes, checklist, touch reorder, reminder,
 * quest (an Errand's day instead, ADR-0011) and delete. Queue rows, Other work rows and the Next up card open the
 * same drawer under a HeightReveal.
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
      className="cursor-auto space-y-4 border-t border-white/[0.06] bg-sunken px-5 py-4"
    >
      <label className="block space-y-1.5">
        <span className={FIELD_LABEL}>Task name</span>
        <TaskTitleField key={task.id} taskId={task.id} title={task.title} className={FIELD} />
      </label>

      <label className="block space-y-1.5">
        <span className={FIELD_LABEL}>Notes</span>
        <TaskNotesField
          key={task.id}
          taskId={task.id}
          notes={task.notes}
          rows={2}
          placeholder="Add notes..."
          aria-label={`Notes for ${task.title}`}
          className={`${FIELD} ${GROWS_WITH_TEXT} min-h-[calc(2lh+1.125rem)] resize-y leading-relaxed`}
        />
      </label>

      <TaskChecklistEditor task={task} />
      {/* Touch screens can't drag rows or press Alt+↑/↓. */}
      {(onMoveUp || onMoveDown) && (
        <div className="hidden items-center gap-2 text-xs hoverless:flex">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={!onMoveUp}
            className={BTN_SECONDARY}
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            Move up
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={!onMoveDown}
            className={BTN_SECONDARY}
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            Move down
          </button>
        </div>
      )}
      {hasReminderSlot(task) && (
        <TaskReminderField taskId={task.id} taskTitle={task.title} reminderTime={task.reminderTime} />
      )}

      {isErrand(task) ? (
        <ErrandDayField
          value={task.scheduledDate}
          todayKey={toLocalDateKey()}
          onChange={(dateKey) => updateTask(task.id, { scheduledDate: dateKey })}
        />
      ) : (
      <div className="space-y-1.5">
        <span className={FIELD_LABEL}>Quest</span>
        <div role="group" aria-label="Quest" className="flex min-w-0 flex-wrap items-center gap-2">
          {activeQuests.map((q) => {
            const qStyle = accentStyle(q.accentColor);
            const isCurrentQuest = task.questId === q.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => updateTask(task.id, { questId: q.id })}
                aria-pressed={isCurrentQuest}
                className={`${CHIP} ${isCurrentQuest ? CHIP_ON : CHIP_OFF}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${qStyle.bg}`} />
                <span className="truncate" title={q.title}>
                  {q.title}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => updateTask(task.id, { questId: null })}
            aria-pressed={task.questId === null}
            className={`${CHIP} ${task.questId === null ? CHIP_ON : CHIP_OFF}`}
          >
            Other work
          </button>
        </div>
      </div>
      )}

      <div className="flex justify-end border-t border-white/[0.06] pt-3">
        <ConfirmDeleteButton
          label="Delete task"
          onConfirm={() => deleteTask(task.id)}
          className={BTN_DANGER}
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete</span>
        </ConfirmDeleteButton>
      </div>
    </div>
  );
}
