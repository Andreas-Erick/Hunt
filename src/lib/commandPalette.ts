/**
 * The command palette's pure rules: which key press opens it, how its chip
 * names that key, and how typed text ranks the commands. No DOM, no store:
 * the palette component builds the commands and runs the chosen one.
 */

/** What the ranking reads from a command. */
export interface PaletteSearchable {
  /** The row's visible name; matched first. */
  label: string;
  /** Extra words that find the row ("theme" finds the look switch). */
  keywords?: readonly string[];
}

/** Most rows the palette lists; the rest are one more typed letter away. */
export const PALETTE_RESULT_LIMIT = 50;

/** Lower-case, trimmed, inner whitespace collapsed to one space. */
export function normalizeQuery(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** True when every character of `needle` appears in `hay` in order ("hbt" in "habits"). */
function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (let j = 0; j < hay.length && i < needle.length; j++) {
    if (hay[j] === needle[i]) i++;
  }
  return i === needle.length;
}

/**
 * How well `query` finds `item`: higher is better, null is no match. An empty
 * query matches everything with 0. Order of strength: the whole label, a label
 * prefix, every word found (label word starts beat label substrings beat
 * keywords), then the letters of the query in order inside the label.
 */
export function scorePaletteMatch(item: PaletteSearchable, query: string): number | null {
  const q = normalizeQuery(query);
  if (!q) return 0;
  const label = normalizeQuery(item.label);
  if (label === q) return 1000;
  if (label.startsWith(q)) return 800;

  const words = label.split(" ");
  const keywords = (item.keywords ?? []).map(normalizeQuery);
  let total = 0;
  let allTokensFound = true;
  for (const token of q.split(" ")) {
    if (words.some((w) => w.startsWith(token))) total += 30;
    else if (label.includes(token)) total += 20;
    else if (keywords.some((k) => k.startsWith(token))) total += 12;
    else if (keywords.some((k) => k.includes(token))) total += 8;
    else {
      allTokensFound = false;
      break;
    }
  }
  if (allTokensFound) return 100 + total;

  return isSubsequence(q.replace(/ /g, ""), label.replace(/ /g, "")) ? 1 : null;
}

/**
 * The items `query` finds, best first; ties keep the given order (so an empty
 * query lists everything as given). At most `limit` items.
 */
export function rankPaletteCommands<T extends PaletteSearchable>(
  items: readonly T[],
  query: string,
  limit = PALETTE_RESULT_LIMIT
): T[] {
  const scored: Array<{ item: T; score: number; index: number }> = [];
  items.forEach((item, index) => {
    const score = scorePaletteMatch(item, query);
    if (score !== null) scored.push({ item, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((s) => s.item);
}

/** The key-press fields the shortcut test reads (a DOM KeyboardEvent has them all). */
export interface ShortcutKeyEvent {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * Ctrl+K, or Cmd+K on a Mac: the palette's only global shortcut. `code` keeps
 * it on the K key for layouts whose K types another letter. Shift and Alt
 * variants are left to the browser and the OS.
 */
export function isPaletteShortcut(e: ShortcutKeyEvent): boolean {
  if (e.altKey || e.shiftKey) return false;
  if (e.ctrlKey === e.metaKey) return false;
  return e.key.toLowerCase() === "k" || e.code === "KeyK";
}

/** True on macOS and iOS, where the palette chip reads ⌘ K instead of Ctrl K. */
export function isApplePlatform(platform: string | undefined | null): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform ?? "");
}

/** The keys of the palette shortcut as chip labels, e.g. ["Ctrl", "K"]. */
export function paletteShortcutKeys(apple: boolean): string[] {
  return apple ? ["⌘", "K"] : ["Ctrl", "K"];
}

/** The `aria-keyshortcuts` value for the palette trigger. */
export const PALETTE_ARIA_KEYSHORTCUTS = "Control+K Meta+K";
