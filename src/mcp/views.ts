import {
  compareQuestSlot,
  dateKeyFromOffset,
  formatLoggedTime,
  isErrand,
  isOpenTask,
  isTaskVisibleToday,
  toLocalDateKey,
} from "@/lib/dateUtils";
import type { Habit, List, Quest, Task } from "@/lib/domainTypes";
import { checklistOf } from "@/lib/checklist";
import { completionDateKey, summarizeHabitDays, type HabitDaySummary } from "@/lib/habitDay";
import { habitStartKey } from "@/lib/habitCalendar";
import { isEndedHabit } from "@/lib/habitEnd";
import { habitFrequencyLabel, habitFrequencyOn, isHabitScheduledOn } from "@/lib/habitFrequency";
import { habitSuccessRateLabel, habitWeekStrip } from "@/lib/habitInsight";
import { avoidDayLabel, countProgressLabel, habitDaySlips, habitKindOf } from "@/lib/habitKind";
import { listItemsOf, listProgress } from "@/lib/lists";
import { computeQuestWeekProgress } from "@/lib/questProgress";
import { buildHorizonWindow, computePeriodReport, type ReviewHorizon } from "@/lib/reviewAnalytics";
import { compareRank, type SyncPayload } from "@/lib/syncTypes";

/**
 * What the MCP tools show, in the words of GLOSSARY.md. Every rule (open,
 * Outcome, Streak, Last 7 days, Review) is the shared one in src/lib, so the
 * numbers match the app. Pure. Undefined fields are left out of the JSON.
 */

const hours = (seconds: number) => Math.round((seconds / 3600) * 100) / 100;

export function taskView(task: Task, state: SyncPayload) {
  const quest = task.questId ? state.quests.find((q) => q.id === task.questId) : undefined;
  const checklist = checklistOf(task);
  return {
    id: task.id,
    title: task.title,
    state: task.status === "completed" ? "done" : isInFocus(task, state) ? "in focus" : "open",
    errand: isErrand(task) || undefined,
    habit_id: task.habitId,
    quest: quest && { id: quest.id, title: quest.title },
    date: task.scheduledDate ?? undefined,
    reminder_time: task.reminderTime,
    time_logged: formatLoggedTime(task.accumulatedSeconds) || undefined,
    notes: task.notes || undefined,
    checklist: checklist.length ? checklist.map(({ text, done }) => ({ text, done })) : undefined,
  };
}

/** Whether the focus timer holds this Task, running or paused. */
export function isInFocus(task: Task, state: SyncPayload): boolean {
  return task.status === "active" || (task.status !== "completed" && state.activeFocus.activeTaskId === task.id);
}

/** Tasks and Errands (no Habit days) that belong to `dateKey`: open ones, then those done that day. */
function dayTasks(state: SyncPayload, dateKey: string, todayKey: string) {
  const own = state.tasks.filter((t) => !t.habitId).sort(compareRank);
  const open = own.filter(
    (t) =>
      isOpenTask(t, todayKey) &&
      // Undone work rolls over to today, so it is shown there and not on its old day.
      (dateKey === todayKey ? isTaskVisibleToday(t, todayKey) : dateKey > todayKey && t.scheduledDate === dateKey)
  );
  const done = own.filter((t) => completionDateKey(t) === dateKey);
  const show = (rows: Task[], errand: boolean) => rows.filter((t) => isErrand(t) === errand).map((t) => taskView(t, state));
  return {
    open_tasks: show(open, false),
    open_errands: show(open, true),
    done: done.map((t) => taskView(t, state)),
  };
}

function loggedOn(state: SyncPayload, dateKey: string): number {
  return state.timeLogs.reduce((sum, l) => (l.dateKey === dateKey ? sum + (l.durationSeconds || 0) : sum), 0);
}

const summaries = (state: SyncPayload, todayKey: string) =>
  summarizeHabitDays(state.tasks, todayKey, state.habits ?? []).summaryFor;

