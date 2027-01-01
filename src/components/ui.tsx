import React from "react";

/**
 * Hunt's shared control and surface styles (the desktop half of the system the
 * phone page mirrors in its own CSS). A view picks one of these instead of
 * writing a new button or card recipe, so the same control looks and presses
 * the same everywhere. `sourceScan_uiGuardrails.test.ts` checks the rules that
 * a scanner can check (touch height, pressed state, the 12px type floor).
 *
 * Type scale: text-xs (12px, the floor) for meta and labels, text-sm (14px) for
 * body and controls, text-base (16px) for row titles, then the heading sizes.
 * Radius: rounded-lg controls, rounded-xl fields and inset groups, rounded-2xl
 * cards, rounded-full dots and chips.
 */

const BTN_BASE =
  "inline-flex min-h-8 coarse:min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:opacity-80 disabled:cursor-not-allowed disabled:opacity-40";

/** The one filled button of a view, drawer or form. */
export const BTN_PRIMARY = `${BTN_BASE} bg-accent font-semibold text-black hover:bg-accent-hi active:scale-[0.98]`;

/** A companion to the primary: outlined, on the surface. */
export const BTN_SECONDARY = `${BTN_BASE} border border-white/10 bg-white/[0.04] text-neutral-200 hover:bg-white/[0.08] hover:text-white`;

/** A quiet text action (Cancel, Show more). */
export const BTN_GHOST = `${BTN_BASE} text-hud-muted hover:bg-white/[0.05] hover:text-neutral-200`;

/** A quiet destructive action; it only turns red when pointed at. */
export const BTN_DANGER = `${BTN_BASE} text-hud-muted hover:bg-danger/10 hover:text-danger`;

/** A square icon-only button (give it an aria-label). */
export const BTN_ICON =
  "inline-flex h-8 w-8 coarse:h-11 coarse:w-11 shrink-0 items-center justify-center rounded-lg text-hud-muted transition-[color,background-color,opacity] duration-150 ease-out hover:bg-white/[0.06] hover:text-white active:opacity-80 disabled:cursor-not-allowed disabled:opacity-40";

/** A pressable choice chip; pair with CHIP_ON / CHIP_OFF by `aria-pressed`. */
export const CHIP =
  "inline-flex min-h-8 coarse:min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors duration-150 ease-out active:opacity-80";
export const CHIP_ON = "border-white/25 bg-white/10 text-white";
export const CHIP_OFF = "border-white/[0.08] text-hud-muted hover:border-white/20 hover:text-neutral-200";

/** A single-line text field. */
export const FIELD =
  "min-h-9 coarse:min-h-11 w-full min-w-0 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-hud-muted transition-colors duration-150 ease-out focus:border-accent/60 focus:outline-none";

/** A multi-line field as tall as its text, up to 40% of the window; then it scrolls. */
export const GROWS_WITH_TEXT = "[field-sizing:content] max-h-[40vh]";

/** The small label above a field or a group of controls. */
export const FIELD_LABEL = "block text-xs font-medium text-hud-muted";

/** The one card surface: a view's top-level panel. Never put a CARD inside a CARD. */
export const CARD = "rounded-2xl border border-white/[0.08] bg-surface shadow-card-rim";

// The body face in every look (not the look's numeric face): a keycap that changed
// width with the look resized the Search button and moved the header beside it.
const KBD =
  "inline-flex min-w-5 items-center justify-center rounded border border-white/[0.12] bg-white/[0.04] px-1.5 py-0.5 font-sans text-xs leading-none tabular-nums text-hud-muted";

/** A keyboard shortcut keycap, e.g. <Kbd>Ctrl</Kbd> or <Kbd>Space</Kbd>. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className={KBD}>{children}</kbd>;
}

/** A section heading inside a view ("Up next", "Completed"). */
export const SECTION_LABEL = "text-sm font-semibold text-hud-muted";

/**
 * What a view shows when its collection is empty: what belongs here, in one
 * sentence, and the one action that fills it (when there is one).
 */
export function EmptyState({
  title,
  children,
  action,
  className = "",
  ...rest
}: {
  title: string;
  /** One sentence under the title. */
  children?: React.ReactNode;
  /** A button (BTN_PRIMARY or BTN_SECONDARY), or a pair of them. */
  action?: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div
      {...rest}
      className={`flex flex-col items-center rounded-2xl border border-dashed border-white/[0.1] px-6 py-10 text-center ${className}`}
    >
      <p className="text-base font-medium text-neutral-200">{title}</p>
      {children && (
        <p className="mt-1.5 max-w-[46ch] text-sm leading-relaxed text-hud-muted [text-wrap:pretty]">{children}</p>
      )}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
