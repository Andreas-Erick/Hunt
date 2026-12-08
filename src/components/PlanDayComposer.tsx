"use client";

import React from "react";
import { ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { MAX_LONG_TEXT_LENGTH, MAX_TASK_TITLE_LENGTH } from "@/lib/syncTypes";
import { HeightReveal } from "./HeightReveal";

const PRESSABLE = "transition-colors duration-150 ease-out active:opacity-80";
const ADD_BUTTON = `grid h-8 w-8 coarse:h-11 coarse:w-11 shrink-0 place-items-center rounded-lg text-hud-muted enabled:hover:bg-white/[0.06] enabled:hover:text-white disabled:cursor-not-allowed disabled:opacity-40 ${PRESSABLE}`;

/**
 * A Plan day's add box (today and later). One line at rest; the optional notes
 * appear once a title is typed and the top / bottom buttons show while the box
 * is in use, so seven columns do not show seven two-field forms. Enter adds to the top. The drafts live in
 * PlanWeekView (per day), so paging the board keeps them.
 */
export function PlanDayComposer({
  weekdayLong,
  title,
  notes,
  onTitleChange,
  onNotesChange,
  onAdd,
}: {
  /** "Monday": names the fields for assistive tech. */
  weekdayLong: string;
  title: string;
  notes: string;
  onTitleChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onAdd: (promoteToTop: boolean) => void;
}) {
  const addOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onAdd(true);
    }
  };
  const hasTitle = title.trim() !== "";
  // The two placement buttons stay mounted (and disabled while the title is
  // blank) but only take room while the box is in use: focused, holding a
  // title, or on a touch screen (no hover or focus to reveal them first).
  const addButtons = hasTitle ? "flex" : "hidden group-focus-within:flex hoverless:flex";
  return (
    <div className="group mb-3 rounded-xl border border-white/[0.08] bg-black/20 pl-3 pr-0.5 transition-colors duration-150 ease-out focus-within:border-white/40">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={title}
          maxLength={MAX_TASK_TITLE_LENGTH}
          onChange={(e) => onTitleChange(e.target.value)}
          onKeyDown={addOnEnter}
          placeholder="Add a task..."
          aria-label={`Add task for ${weekdayLong}`}
          className="min-h-9 coarse:min-h-11 min-w-0 flex-1 bg-transparent py-1.5 text-sm text-white placeholder:text-hud-muted focus:outline-none"
        />
        <div className={`${addButtons} shrink-0 items-center gap-2`}>
          <button
            type="button"
            onClick={() => onAdd(true)}
            disabled={!hasTitle}
            title="Add to top"
            aria-label="Add to top"
            className={ADD_BUTTON}
          >
            <ArrowUpToLine className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAdd(false)}
            disabled={!hasTitle}
            title="Add to bottom"
            aria-label="Add to bottom"
            className={ADD_BUTTON}
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <HeightReveal show={hasTitle || notes !== ""}>
        <div className="border-t border-white/[0.06] pr-2">
          <input
            type="text"
            value={notes}
            maxLength={MAX_LONG_TEXT_LENGTH}
            onChange={(e) => onNotesChange(e.target.value)}
            onKeyDown={addOnEnter}
            placeholder="Notes (optional)"
            aria-label={`Task notes for ${weekdayLong} (optional)`}
            className="min-h-8 coarse:min-h-11 w-full bg-transparent py-1.5 text-xs text-neutral-200 placeholder:text-hud-muted focus:outline-none"
          />
        </div>
      </HeightReveal>
    </div>
  );
}
