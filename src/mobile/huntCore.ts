/**
 * The shared domain core as the phone sees it. scripts/build-mobile-core.mjs
 * bundles this entry (an IIFE assigning `window.HuntCore`) into the generated
 * block of public/hunt-mobile.html and its Android asset copy, so the phone
 * runs the SAME rule implementations as the desktop and the sync server.
 *
 * Only pure modules may be exported here (no Dexie, React or browser APIs).
 * After changing anything reachable from this file run:
 *   node scripts/build-mobile-core.mjs
 * (mobileCore.test.ts fails while the generated block is stale.)
 */
export {
  computeHabitStreak,
  dateKeyFromOffset,
  formatLoggedTime,
  habitTaskId,
  isErrand,
  isMissedHabitTask,
  isOpenTask,
  isTaskVisibleToday,
  toLocalDateKey,
} from "../lib/dateUtils";
export { completionDateKey, habitRowMode, habitTodayTally, summarizeHabitDays } from "../lib/habitDay";
export { habitDayOutcome, habitStreakOf } from "../lib/habitOutcome";
export { habitSuccessRate, habitSuccessRateLabel, habitWeekStrip } from "../lib/habitInsight";
export { HABIT_STREAK_MILESTONES, habitMilestoneLabel, habitStreakMilestone } from "../lib/habitMilestone";
export {
  countProgressLabel,
  countTargetOf,
  formatCountAmount,
  habitDayAmount,
  habitKindOf,
  habitKindRules,
  isCountTarget,
  MAX_COUNT_UNIT_LENGTH,
  parseCountAmount,
} from "../lib/habitKind";
export { addHabitDayCount, setHabitDayAmount } from "../lib/habitCount";
export { habitEndDateLabel, isEndedHabit, withHabitEndDate } from "../lib/habitEnd";
export { avoidDayLabel, habitDaySlips } from "../lib/habitKind";
export { logHabitSlip, undoHabitSlip } from "../lib/habitAvoid";
export {
  applyChecklistEdit,
  canHoldChecklist,
  checklistOf,
  checklistProgress,
  newChecklistItemId,
} from "../lib/checklist";
export {
  applyListEdit,
  buildList,
  cleanListTitle,
  listItemsOf,
  listProgress,
  MAX_LIST_TITLE_LENGTH,
  newListId,
  sanitizeList,
} from "../lib/lists";
export {
  HABIT_WEEKDAYS,
  habitFrequencyLabel,
  habitFrequencyOn,
  isFrequencyAllowedFor,
  isHabitScheduledOn,
  MAX_TIMES_PER_WEEK,
  parseHabitFrequency,
  parseHabitFrequencyFor,
  sameHabitFrequency,
  withHabitFrequency,
} from "../lib/habitFrequency";
export { habitSkipRows } from "../lib/habitSkip";
export { clampLength, clampTitle } from "../lib/textLimits";
export {
  canonicalString,
  compareRank,
  isSafeSyncId,
  losingSessionEndAt,
  MAX_CHECKLIST_TEXT_LENGTH,
  MAX_HABIT_TITLE_LENGTH,
  MAX_LONG_TEXT_LENGTH,
  MAX_QUEST_TITLE_LENGTH,
  MAX_SYNC_HABITS,
  MAX_TASK_TITLE_LENGTH,
  mergeSyncPayloads,
  sameContent,
  SYNCED_ENTITY_KEYS,
  TOMBSTONE_KEY,
} from "../lib/syncTypes";
export { fromFocusSession, toFocusSession } from "../lib/domainTypes";
export { transitionFocus } from "../lib/focusSession";
export {
  buildBurstLog,
  buildHabitTaskRow,
  completeTaskRow,
  habitTodayTaskAfterEdit,
  missingHabitRows,
  nextStamp,
  pickNextFocusTask,
  sessionLogId,
  skipHabitDayRow,
} from "../lib/taskQueue";
export { buildWidgetSnapshot, WIDGET_SNAPSHOT_VERSION } from "../lib/widgetSnapshot";
export { SEAL_AFTER_DAYS, withoutSealedHistory } from "../lib/sealedHistory";
export { applyPendingTicks } from "../lib/pendingTicks";
export { dueReminders, isReminderTime } from "../lib/reminders";
export { MAX_HABIT_REMINDER_TIMES, sanitizeHabitReminderTimes } from "../lib/reminderTime";
export { REMINDER_PLAN_AHEAD_MS, REMINDER_PLAN_MAX, reminderPlan } from "../lib/reminderPlan";
export {
  correctHabitDayRow,
  habitDayActions,
  habitMonth,
  habitStartKey,
  habitWeekSkipMark,
  shiftMonthKey,
} from "../lib/habitCalendar";
export {
  formatCountTotal,
  HABIT_SCORE_EXPLANATION,
  HABIT_SCORE_WEIGHT,
  habitMonthAmounts,
  habitScore,
  habitYearTotals,
} from "../lib/habitStats";
