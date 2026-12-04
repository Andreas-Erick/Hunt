import { describe, expect, it } from "vitest";
import { HABIT_STREAK_MILESTONES, habitMilestoneLabel, habitStreakMilestone } from "@/lib/habitMilestone";
import * as HuntCore from "@/mobile/huntCore";

// A Streak milestone is reached on the day whose Met completes it: never the
// day before (today still Open), never after, never for a Streak in weeks.
describe("habitStreakMilestone", () => {
  it("names the milestone a daily Streak stands on once today is Met", () => {
    for (const streak of [7, 30, 100, 365]) {
      expect(habitStreakMilestone({ streak, streakUnit: "day", doneToday: true })).toBe(streak);
    }
    expect(HABIT_STREAK_MILESTONES).toEqual([7, 30, 100, 365]);
  });

  it("is null while today is Open: a Streak ending yesterday reached it yesterday", () => {
    expect(habitStreakMilestone({ streak: 7, streakUnit: "day", doneToday: false })).toBeNull();
  });

  it("is null between and past milestones, and for no Streak", () => {
    for (const streak of [0, 1, 6, 8, 29, 31, 99, 101, 364, 366, 730]) {
      expect(habitStreakMilestone({ streak, streakUnit: "day", doneToday: true }), `streak ${streak}`).toBeNull();
    }
  });

  it("has no milestones for a Streak counted in Habit Weeks", () => {
    expect(habitStreakMilestone({ streak: 7, streakUnit: "week", doneToday: true })).toBeNull();
  });

  it("reads a day Streak when no unit is given", () => {
    expect(habitStreakMilestone({ streak: 30, doneToday: true })).toBe(30);
  });

  it("words a milestone for the line beside the Streak", () => {
    expect(habitMilestoneLabel(7)).toBe("7-day streak");
    expect(habitMilestoneLabel(365)).toBe("365-day streak");
  });

  it("reaches the phone through HuntCore", () => {
    expect(HuntCore.habitStreakMilestone({ streak: 100, streakUnit: "day", doneToday: true })).toBe(100);
    expect(HuntCore.habitMilestoneLabel(30)).toBe("30-day streak");
    expect(HuntCore.HABIT_STREAK_MILESTONES).toBe(HABIT_STREAK_MILESTONES);
  });
});
