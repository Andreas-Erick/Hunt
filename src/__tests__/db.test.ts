import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { toLocalDateKey, formatChronoMMSS, formatLoggedTime, formatTacticalDuration } from "@/lib/dateUtils";
import { nativePlatform } from "@/lib/platform";
import { QUEST_ACCENT_STYLES } from "@/lib/questAccents";

describe("Database & Formatting Utilities (db.ts)", () => {
  beforeEach(async () => {
    await db.quests.clear();
    await db.tasks.clear();
    await db.timeLogs.clear();
    await db.habits.clear();
    window.localStorage.clear();
  });

  describe("toLocalDateKey()", () => {
    it("formats a local Date timestamp into YYYY-MM-DD", () => {
      const localDate = new Date(2026, 10, 18, 14, 30, 0); // Nov 18, 2026
      expect(toLocalDateKey(localDate.getTime())).toBe("2026-11-18");
    });

    it("zero-pads single-digit months and days", () => {
      const janFifth = new Date(2026, 0, 5, 9, 5, 0); // Jan 5, 2026
      expect(toLocalDateKey(janFifth.getTime())).toBe("2026-01-05");
    });
  });

  describe("formatChronoMMSS()", () => {
    it("formats 0 seconds as 00:00", () => {
      const res = formatChronoMMSS(0);
      expect(res.formatted).toBe("00:00");
      expect(res.minutes).toBe("00");
      expect(res.seconds).toBe("00");
      expect(res.hoursPrefix).toBeNull();
    });

    it("clamps negative inputs to 00:00", () => {
      expect(formatChronoMMSS(-45).formatted).toBe("00:00");
    });

    it("formats sub-hour durations as MM:SS", () => {
      const res = formatChronoMMSS(2165); // 36m 05s
      expect(res.formatted).toBe("36:05");
      expect(res.minutes).toBe("36");
      expect(res.seconds).toBe("05");
      expect(res.hoursPrefix).toBeNull();
    });

    it("formats multi-hour durations as H:MM:SS", () => {
      const res = formatChronoMMSS(3665); // 1h 01m 05s
      expect(res.formatted).toBe("1:01:05");
      expect(res.hoursPrefix).toBe("1");
    });
  });

  describe("formatTacticalDuration()", () => {
    it("formats seconds, minutes, and hours cleanly", () => {
      expect(formatTacticalDuration(45)).toBe("45s");
      expect(formatTacticalDuration(125)).toBe("2m 05s");
      expect(formatTacticalDuration(5040)).toBe("1h 24m");
    });
  });

  describe("QUEST_ACCENT_STYLES", () => {
    it("defines styles for cyan, emerald, amber, and slate", () => {
      expect(QUEST_ACCENT_STYLES.cyan.cssVar).toBe("--q-cyan");
      expect(QUEST_ACCENT_STYLES.emerald.cssVar).toBe("--q-emerald");
      expect(QUEST_ACCENT_STYLES.amber.cssVar).toBe("--q-amber");
      expect(QUEST_ACCENT_STYLES.slate.cssVar).toBe("--q-slate");
    });
  });

  describe("formatLoggedTime()", () => {
    it("reads as a duration, never as a clock", () => {
      expect(formatLoggedTime(50 * 60)).toBe("50m");
      expect(formatLoggedTime(75 * 60)).toBe("1h 15m");
      expect(formatLoggedTime(2 * 3600)).toBe("2h");
      expect(formatLoggedTime(59)).toBe("<1m");
    });

    it("is empty for nothing logged or a bad value, so callers hide the label", () => {
      expect(formatLoggedTime(0)).toBe("");
      expect(formatLoggedTime(Number.NaN)).toBe("");
      expect(formatLoggedTime(-5)).toBe("");
    });
  });

  describe("first run", () => {
    it("the native app writes no sample rows into an empty database", async () => {
      await nativePlatform.seedIfEmpty();
      expect(await db.quests.count()).toBe(0);
      expect(await db.tasks.count()).toBe(0);
      expect(await db.timeLogs.count()).toBe(0);
    });
  });
});
