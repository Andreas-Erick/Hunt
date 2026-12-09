"use client";

import React, { useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import type { Quest } from "@/lib/domainTypes";
import { hudAudio } from "@/lib/hudAudio";
import { MAX_LONG_TEXT_LENGTH, MAX_TASK_TITLE_LENGTH } from "@/lib/syncTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { HeightReveal } from "./HeightReveal";
import { BTN_SECONDARY } from "./ui";

interface TaskComposerProps {
  /** False while the quests are still loading. */
  questsLoaded: boolean;
  /** Quests a new task can join, in display order. */
  activeQuests: Quest[];
  activeQuestMap: Map<string, Quest>;
  /** Also receives the title input, so a caller can put the caret in it. */
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
}

/**
 * Home's dashed quick-add box. At rest it is one title line; focusing it or
 * typing reveals the optional description, the quest the task joins (or Errand), and
 * Top / Bottom placement. It folds back once focus leaves and both fields are
 * empty (a typed draft keeps it open), or on Escape while it is empty.
 */
export function TaskComposer({
  questsLoaded,
  activeQuests,
  activeQuestMap,
  titleInputRef,
}: TaskComposerProps) {
  const createTask = useCommandStore((s) => s.createTask);

  // Input State
  const [newTitle, setNewTitle] = useState("");
  const [newNotes, setNewNotes] = useState("");
  // Focus is somewhere inside the composer.
  const [focusWithin, setFocusWithin] = useState(false);
  // Escape on an empty composer folds it while the title keeps focus; the next
  // keystroke, click or focus opens it again.
  const [dismissed, setDismissed] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const hasDraft = newTitle !== "" || newNotes !== "";
  const expanded = !dismissed && (focusWithin || hasDraft);
  // Set synchronously by the first add; drops activations that arrive before
  // React re-renders with the cleared input.
  const addingRef = useRef(false);
  // Explicit quest choice for new tasks: undefined = default (first quest),
  // null = Other work.
  const [questChoice, setQuestChoice] = useState<string | null | undefined>(
    undefined
  );

  // Default quest for new tasks = first active quest (never a hardcoded,
  // completed or deleted id); an explicit pick sticks while that quest is active.
  const selectedQuestId: string | null =
    questChoice === null
      ? null
      : questChoice !== undefined && activeQuestMap.has(questChoice)
      ? questChoice
      : activeQuests[0]?.id ?? null;
  // An Errand (ADR-0011) joins no Quest and starts with no date; its row sets a day later.
  const [errandChosen, setErrandChosen] = useState(false);
  const otherWorkSelected = questsLoaded && selectedQuestId === null && !errandChosen;

  const handleAdd = async (promoteToTop: boolean) => {
    const title = newTitle.trim();
    const rawNotes = newNotes;
    const trimmedNotes = rawNotes.trim();
    // The input is cleared before the write, so a double click or a repeated
    // Enter cannot create the task twice.
    if (!title || addingRef.current) return;
    addingRef.current = true;
    setNewTitle("");
    setNewNotes("");
    hudAudio.playClick();
    // Back to the title, so the next task can be typed straight away (and a
    // click on Top / Bottom does not leave focus on a disabled button).
    titleRef.current?.focus();
    let created = false;
    try {
      // Resolves false when the local write failed (the store reports it).
      created = await createTask({
        title,
        questId: errandChosen ? null : selectedQuestId,
        promoteToTop,
        ...(errandChosen ? { errand: true } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      });
    } finally {
      addingRef.current = false;
      // Give the title & description back unless something new was typed meanwhile.
      if (!created) {
        setNewTitle((current) => (current === "" ? title : current));
        setNewNotes((current) => (current === "" ? rawNotes : current));
      }
    }
  };

  const reopen = () => setDismissed(false);

  const onKeyDownAny = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || !expanded || hasDraft) return;
    // Empty: fold it. Focus moves to the title first, so it never lands on a
    // control that is about to disappear.
    e.stopPropagation();
    titleRef.current?.focus();
    setDismissed(true);
  };

  const submitOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAdd(true);
    }
  };

  return (
    <div
      data-testid="task-composer"
      data-expanded={expanded ? "true" : "false"}
      onFocus={() => setFocusWithin(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusWithin(false);
          setDismissed(false);
        }
      }}
      onKeyDown={onKeyDownAny}
      className="relative rounded-xl border border-white/[0.1] bg-surface/60 px-4 py-1.5 transition-colors focus-within:border-white/40"
    >
      <input
        ref={(el) => {
          titleRef.current = el;
          if (titleInputRef) titleInputRef.current = el;
        }}
        type="text"
        maxLength={MAX_TASK_TITLE_LENGTH}
        value={newTitle}
        onChange={(e) => {
          setNewTitle(e.target.value);
          reopen();
        }}
        onClick={reopen}
        onKeyDown={submitOnEnter}
        placeholder="Add a task..."
        aria-label="Add a task"
        className="min-h-8 coarse:min-h-11 w-full bg-transparent px-1 py-1 text-sm text-white placeholder:text-hud-muted focus:outline-none"
      />

      {/* The options float over the page under the title field, like a menu: opening
          or folding them never pushes the Next up card and the queue (CODING_STANDARDS:
          Layout shifts). */}
      <div className="absolute inset-x-0 top-full z-20 mt-1.5">
      <HeightReveal show={expanded}>
        <div
          // A click on a chip or Top / Bottom keeps focus in the title, so the
          // composer never folds under the pointer between press and release.
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) e.preventDefault();
          }}
          data-testid="task-composer-options"
          className="rounded-xl border border-white/[0.12] bg-raised px-4 pb-3 pt-1 shadow-2xl"
        >
          <div className="pt-1">
            <input
              type="text"
              maxLength={MAX_LONG_TEXT_LENGTH}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              onKeyDown={submitOnEnter}
              placeholder="Notes (optional)"
              aria-label="Task notes (optional)"
              className="w-full bg-transparent px-1 py-1 coarse:py-3 text-xs text-neutral-200 placeholder:text-hud-muted focus:outline-none"
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
            {/* Quest Selector Pills */}
            <div
              role="group"
              aria-label="Quest for new task"
              className="flex min-w-0 flex-wrap items-center gap-2"
            >
              {activeQuests.map((q) => {
                const st = accentStyle(q.accentColor);
                const isSelected = !errandChosen && selectedQuestId === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      hudAudio.playClick();
                      setQuestChoice(q.id);
                      setErrandChosen(false);
                    }}
                    aria-pressed={isSelected}
                    className={`flex min-w-0 max-w-full sm:max-w-[230px] min-h-8 coarse:min-h-11 items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-[color,background-color,border-color,opacity] duration-150 ease-out active:opacity-80 ${
                      isSelected
                        ? `${st.border} bg-white/[0.06] text-white`
                        : "border-white/[0.07] bg-transparent text-neutral-400 hover:border-white/15 hover:text-neutral-200"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${st.bg}`} />
                    <span className="truncate" title={q.title}>
                      {q.title}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  hudAudio.playClick();
                  setQuestChoice(null);
                  setErrandChosen(false);
                }}
                aria-pressed={otherWorkSelected}
                className={`flex min-h-8 coarse:min-h-11 items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-[color,background-color,border-color,opacity] duration-150 ease-out active:opacity-80 ${
                  otherWorkSelected
                    ? "border-white/30 bg-white/[0.08] text-white"
                    : "border-white/[0.07] text-hud-muted hover:text-neutral-300"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-neutral-500" />
                <span>Other work</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  hudAudio.playClick();
                  setErrandChosen(true);
                }}
                aria-pressed={errandChosen}
                title="No quest, no focus; undone, it rolls over to tomorrow"
                className={`flex min-h-8 coarse:min-h-11 items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-[color,background-color,border-color,opacity] duration-150 ease-out active:opacity-80 ${
                  errandChosen
                    ? "border-white/30 bg-white/[0.08] text-white"
                    : "border-white/[0.07] text-hud-muted hover:text-neutral-300"
                }`}
              >
                <span className="h-2 w-2 rounded-full border border-neutral-400" />
                <span>Errand</span>
              </button>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={!newTitle.trim()}
                onClick={() => handleAdd(true)}
                className={BTN_SECONDARY}
              >
                <ArrowUpToLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add to top</span>
              </button>
              <button
                type="button"
                disabled={!newTitle.trim()}
                onClick={() => handleAdd(false)}
                className={BTN_SECONDARY}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add to bottom</span>
              </button>
            </div>
          </div>
        </div>
      </HeightReveal>
      </div>
    </div>
  );
}
