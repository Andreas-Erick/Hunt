import { dateKeyFromOffset, habitTaskId, isErrand, toLocalDateKey } from "@/lib/dateUtils";
import { newChecklistItemId } from "@/lib/checklist";
import type { Habit, List, Task } from "@/lib/domainTypes";
import { correctHabitDayRow, habitStartKey, type HabitDayMark } from "@/lib/habitCalendar";
import { setHabitDayAmount } from "@/lib/habitCount";
import { habitFrequencyOn, isHabitScheduledOn, isPerWeekFrequency } from "@/lib/habitFrequency";
import { habitKindOf } from "@/lib/habitKind";
import { habitSkipRows } from "@/lib/habitSkip";
import { applyListEdit, listItemsOf } from "@/lib/lists";
import { isReminderTime } from "@/lib/reminderTime";
import { sealCutoffKey } from "@/lib/sealedHistory";
import { isDateKey } from "@/lib/syncValues";
import { MAX_LONG_TEXT_LENGTH, MAX_TASK_TITLE_LENGTH, type SyncPayload } from "@/lib/syncTypes";
import { buildHabitTaskRow, completeTaskRow, nextStamp, RANK_STEP, rankValue } from "@/lib/taskQueue";
import { clampTitle } from "@/lib/textLimits";
import { HuntError, type HuntChange } from "./huntClient";
import { isInFocus } from "./views";

/**
 * The changes the MCP tools may make: the rows to save, built by the shared
 * rules in src/lib. Anything Hunt would not allow throws a HuntError, and an
 * edit that changes nothing returns no rows. Pure. There is no delete, focus,
 * or Quest/Habit edit here on purpose (ADR-0013).
 */

/** `value` as a real calendar day; 2027-02-30 is refused. */
export function requireDateKey(value: string): string {
  if (!isDateKey(value) || dateKeyFromOffset(value, 0) !== value) {
    throw new HuntError(`"${value}" is not a real date. Use YYYY-MM-DD.`);
  }
  return value;
}

function requireReminderTime(value: string): string {
  if (!isReminderTime(value)) throw new HuntError(`"${value}" is not a time. Use 24-hour HH:MM.`);
  return value;
}

function requireTitle(value: string): string {
  const title = clampTitle(value, MAX_TASK_TITLE_LENGTH);
  if (!title) throw new HuntError("The title is empty.");
  return title;
}

function requireOpenQuest(state: SyncPayload, questId: string): string {
  const quest = state.quests.find((q) => q.id === questId);
  if (!quest) throw new HuntError(`There is no Quest with id "${questId}".`);
  if (quest.archived) throw new HuntError(`The Quest "${quest.title}" is completed, so it takes no more Tasks.`);
  return quest.id;
}

/** A Task or Errand by id; a Habit's day is changed only through logHabit. */
function requireTask(state: SyncPayload, taskId: string): Task {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw new HuntError(`There is no Task with id "${taskId}".`);
  if (task.habitId) throw new HuntError(`"${task.title}" is a Habit's day. Use log_habit for it.`);
  return task;
}

