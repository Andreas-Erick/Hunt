// The command palette's pure rules: Ctrl/Cmd+K detection, the chip label, and query ranking.
import { describe, it, expect } from "vitest";
import {
  PALETTE_RESULT_LIMIT,
  isApplePlatform,
  isPaletteShortcut,
  paletteShortcutKeys,
  rankPaletteCommands,
  scorePaletteMatch,
} from "@/lib/commandPalette";

const key = (over: Partial<Parameters<typeof isPaletteShortcut>[0]>) => ({
  key: "k",
  code: "KeyK",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...over,
});

const VIEWS = ["Home", "Plan", "Focus", "Quests", "Habits", "Lists", "Review", "Guide"].map(
  (label) => ({ label, keywords: ["go", "open", "view"] })
);
const labels = (items: Array<{ label: string }>) => items.map((i) => i.label);

describe("isPaletteShortcut", () => {
  it("opens on Ctrl+K and Cmd+K, upper or lower case", () => {
    expect(isPaletteShortcut(key({ ctrlKey: true }))).toBe(true);
    expect(isPaletteShortcut(key({ metaKey: true }))).toBe(true);
    expect(isPaletteShortcut(key({ ctrlKey: true, key: "K" }))).toBe(true);
  });

  it("follows the physical K key on layouts where it types another letter", () => {
    expect(isPaletteShortcut(key({ ctrlKey: true, key: "л" }))).toBe(true);
  });

  it("ignores plain K, other letters, and Shift / Alt / Ctrl+Cmd combinations", () => {
    expect(isPaletteShortcut(key({}))).toBe(false);
    expect(isPaletteShortcut(key({ ctrlKey: true, key: "j", code: "KeyJ" }))).toBe(false);
    expect(isPaletteShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isPaletteShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isPaletteShortcut(key({ ctrlKey: true, metaKey: true }))).toBe(false);
  });
});

describe("palette shortcut chip", () => {
  it("reads ⌘ K on Apple platforms and Ctrl K elsewhere", () => {
    expect(isApplePlatform("MacIntel")).toBe(true);
    expect(isApplePlatform("macOS")).toBe(true);
    expect(isApplePlatform("iPad")).toBe(true);
    expect(isApplePlatform("Win32")).toBe(false);
    expect(isApplePlatform(undefined)).toBe(false);
    expect(paletteShortcutKeys(true)).toEqual(["⌘", "K"]);
    expect(paletteShortcutKeys(false)).toEqual(["Ctrl", "K"]);
  });
});

describe("rankPaletteCommands", () => {
  it("lists everything in the given order for an empty or blank query", () => {
    expect(labels(rankPaletteCommands(VIEWS, ""))).toEqual(labels(VIEWS));
    expect(labels(rankPaletteCommands(VIEWS, "   "))).toEqual(labels(VIEWS));
  });

  it("puts an exact label first, then label prefixes, ignoring case and spaces", () => {
    const items = [{ label: "Plan the week" }, { label: "Plan" }, { label: "Planet notes" }];
    expect(labels(rankPaletteCommands(items, "  PLAN "))).toEqual([
      "Plan",
      "Plan the week",
      "Planet notes",
    ]);
  });

  it("finds a task by any word of its title, word starts before mid-word hits", () => {
    const items = [
      { label: "Rewrite the intro" },
      { label: "Write chapter two" },
      { label: "Email Sam" },
    ];
    expect(labels(rankPaletteCommands(items, "write"))).toEqual([
      "Write chapter two",
      "Rewrite the intro",
    ]);
    expect(labels(rankPaletteCommands(items, "chap two"))).toEqual(["Write chapter two"]);
  });

  it("finds a command through its keywords when the label lacks the word", () => {
    const items = [
      { label: "Switch to Dawn look", keywords: ["theme", "appearance"] },
      { label: "Turn sound off", keywords: ["audio", "mute"] },
    ];
    expect(labels(rankPaletteCommands(items, "theme"))).toEqual(["Switch to Dawn look"]);
    expect(labels(rankPaletteCommands(items, "mute"))).toEqual(["Turn sound off"]);
  });

  it("ranks label hits above keyword-only hits", () => {
    const items = [
      { label: "Prepare slides", keywords: ["focus"] },
      { label: "Focus" },
    ];
    expect(labels(rankPaletteCommands(items, "focus"))).toEqual(["Focus", "Prepare slides"]);
  });

  it("falls back to the query's letters in order (hbt finds Habits), below word matches", () => {
    expect(labels(rankPaletteCommands(VIEWS, "hbt"))).toEqual(["Habits"]);
    expect(scorePaletteMatch({ label: "Habits" }, "hbt")).toBeLessThan(
      scorePaletteMatch({ label: "Habits" }, "hab") ?? 0
    );
  });

  it("returns nothing for a query no command contains", () => {
    expect(rankPaletteCommands(VIEWS, "zzz")).toEqual([]);
    expect(scorePaletteMatch({ label: "Home" }, "zzz")).toBeNull();
  });

  it("keeps the given order between equal scores and caps the list", () => {
    const many = Array.from({ length: PALETTE_RESULT_LIMIT + 20 }, (_, i) => ({ label: `Task ${i}` }));
    const ranked = rankPaletteCommands(many, "task");
    expect(ranked).toHaveLength(PALETTE_RESULT_LIMIT);
    expect(ranked[0].label).toBe("Task 0");
    expect(ranked[PALETTE_RESULT_LIMIT - 1].label).toBe(`Task ${PALETTE_RESULT_LIMIT - 1}`);
  });
});
