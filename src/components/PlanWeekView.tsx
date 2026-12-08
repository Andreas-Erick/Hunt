"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { reads } from "@/lib/reads";
import { useShallow } from "zustand/react/shallow";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { accentColor, accentStyle } from "@/lib/questAccents";
import { dateFromKey, dateKeyFromOffset, toLocalDateKey } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import {
  COMPLETION_HIGHLIGHT_MS,
  captureTaskCompletionScene,
  playTwoBeatTaskCompletion,
  type TaskCompletionScene,
} from "@/lib/taskCompletionMotion";
import { useTodayDateKey } from "./useTodayDateKey";
import { useTransientHighlight } from "./useTransientHighlight";
import { groupTasksByDay, NO_DAY_TASKS } from "@/lib/planBoard";
import { PlanCompletedCard, PlanTaskCard } from "./PlanTaskCard";
import { PlanDayComposer } from "./PlanDayComposer";

interface DayColumn {
  dateKey: string;
  weekdayShort: string;
  weekdayLong: string;
  dayNum: string;
  monthYear: string;
  isToday: boolean;
  isPast: boolean;
}

/** Days on the board: today and the six after it, or the same span paged by ‹ ›. */
export const PLAN_DAYS = 7;

/**
 * The visible days: PLAN_DAYS starting at today + dayOffset, so opening Plan
 * shows the week ahead (earlier days are one ‹ away). Each day is a calendar
 * step from a noon anchor, so 23- and 25-hour DST days never skip or repeat a
 * column.
 */
function buildDayColumns(todayKey: string, dayOffset: number): DayColumn[] {
  return Array.from({ length: PLAN_DAYS }, (_, i) => i).map((i) => {
    const d = dateFromKey(todayKey, dayOffset + i);
    const dateKey = toLocalDateKey(d.getTime());
    return {
      dateKey,
      weekdayShort: d.toLocaleDateString("en-US", { weekday: "short" }),
      weekdayLong: d.toLocaleDateString("en-US", { weekday: "long" }),
      dayNum: String(d.getDate()),
      monthYear: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      isToday: dateKey === todayKey,
      isPast: dateKey < todayKey,
    };
  });
}

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";
const NAV_BUTTON = `rounded-lg border border-white/10 bg-surface hover:border-white/20 hover:text-white ${PRESSABLE}`;