function newTaskId(state: SyncPayload, now: number): string {
  const taken = new Set([...state.tasks.map((t) => t.id), ...state.deletedTaskIds]);
  for (;;) {
    const id = `tsk-${now}-${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;
    if (!taken.has(id)) return id;
  }
}

export interface NewTask {
  title: string;
  notes?: string;
  quest_id?: string;
  date?: string;
  reminder_time?: string;
  errand: boolean;
}

/** A new Task (undated: today) or Errand (undated: no date) at the end of the queue. */
export function addTask(state: SyncPayload, input: NewTask, now: number): HuntChange {
  if (input.errand && input.quest_id) throw new HuntError("An Errand belongs to no Quest.");
  const date = input.date !== undefined ? requireDateKey(input.date) : input.errand ? undefined : toLocalDateKey(now);
  if (input.reminder_time !== undefined && !date) throw new HuntError("A reminder needs a date.");
  const openRanks = state.tasks.filter((t) => t.status === "queued" || t.status === "active").map(rankValue);
  const task: Task = {
    id: newTaskId(state, now),
    title: requireTitle(input.title),
    notes: clampTitle(input.notes ?? "", MAX_LONG_TEXT_LENGTH),
    questId: input.quest_id ? requireOpenQuest(state, input.quest_id) : null,
    status: "queued",
    rank: openRanks.reduce((max, rank) => Math.max(max, rank), 0) + RANK_STEP,
    accumulatedSeconds: 0,
    ...(input.errand ? { errand: true } : {}),
    ...(date ? { scheduledDate: date } : {}),
    ...(input.reminder_time !== undefined ? { reminderTime: requireReminderTime(input.reminder_time) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { tasks: [task] };
}

/** Fields left out stay as they are; null clears the Quest, the reminder, or an Errand's date. */
export interface TaskEdit {
  title?: string;
  notes?: string;
  quest_id?: string | null;
  date?: string | null;
  reminder_time?: string | null;
}

export function updateTask(state: SyncPayload, taskId: string, edit: TaskEdit, now: number): HuntChange {
  const task = requireTask(state, taskId);
  const next: Task = { ...task };
  if (edit.title !== undefined) next.title = requireTitle(edit.title);
  if (edit.notes !== undefined) next.notes = clampTitle(edit.notes, MAX_LONG_TEXT_LENGTH);
  if (edit.quest_id !== undefined) {
    if (edit.quest_id && isErrand(task)) throw new HuntError("An Errand belongs to no Quest.");
    next.questId = edit.quest_id ? requireOpenQuest(state, edit.quest_id) : null;
  }
  if (edit.date === null) {
    if (!isErrand(task)) throw new HuntError("Only an Errand can have no date.");
    next.scheduledDate = undefined;
    next.reminderTime = undefined; // A reminder needs a date.
  } else if (edit.date !== undefined) {
    next.scheduledDate = requireDateKey(edit.date);
  }
  if (edit.reminder_time === null) next.reminderTime = undefined;
  else if (edit.reminder_time !== undefined) {
    if (!next.scheduledDate) throw new HuntError("A reminder needs a date.");
    next.reminderTime = requireReminderTime(edit.reminder_time);
  }
  const changed = (Object.keys(next) as (keyof Task)[]).some((key) => next[key] !== task[key]);
  return changed ? { tasks: [{ ...next, updatedAt: nextStamp(task, now) }] } : {};
}

export function setTaskDone(state: SyncPayload, taskId: string, done: boolean, now: number): HuntChange {
  const task = requireTask(state, taskId);
  if ((task.status === "completed") === done) return {};
  if (done) {
    if (isInFocus(task, state)) {
      throw new HuntError(`"${task.title}" is in focus. Finish it in Hunt, so its time is logged.`);
    }
    return { tasks: [completeTaskRow(task, now)] };
  }
  return { tasks: [{ ...task, status: "queued", completedAt: undefined, updatedAt: nextStamp(task, now) }] };
}

export const HABIT_ACTIONS = ["done", "undo", "set_amount", "slip", "undo_slip", "skip", "undo_skip"] as const;
export type HabitAction = (typeof HABIT_ACTIONS)[number];

const HABIT_MARKS: Record<Exclude<HabitAction, "set_amount">, HabitDayMark> = {
  done: "met",
  undo: "none",
  slip: "slip",
  undo_slip: "unslip",
  skip: "skipped",
  undo_skip: "none",
};

function requireActionForKind(habit: Habit, action: HabitAction, amount: number | undefined): void {
  const kind = habitKindOf(habit);
  const isSlipAction = action === "slip" || action === "undo_slip";
  if (kind === "avoid" && (action === "done" || action === "undo")) {
    throw new HuntError(`"${habit.title}" is an Avoid Habit: a day is Met unless a Slip is logged. Use slip or undo_slip.`);
  }
  if (kind !== "avoid" && isSlipAction) throw new HuntError(`"${habit.title}" is not an Avoid Habit, so it has no Slips.`);
  if (kind !== "count" && action === "set_amount") {
    throw new HuntError(`"${habit.title}" is not a Count Habit, so it has no amount.`);
  }
  if ((action === "set_amount") !== (amount !== undefined)) {
    throw new HuntError("Give an amount with set_amount, and only then.");
  }
}

/** The day a Habit is logged on: from the day it was made (and not Sealed History) up to today. */
function requireHabitDay(habit: Habit, dateKey: string, now: number): void {
  const todayKey = toLocalDateKey(now);
  if (dateKey > todayKey) throw new HuntError("A Habit can't be logged for a day to come.");
  if (dateKey < habitStartKey(habit, todayKey)) throw new HuntError(`"${habit.title}" had not begun on ${dateKey}.`);
  if (dateKey < sealCutoffKey(now)) throw new HuntError(`${dateKey} is too long ago. Correct it in Hunt's calendar.`);
  if (!isHabitScheduledOn(habit, dateKey)) throw new HuntError(`"${habit.title}" does not ask for ${dateKey}.`);
}

/** One Habit day logged or corrected, as Hunt's calendar does it; a missing day is built by its fixed id. */
export function logHabit(
  state: SyncPayload,
  input: { habit_id: string; action: HabitAction; amount?: number; date?: string },
  now: number
): HuntChange {
  const { action, amount } = input;
  const habit = state.habits?.find((h) => h.id === input.habit_id);
  if (!habit) throw new HuntError(`There is no Habit with id "${input.habit_id}".`);
  const dateKey = input.date === undefined ? toLocalDateKey(now) : requireDateKey(input.date);
  requireActionForKind(habit, action, amount);
  requireHabitDay(habit, dateKey, now);

  const id = habitTaskId(habit.id, dateKey);
  if (state.deletedTaskIds.includes(id)) throw new HuntError(`This day of "${habit.title}" was deleted in Hunt.`);
  const day = state.tasks.find((t) => t.id === id) ?? buildHabitTaskRow(habit, dateKey);
  if (isInFocus(day, state)) throw new HuntError(`"${habit.title}" is in focus. Finish it in Hunt, so its time is logged.`);

  const isSkipAction = action === "skip" || action === "undo_skip";
  if (isSkipAction && isPerWeekFrequency(habitFrequencyOn(habit, dateKey))) {
    // An N per week Habit is set aside by its whole Habit Week.
    return { tasks: habitSkipRows(habit, dateKey, state.tasks, action === "skip", now) };
  }
  // "undo" takes back a tick or a total, "undo_skip" a Skip: neither does the other's work.
  if ((action === "undo" && day.skipped) || (action === "undo_skip" && !day.skipped)) return {};
  const next =
    action === "set_amount"
      ? setHabitDayAmount(day, habit, amount ?? 0, now)
      : correctHabitDayRow(day, HABIT_MARKS[action], now, habit);
  return next === day ? {} : { tasks: [next] };
}

function requireList(state: SyncPayload, listId: string): List {
  const list = state.lists?.find((l) => l.id === listId);
  if (!list) throw new HuntError(`There is no List with id "${listId}".`);
  return list;
}

/** Adds every item or, when one is refused, none. */
export function addListItems(state: SyncPayload, listId: string, texts: readonly string[], now: number): HuntChange {
  const list = requireList(state, listId);
  let items = listItemsOf(list);
  texts.forEach((text, i) => {
    if (!text.trim()) throw new HuntError("An item is empty.");
    // `now + i` keeps the ids of one call apart.
    const next = applyListEdit({ items }, { kind: "add", id: newChecklistItemId(now + i), text });
    if (!next) throw new HuntError(`The List "${list.title}" is full. Nothing was added.`);
    items = next;
  });
  return { lists: [{ ...list, items, updatedAt: nextStamp(list, now) }] };
}

export function setListItemTicked(
  state: SyncPayload,
  listId: string,
  itemId: string,
  ticked: boolean,
  now: number
): HuntChange {
  const list = requireList(state, listId);
  const item = listItemsOf(list).find((i) => i.id === itemId);
  if (!item) throw new HuntError(`The List "${list.title}" has no item with id "${itemId}".`);
  if (item.done === ticked) return {};
  const items = applyListEdit(list, { kind: "toggle", id: itemId });
  return items ? { lists: [{ ...list, items, updatedAt: nextStamp(list, now) }] } : {};
}