function habitProgress(habit: Habit, summary: HabitDaySummary, dateKey: string, state: SyncPayload): string | undefined {
  const kind = habitKindOf(habit);
  if (kind === "count") return countProgressLabel(habit, summary.amountOn(dateKey));
  if (kind !== "avoid") return undefined;
  const day = state.tasks.find((t) => t.habitId === habit.id && t.scheduledDate === dateKey);
  return avoidDayLabel(habitDaySlips(day));
}

/** One Habit's day: its Outcome, and its Habit Week's for an N per week Habit. */
export function habitDayView(
  habit: Habit,
  state: SyncPayload,
  dateKey: string,
  now: number,
  summaryFor = summaries(state, toLocalDateKey(now))
) {
  const todayKey = toLocalDateKey(now);
  const summary = summaryFor(habit.id);
  const week = summary.weekOn(dateKey);
  return {
    id: habit.id,
    title: habit.title,
    kind: habitKindOf(habit),
    date: dateKey,
    outcome: summary.outcomeOn(dateKey) ?? undefined,
    progress: dateKey <= todayKey ? habitProgress(habit, summary, dateKey, state) : undefined,
    habit_week: week ? { met: week.met, target: week.target, outcome: week.outcome ?? undefined } : undefined,
  };
}

export function dayView(state: SyncPayload, dateKey: string, now: number) {
  const todayKey = toLocalDateKey(now);
  const focused = state.activeFocus.activeTaskId;
  const focusTask = focused ? state.tasks.find((t) => t.id === focused) : undefined;
  const habits = (state.habits ?? []).filter(
    (h) => dateKey >= habitStartKey(h, todayKey) && isHabitScheduledOn(h, dateKey)
  );
  const summaryFor = summaries(state, todayKey);
  return {
    date: dateKey,
    today: todayKey,
    focus:
      dateKey === todayKey && focusTask
        ? { task_id: focusTask.id, title: focusTask.title, running: state.activeFocus.isRunning }
        : undefined,
    hours_logged: hours(loggedOn(state, dateKey)),
    ...dayTasks(state, dateKey, todayKey),
    habits: habits.sort(compareRank).map((h) => habitDayView(h, state, dateKey, now, summaryFor)),
  };
}

/** Seven days of Tasks and Errands from `startKey`. */
export function weekView(state: SyncPayload, startKey: string, now: number) {
  const todayKey = toLocalDateKey(now);
  return {
    today: todayKey,
    days: Array.from({ length: 7 }, (_, i) => {
      const date = dateKeyFromOffset(startKey, i);
      return { date, hours_logged: hours(loggedOn(state, date)), ...dayTasks(state, date, todayKey) };
    }),
  };
}

export interface TaskSearch {
  text?: string;
  quest_id?: string;
  state: "open" | "done" | "any";
  errands_only: boolean;
  limit: number;
}

/** Tasks and Errands by title, notes, Quest or state; open ones in queue order, then the latest done. */
export function findTasks(state: SyncPayload, search: TaskSearch, now: number) {
  const todayKey = toLocalDateKey(now);
  const needle = search.text?.trim().toLowerCase();
  const matches = state.tasks.filter((t) => {
    if (t.habitId) return false;
    const done = t.status === "completed";
    if (!done && !isOpenTask(t, todayKey)) return false;
    if (search.state !== "any" && done !== (search.state === "done")) return false;
    if (search.errands_only && !isErrand(t)) return false;
    if (search.quest_id && t.questId !== search.quest_id) return false;
    return !needle || `${t.title}\n${t.notes ?? ""}`.toLowerCase().includes(needle);
  });
  const open = matches.filter((t) => t.status !== "completed").sort(compareRank);
  const done = matches
    .filter((t) => t.status === "completed")
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  return {
    total: matches.length,
    tasks: [...open, ...done].slice(0, search.limit).map((t) => taskView(t, state)),
  };
}