export function PlanWeekView() {
  const {
    activeTaskId,
    initializeFocus,
    createTask,
    updateTask,
    deleteTask,
    completeTaskById,
    reopenTaskById,
  } = useCommandStore(
    useShallow((s) => ({
      activeTaskId: s.activeTaskId,
      initializeFocus: s.initializeFocus,
      createTask: s.createTask,
      updateTask: s.updateTask,
      deleteTask: s.deleteTask,
      completeTaskById: s.completeTaskById,
      reopenTaskById: s.reopenTaskById,
    }))
  );

  const quests = useLiveQuery(reads.quests, []);
  const allTasks = useLiveQuery(reads.allTasks, []);

  // Day offset of the first column from Today (0 = Today … Today+6)
  const [dayOffset, setDayOffset] = useState(0);
  // Explicit quest choice for new tasks: undefined = default (first quest),
  // null = Other.
  const [questChoice, setQuestChoice] = useState<string | null | undefined>(
    undefined
  );
  const [inputsByDay, setInputsByDay] = useState<Record<string, string>>({});
  const [notesByDay, setNotesByDay] = useState<Record<string, string>>({});
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);
  const [justCompletedId, flashJustCompleted] = useTransientHighlight(
    COMPLETION_HIGHLIGHT_MS
  );

  // Days with an add in flight; set synchronously, so a double click or a
  // repeated Enter cannot create the task twice before React re-renders.
  const addingDaysRef = useRef<Set<string>>(new Set());
  // Keyboard reschedule (Alt+Shift+←/→): one move at a time, and the card that
  // moved gets the focus back once it renders in its new column.
  const keyboardMoveRef = useRef(false);
  const refocusRef = useRef<{ taskId: string; dateKey: string } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const questMap = React.useMemo(() => {
    const map = new Map<string, Quest>();
    quests?.forEach((q) => map.set(q.id, q));
    return map;
  }, [quests]);

  const activeQuests = React.useMemo(
    () => (quests ?? []).filter((q) => !q.archived),
    [quests]
  );

  const activeQuestMap = React.useMemo(() => {
    const map = new Map<string, Quest>();
    activeQuests.forEach((q) => map.set(q.id, q));
    return map;
  }, [activeQuests]);

  // Default quest = first active quest (never a hardcoded, completed or deleted id).
  const selectedQuestId: string | null =
    questChoice === null
      ? null
      : questChoice !== undefined && activeQuestMap.has(questChoice)
      ? questChoice
      : activeQuests[0]?.id ?? null;
  const otherSelected = quests !== undefined && selectedQuestId === null;

  const todayKey = useTodayDateKey();

  const columns = React.useMemo(
    () => buildDayColumns(todayKey, dayOffset),
    [dayOffset, todayKey]
  );

  // A card moved by keyboard is re-created in its new column; give its title
  // the focus back once the live query shows it there.
  useEffect(() => {
    const target = refocusRef.current;
    if (!target || !allTasks) return;
    const task = allTasks.find((t) => t.id === target.taskId);
    if (task && task.scheduledDate !== target.dateKey) return;
    refocusRef.current = null;
    const card = Array.from(
      boardRef.current?.querySelectorAll<HTMLElement>("[data-testid='task-row']") ?? []
    ).find(
      (el) =>
        el.dataset.taskId === target.taskId &&
        el.dataset.dateKey === target.dateKey
    );
    card?.querySelector<HTMLElement>("[data-card-title]")?.focus();
  }, [allTasks, columns]);

  const colFlowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingSceneRef = useRef<{
    colDateKey: string;
    scene: TaskCompletionScene;
  } | null>(null);

  const handleCompleteTask = (taskId: string, colDateKey: string) => {
    const task = allTasks?.find((t) => t.id === taskId);
    const quest = task?.questId ? questMap.get(task.questId) : undefined;
    const accentCss = accentColor(accentStyle(quest?.accentColor ?? "emerald"));
    const scene = captureTaskCompletionScene(
      colFlowRefs.current[colDateKey] ?? null,
      taskId,
      accentCss
    );
    pendingSceneRef.current = scene ? { colDateKey, scene } : null;
    flashJustCompleted(taskId);
    hudAudio.playComplete();
    void completeTaskById(taskId);
  };

  useLayoutEffect(() => {
    const pending = pendingSceneRef.current;
    if (!pending) return;
    const done = (allTasks ?? []).some(
      (t) => t.id === pending.scene.taskId && t.status === "completed"
    );
    if (!done) return;
    pendingSceneRef.current = null;
    return playTwoBeatTaskCompletion(
      colFlowRefs.current[pending.colDateKey] ?? null,
      pending.scene
    );
  }, [allTasks]);

  const handleAddForDay = async (dateKey: string, promoteToTop: boolean) => {
    const title = (inputsByDay[dateKey] ?? "").trim();
    const rawNotes = notesByDay[dateKey] ?? "";
    const trimmedNotes = rawNotes.trim();
    if (!title || addingDaysRef.current.has(dateKey)) return;
    hudAudio.playClick();
    addingDaysRef.current.add(dateKey);
    setInputsByDay((prev) => ({ ...prev, [dateKey]: "" }));
    setNotesByDay((prev) => ({ ...prev, [dateKey]: "" }));
    let created = false;
    try {
      // Resolves false when the local write failed (the store reports it).
      created = await createTask({
        title,
        questId: selectedQuestId,
        promoteToTop,
        scheduledDate: dateKey,
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      });
    } finally {
      addingDaysRef.current.delete(dateKey);
      // Give the title & description back unless something new was typed meanwhile.
      if (!created) {
        setInputsByDay((prev) =>
          (prev[dateKey] ?? "") === "" ? { ...prev, [dateKey]: title } : prev
        );
        setNotesByDay((prev) =>
          (prev[dateKey] ?? "") === "" ? { ...prev, [dateKey]: rawNotes } : prev
        );
      }
    }
  };

  const handleDropOnDay = async (dateKey: string) => {
    if (!draggedTaskId) return;
    const dragged = allTasks?.find((t) => t.id === draggedTaskId);
    const currentDate = dragged?.scheduledDate ?? todayKey;
    setDraggedTaskId(null);
    setDragOverDateKey(null);
    // Dropped back on its own day: nothing to write (and nothing to sync).
    if (dragged && currentDate === dateKey) return;
    hudAudio.playClick();
    await updateTask(draggedTaskId, { scheduledDate: dateKey });
  };

  /**
   * Alt+Shift+ArrowLeft / Alt+Shift+ArrowRight anywhere in a card (it bubbles up
   * from the card's buttons) moves the task one calendar day, the keyboard
   * equivalent of dragging it to the next column. Plain Alt+Arrow is the
   * browser's Back/Forward. Held keys (repeat) are ignored. A move past the
   * visible window first scrolls the window one day, so the card stays in view
   * at the edges as well.
   *
   * `fromKey` is the key of the column the card renders in, which equals
   * `task.scheduledDate ?? todayKey` and is always a well-formed key, so a
   * malformed synced date can never turn into a "NaN-NaN-NaN" write.
   */
  const handleCardKeyDown = async (
    e: React.KeyboardEvent<HTMLElement>,
    task: Task,
    fromKey: string
  ) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (step === 0 || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    await moveTaskByDays(task, fromKey, step);
  };

  /** Alt+Shift+←/→ and the touch move buttons: reschedule one day earlier or later. */
  const moveTaskByDays = async (task: Task, fromKey: string, step: -1 | 1) => {
    if (keyboardMoveRef.current) return;
    const target = dateKeyFromOffset(fromKey, step);
    hudAudio.playClick();
    keyboardMoveRef.current = true;
    refocusRef.current = { taskId: task.id, dateKey: target };
    if (!columns.some((c) => c.dateKey === target)) {
      setDayOffset((d) => d + step);
    }
    try {
      // Resolves false when the local write failed (the store reports it).
      const moved = await updateTask(task.id, { scheduledDate: target });
      if (!moved) refocusRef.current = null;
    } finally {
      keyboardMoveRef.current = false;
    }
  };

  // Regrouped only when the tasks or the day change, not on every keystroke
  // in an add box or every drag-over.
  const tasksByDay = React.useMemo(
    () => groupTasksByDay(allTasks ?? [], todayKey),
    [allTasks, todayKey]
  );

  // "Dec 8 – 14, 2026" (or "Dec 29 – Jan 4, 2027"): the days on the board.
  const rangeLabel = React.useMemo(() => {
    const first = dateFromKey(columns[0].dateKey);
    const last = dateFromKey(columns[columns.length - 1].dateKey);
    const month = (d: Date) => d.toLocaleDateString("en-US", { month: "short" });
    const lastPart =
      first.getMonth() === last.getMonth() ? String(last.getDate()) : `${month(last)} ${last.getDate()}`;
    return `${month(first)} ${first.getDate()} – ${lastPart}, ${last.getFullYear()}`;
  }, [columns]);

  const hasVisiblePendingTasks = columns.some(
    (c) => (tasksByDay.get(c.dateKey)?.pending.length ?? 0) > 0
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:py-12">
      {/* Header: title on the left, the days shown and their paging on the right
          (one row at every width: the controls never wrap apart). */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-[clamp(1.625rem,2.2vw+1rem,2.25rem)] font-medium leading-tight tracking-tight text-white">
          Plan the week
        </h1>

        {/* Right: Month Label + Today Navigation */}
        <div className="flex shrink-0 items-center gap-2">
          <span className="mr-1 whitespace-nowrap text-sm tabular-nums text-hud-muted sm:mr-2">
            {rangeLabel}
          </span>
          <button
            type="button"
            onClick={() => setDayOffset((d) => d - 1)}
            aria-label="Previous day"
            className={`${NAV_BUTTON} grid place-items-center p-2 coarse:min-h-11 coarse:min-w-11 coarse:p-3 text-neutral-400`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDayOffset(0)}
            className={`${NAV_BUTTON} px-4 py-2 coarse:min-h-11 coarse:py-3 text-xs font-medium text-white`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setDayOffset((d) => d + 1)}
            aria-label="Next day"
            className={`${NAV_BUTTON} grid place-items-center p-2 coarse:min-h-11 coarse:min-w-11 coarse:p-3 text-neutral-400`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Which quest a task added below joins. Its own row, so it never crowds the title. */}
      <div className="mb-6 sm:mb-8">
          <div
            role="group"
            aria-label="Quest for new tasks"
            className="flex min-w-0 max-w-full flex-wrap items-center gap-2"
          >
            {/* Visible, so the pills don't read as a board filter. */}
            <span aria-hidden="true" className="text-xs text-hud-muted">
              New tasks go to
            </span>
            {activeQuests.map((q) => {
              const st = accentStyle(q.accentColor);
              const isSelected = selectedQuestId === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    hudAudio.playClick();
                    setQuestChoice(q.id);
                  }}
                  aria-pressed={isSelected}
                  className={`flex min-h-8 coarse:min-h-11 min-w-0 max-w-full sm:max-w-[200px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ${PRESSABLE} ${
                    isSelected
                      ? "bg-white/10 text-white"
                      : "text-neutral-400 hover:text-neutral-200"
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${st.bg}`} />
                  <span className="truncate" title={q.title}>
                    {q.title}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                hudAudio.playClick();
                setQuestChoice(null);
              }}
              aria-pressed={otherSelected}
              className={`flex min-h-8 coarse:min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ${PRESSABLE} ${
                otherSelected
                  ? "bg-white/10 text-white"
                  : "text-hud-muted hover:text-neutral-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-neutral-500" />
              <span>Other</span>
            </button>
          </div>
      </div>

      {/* The board: one column per day. On a phone-width screen the days stack.
          From `sm` up they sit in one row whose columns are sized so a whole
          number of days fits (2, 3, 4, 5, then 6 at the page's full width, where
          a seventh would be too narrow to read); the rest scroll sideways, and
          ‹ › page the days. */}
      <div
        ref={boardRef}
        data-testid="plan-board"
        className="no-scrollbar grid grid-cols-1 gap-3 sm:-mx-1 sm:auto-cols-[calc((100%-0.75rem)/2)] sm:grid-flow-col sm:grid-cols-none sm:overflow-x-auto sm:px-1 sm:py-1 md:auto-cols-[calc((100%-1.5rem)/3)] lg:auto-cols-[calc((100%-2.25rem)/4)] xl:auto-cols-[calc((100%-3rem)/5)] 2xl:auto-cols-[calc((100%-3.75rem)/6)]"
      >
        {columns.map((col) => {
          const { pending: pendingDayTasks, completed: completedDayTasks } =
            tasksByDay.get(col.dateKey) ?? NO_DAY_TASKS;
          const isDragTarget = dragOverDateKey === col.dateKey;
          const dayInput = inputsByDay[col.dateKey] ?? "";

          return (
            <div
              key={col.dateKey}
              data-testid="day-column"
              data-date-key={col.dateKey}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverDateKey(col.dateKey);
              }}
              onDragLeave={(e) => {
                // Crossing into a child fires dragleave too; only clear the
                // highlight when the pointer really leaves the column.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverDateKey(null);
                }
              }}
              onDrop={() => handleDropOnDay(col.dateKey)}
              className={`flex min-h-[160px] sm:min-h-[420px] min-w-0 flex-col rounded-2xl border p-3 transition-colors ${
                isDragTarget
                  ? "border-accent/50 bg-raised"
                  : col.isToday
                  ? "border-white/[0.14] bg-surface"
                  : "border-white/[0.06] bg-sunken"
              }`}
            >
              {/* Day Column Header */}
              <div className="mb-3 px-1">
                <div className="flex items-baseline gap-1.5 text-sm">
                  <span
                    className={
                      col.isToday
                        ? "font-semibold text-white"
                        : "font-medium text-hud-muted"
                    }
                  >
                    {col.weekdayShort}
                  </span>
                  <span
                    className={`tabular-nums ${
                      col.isToday
                        ? "font-semibold text-now"
                        : "text-hud-muted"
                    }`}
                  >
                    {col.dayNum}
                  </span>
                  {col.isToday && <span className="ml-auto text-xs font-medium text-now">Today</span>}
                </div>
              </div>

              {!col.isPast && (
                <PlanDayComposer
                  weekdayLong={col.weekdayLong}
                  title={dayInput}
                  notes={notesByDay[col.dateKey] ?? ""}
                  onTitleChange={(value) => setInputsByDay((prev) => ({ ...prev, [col.dateKey]: value }))}
                  onNotesChange={(value) => setNotesByDay((prev) => ({ ...prev, [col.dateKey]: value }))}
                  onAdd={(promoteToTop) => void handleAddForDay(col.dateKey, promoteToTop)}
                />
              )}

              {/* A past day has no add box; say so instead of a blank column. */}
              {col.isPast &&
                allTasks !== undefined &&
                pendingDayTasks.length + completedDayTasks.length === 0 && (
                <div className="px-1 text-xs text-hud-muted">Nothing planned</div>
              )}

              {/* Loading: one card-shaped placeholder per day, as Home does. */}
              {allTasks === undefined && (
                <div
                  aria-hidden="true"
                  className="h-24 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.02]"
                />
              )}

              {/* Pending & Completed Tasks in this Day Column */}
              <div
                ref={(el) => {
                  colFlowRefs.current[col.dateKey] = el;
                }}
                className="relative space-y-2"
              >
                {pendingDayTasks.map((task, idx) => (
                  <PlanTaskCard
                    key={task.id}
                    task={task}
                    quest={task.questId ? questMap.get(task.questId) : undefined}
                    dateKey={col.dateKey}
                    isHero={col.isToday && idx === 0}
                    isRunningHere={activeTaskId === task.id}
                    isCompleting={justCompletedId === task.id}
                    isDragged={draggedTaskId === task.id}
                    onDragStart={() => setDraggedTaskId(task.id)}
                    onDragEnd={() => {
                      setDraggedTaskId(null);
                      setDragOverDateKey(null);
                    }}
                    onKeyDown={(e) => void handleCardKeyDown(e, task, col.dateKey)}
                    onOpen={() => initializeFocus(task.id)}
                    onComplete={() => handleCompleteTask(task.id, col.dateKey)}
                    onDelete={() => deleteTask(task.id)}
                    onMove={(step) => void moveTaskByDays(task, col.dateKey, step)}
                  />
                ))}

                {/* Completed Tasks in this Day Column. Only the accent bar and
                    the check are dimmed, so the title keeps AA contrast. */}
                {completedDayTasks.length > 0 && (
                  <div
                    data-flow-key="completed-header"
                    className="px-1 pt-2 text-xs font-semibold text-hud-muted"
                  >
                    Completed
                  </div>
                )}
                {completedDayTasks.map((task) => (
                  <PlanCompletedCard
                    key={task.id}
                    task={task}
                    quest={task.questId ? questMap.get(task.questId) : undefined}
                    dateKey={col.dateKey}
                    isJustCompleted={justCompletedId === task.id}
                    onReopen={() => reopenTaskById(task.id)}
                    onDelete={() => deleteTask(task.id)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {hasVisiblePendingTasks && (
        <p className="mt-4 text-center text-xs text-hud-muted hoverless:hidden">
          Alt+Shift+←/→ moves a task to the previous or next day
        </p>
      )}
    </div>
  );
}
