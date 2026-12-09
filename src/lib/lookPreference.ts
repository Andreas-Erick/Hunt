/**
 * The look this device shows (ADR-0005): "ember" (graphite and the logo's
 * orange, the default), "neon" (the original palette), "dawn" (blue hour) or
 * "journal" (daylight paper). Per device, never synced. Applied as
 * `data-theme` on <html>; the tokens in globals.css do the rest.
 *
 * Only Neon and Dawn exist on the phone page and the Android widgets
 * (`WidgetLook`); Ember and Journal are desktop looks.
 */
export type Look = "ember" | "neon" | "dawn" | "journal";

/** The looks the phone page and the Android widgets can draw. */
export type WidgetLook = "neon" | "dawn";

/** In picker order. */
export const LOOKS: readonly Look[] = ["ember", "neon", "dawn", "journal"];
export const DEFAULT_LOOK: Look = "ember";
export const LOOK_STORAGE_KEY = "hunt-look";

/** Page ground per look, for the browser's theme-color. */
export const LOOK_THEME_COLOR: Record<Look, string> = {
  ember: "#0e0f12",
  neon: "#0b0c0e",
  dawn: "#101826",
  journal: "#f4f1ea",
};

export const LOOK_LABEL: Record<Look, string> = {
  ember: "Ember",
  neon: "Neon",
  dawn: "Dawn",
  journal: "Journal",
};

/** One line on each look, for the picker. */
export const LOOK_BLURB: Record<Look, string> = {
  ember: "Graphite with a warm orange",
  neon: "Near-black with cyan glow",
  dawn: "Blue hour with serif titles",
  journal: "Daylight paper, like a printed agenda",
};

export function isLook(value: unknown): value is Look {
  return typeof value === "string" && (LOOKS as readonly string[]).includes(value);
}

export function readLook(): Look {
  try {
    const stored = window.localStorage.getItem(LOOK_STORAGE_KEY);
    return isLook(stored) ? stored : DEFAULT_LOOK;
  } catch {
    // Storage blocked (private mode, policy): the default look is a safe answer.
    return DEFAULT_LOOK;
  }
}

export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = look;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = LOOK_THEME_COLOR[look];
}

/** Applies the look and remembers it. Returns false when it could not be saved. */
export function saveLook(look: Look): boolean {
  applyLook(look);
  try {
    window.localStorage.setItem(LOOK_STORAGE_KEY, look);
    return true;
  } catch {
    // Storage blocked: the look still applies for this visit; the caller says it won't be kept.
    return false;
  }
}

/**
 * Runs in the document head before first paint, so a device never flashes
 * another look. Kept dependency-free: it is inlined as a string. A missing,
 * unknown or unreadable value gets the default look.
 */
export const LOOK_BOOT_SCRIPT = `(function(){var d=${JSON.stringify(DEFAULT_LOOK)},l=d;try{var s=localStorage.getItem(${JSON.stringify(
  LOOK_STORAGE_KEY
)});if(${JSON.stringify(LOOKS)}.indexOf(s)>=0){l=s;}}catch(e){/* default look */}document.documentElement.dataset.theme=l;})();`;
