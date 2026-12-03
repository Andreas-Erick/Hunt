/**
 * SHARED Streak milestones: the day counts a Streak is marked at when it
 * reaches them, smallest first.
 */
export const HABIT_STREAK_MILESTONES: readonly number[] = [7, 30, 100, 365];

/**
 * SHARED "a Streak reached a milestone today" rule: the milestone (7, 30, 100
 * or 365) when a daily Streak stands exactly on one and today is Met, since
 * only then did today's day complete it. Null otherwise: a Streak ending
 * yesterday (today still Open) reached it yesterday, a Streak past it reached
 * it earlier, and undoing today's tick drops the Streak below it again.
 * A Streak counted in Habit Weeks has no milestones (they are in days).
 */
export function habitStreakMilestone(summary: {
  streak: number;
  streakUnit?: "day" | "week";
  doneToday: boolean;
}): number | null {
  if (!summary.doneToday || summary.streakUnit === "week") return null;
  return HABIT_STREAK_MILESTONES.includes(summary.streak) ? summary.streak : null;
}

/** A milestone in words, for the line beside the Streak: "7-day streak". */
export function habitMilestoneLabel(milestone: number): string {
  return `${milestone}-day streak`;
}