export function questsView(state: SyncPayload, includeCompleted: boolean, now: number) {
  const todayKey = toLocalDateKey(now);
  const progress = computeQuestWeekProgress({ quests: state.quests, logs: state.timeLogs, todayKey });
  const view = (quest: Quest) => {
    const week = progress.forQuest(quest);
    return {
      id: quest.id,
      title: quest.title,
      description: quest.description || undefined,
      completed: quest.archived || undefined,
      hours_today: hours(week.todaySeconds),
      hours_last_7_days: hours(week.weekSeconds),
      weekly_target_hours: week.targetHours,
      percent_of_target: week.pct,
      open_tasks: state.tasks.filter((t) => !t.habitId && t.questId === quest.id && isOpenTask(t, todayKey)).length,
    };
  };
  return {
    quests: state.quests
      .filter((q) => includeCompleted || !q.archived)
      .sort(compareQuestSlot)
      .map(view),
  };
}

export function habitsView(state: SyncPayload, now: number) {
  const todayKey = toLocalDateKey(now);
  const summaryFor = summaries(state, todayKey);
  return {
    today: todayKey,
    habits: [...(state.habits ?? [])].sort(compareRank).map((habit) => {
      const summary = summaryFor(habit.id);
      const startKey = habitStartKey(habit, todayKey);
      const quest = habit.questId ? state.quests.find((q) => q.id === habit.questId) : undefined;
      return {
        ...habitDayView(habit, state, todayKey, now, summaryFor),
        notes: habit.notes || undefined,
        quest: quest && { id: quest.id, title: quest.title },
        frequency: habitFrequencyLabel(habitFrequencyOn(habit, todayKey)),
        ended: isEndedHabit(habit, todayKey) || undefined,
        end_date: habit.endDate,
        streak: { length: summary.streak, unit: summary.streakUnit },
        success_rate: habitSuccessRateLabel(summary.successRate()) ?? undefined,
        habit_score: summary.score() ?? undefined,
        last_7_days: habitWeekStrip(todayKey, (day) => (day < startKey ? null : summary.outcomeOn(day))).map(
          ({ dayKey, outcome }) => ({ date: dayKey, outcome: outcome ?? "none" })
        ),
      };
    }),
  };
}

export function listView(list: List) {
  const { done, total } = listProgress(list);
  return {
    id: list.id,
    title: list.title,
    ticked: `${done} of ${total}`,
    items: listItemsOf(list).map(({ id, text, done: ticked }) => ({ id, text, ticked })),
  };
}

export function listsView(state: SyncPayload) {
  return { lists: [...(state.lists ?? [])].sort(compareRank).map(listView) };
}

/** Review's numbers for one period; `periodsAgo` 0 is the current one. */
export function reviewView(state: SyncPayload, horizon: ReviewHorizon, periodsAgo: number, now: number) {
  const todayKey = toLocalDateKey(now);
  const window = buildHorizonWindow(horizon, -periodsAgo, todayKey);
  const report = computePeriodReport({
    window,
    logs: state.timeLogs,
    tasks: state.tasks,
    quests: state.quests,
    scope: "ALL",
    todayKey,
  });
  return {
    from: window.startKey,
    to: window.endKey,
    hours_on_quests: hours(report.questSeconds),
    hours_on_other_work: hours(report.otherSeconds),
    target_hours: report.targetHours,
    focus_sessions: report.sessionsCount,
    longest_session_minutes: report.longestSessionMinutes,
    active_days: report.activeDaysCount,
    tasks_done: report.stepTasksCompleted,
    habit_days_done: report.habitTasksCompleted,
    quests: report.questBreakdown.map((q) => ({
      id: q.quest.id,
      title: q.quest.title,
      hours: hours(q.seconds),
      tasks_done: q.completedTasks,
      sessions: q.sessions,
    })),
    breakdown: report.buckets.map((b) => ({
      period: b.dateKey ?? b.detailLabel,
      hours_on_quests: hours(b.seconds),
      hours_on_other_work: hours(b.otherSeconds),
      tasks_done: b.completedTasks,
    })),
  };
}
