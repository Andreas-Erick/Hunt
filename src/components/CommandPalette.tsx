"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  PanelLeft,
  PanelTop,
  BookOpen,
  CalendarDays,
  ChartColumn,
  Compass,
  Crosshair,
  House,
  ListTodo,
  Play,
  Plus,
  Repeat,
  Search,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from "lucide-react";
import { reads } from "@/lib/reads";
import { toLocalDateKey } from "@/lib/dateKeys";
import { isErrand, isMissedHabitTask } from "@/lib/dateUtils";
import { compareRank } from "@/lib/syncTypes";
import { hudAudio } from "@/lib/hudAudio";
import { LOOKS, LOOK_LABEL, type Look } from "@/lib/lookPreference";
import { LOOK_ICON } from "./lookIcons";
import { rankPaletteCommands } from "@/lib/commandPalette";
import { useCommandStore, type HudView } from "@/store/useCommandStore";
import { useModalDialog } from "./useModalDialog";
import { Kbd } from "./ui";

/** Every view, in top-bar order: the top bar's nav tabs and the palette's "Go to" rows. */
export const PALETTE_VIEWS: ReadonlyArray<{ id: HudView; label: string; icon: LucideIcon }> = [
  { id: "command", label: "Home", icon: House },
  { id: "plan", label: "Plan", icon: CalendarDays },
  { id: "focus", label: "Focus", icon: Crosshair },
  { id: "quests", label: "Quests", icon: Compass },
  { id: "habits", label: "Habits", icon: Repeat },
  { id: "lists", label: "Lists", icon: ListTodo },
  { id: "telemetry", label: "Review", icon: ChartColumn },
  { id: "guide", label: "Guide", icon: BookOpen },
];

type PaletteAction =
  | { kind: "view"; view: HudView }
  | { kind: "focus"; taskId: string }
  | { kind: "addTask"; title: string }
  | { kind: "look"; look: Look }
  | { kind: "sound" }
  | { kind: "nav" };

interface PaletteCommand {
  id: string;
  label: string;
  /** What the row does, shown quietly on its right ("Go to", "Start focus"). */
  hint: string;
  keywords?: string[];
  icon: LucideIcon;
  action: PaletteAction;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  look: Look;
  onSetLook: (look: Look) => void;
  muted: boolean;
  onToggleSound: () => void;
  /** Desktop only: where the view tabs are, and the switch between top bar and side rail. */
  nav?: { railActive: boolean; onToggle: () => void };
}

/**
 * Ctrl/Cmd+K command palette: go to a view, start focus on an open task, add a
 * task with the typed text, switch the look, turn sound on or off. A modal
 * dialog (useModalDialog) holding a combobox input and its listbox.
 */
export function CommandPalette(props: CommandPaletteProps) {
  if (!props.isOpen) return null;
  return <CommandPaletteContent {...props} />;
}

function CommandPaletteContent({
  onClose,
  look,
  onSetLook,
  muted,
  onToggleSound,
  nav,
}: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const pressOnBackdropRef = useRef(false);
  const { dialogRef, onKeyDown } = useModalDialog<HTMLDivElement>({
    onClose,
    initialFocusRef: inputRef,
  });
  const ids = useId();
  const listId = `${ids}-list`;
  const optionId = (index: number) => `${ids}-option-${index}`;

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const openTasks = useLiveQuery(async () => {
    const todayKey = toLocalDateKey();
    const tasks = await reads.undoneTasks();
    return tasks
      // Every row here starts focus, so an Errand (never focused, ADR-0011) is not offered.
      .filter((t) => !isMissedHabitTask(t, todayKey) && !isErrand(t))
      .sort((a, b) =>
        a.status === b.status ? compareRank(a, b) : a.status === "active" ? -1 : 1
      );
  }, []);

  const commands = useMemo<PaletteCommand[]>(() => {
    return [
      ...PALETTE_VIEWS.map((v) => ({
        id: `view-${v.id}`,
        label: v.label,
        hint: "Go to",
        keywords: ["go", "open", "view"],
        icon: v.icon,
        action: { kind: "view", view: v.id } as const,
      })),
      ...(openTasks ?? []).map((t) => ({
        id: `focus-${t.id}`,
        label: t.title,
        hint: "Start focus",
        keywords: ["focus", "start", "task"],
        icon: Play,
        action: { kind: "focus", taskId: t.id } as const,
      })),
      ...LOOKS.filter((l) => l !== look).map((l) => ({
        id: `look-${l}`,
        label: `Switch to ${LOOK_LABEL[l]} look`,
        hint: "Setting",
        keywords: ["look", "theme", "appearance", l],
        icon: LOOK_ICON[l],
        action: { kind: "look", look: l } as const,
      })),
      {
        id: "sound",
        label: muted ? "Turn sound on" : "Turn sound off",
        hint: "Setting",
        keywords: ["sound", "audio", "mute", "unmute", "volume"],
        icon: muted ? Volume2 : VolumeX,
        action: { kind: "sound" },
      },
      ...(nav
        ? [
            {
              id: "nav",
              label: nav.railActive ? "Move tabs to the top" : "Dock tabs on the left",
              hint: "Setting",
              keywords: ["tabs", "rail", "sidebar", "side", "navigation", "menu", "dock", "top"],
              icon: nav.railActive ? PanelTop : PanelLeft,
              action: { kind: "nav" } as const,
            },
          ]
        : []),
    ];
  }, [openTasks, look, muted, nav]);

  const results = useMemo<PaletteCommand[]>(() => {
    const ranked = rankPaletteCommands(commands, query);
    const title = query.trim();
    if (!title) return ranked;
    // Typed text that is not a command can always become a task: the last row.
    return [
      ...ranked,
      {
        id: "add-task",
        label: `Add task “${title}”`,
        hint: "Adds to Home",
        icon: Plus,
        action: { kind: "addTask", title },
      },
    ];
  }, [commands, query]);

  const safeIndex = Math.min(activeIndex, Math.max(0, results.length - 1));

  // Keep the active row visible; "nearest" never scrolls a visible row, and no smooth scroll.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${safeIndex}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [safeIndex]);

  const perform = (action: PaletteAction) => {
    const store = useCommandStore.getState();
    switch (action.kind) {
      case "view":
        hudAudio.playClick();
        store.setActiveView(action.view);
        return;
      case "focus": {
        // Starting focus leaves the current view: ask its unsaved-edit guard first.
        if (store.discardGuard && !store.discardGuard()) return;
        hudAudio.playLockOn();
        void store.initializeFocus(action.taskId);
        return;
      }
      case "addTask":
        hudAudio.playClick();
        void store.createTask({ title: action.title, questId: null }).then((ok) => {
          if (ok) useCommandStore.getState().setActiveView("command");
        });
        return;
      case "look":
        onSetLook(action.look);
        return;
      case "sound":
        onToggleSound();
        return;
      case "nav":
        nav?.onToggle();
        return;
    }
  };

  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    // Close first, so focus returns to the opener before the action changes the view.
    onClose();
    perform(command.action);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const last = results.length - 1;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(safeIndex >= last ? 0 : safeIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(safeIndex <= 0 ? Math.max(0, last) : safeIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(Math.max(0, last));
    } else if (e.key === "Enter") {
      // Enter that ends an IME composition commits the text; it does not run a command.
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      run(results[safeIndex]);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        pressOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const onBackdrop = e.target === e.currentTarget && pressOnBackdropRef.current;
        pressOnBackdropRef.current = false;
        if (onBackdrop) onClose();
      }}
      data-testid="command-palette"
      className="hunt-backdrop-enter fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-scrim p-3 pt-[10vh] backdrop-blur-sm outline-none sm:p-4 sm:pt-[14vh]"
    >
      <div className="hunt-panel-enter relative w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.1] bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 transition-colors duration-150 ease-out focus-within:border-accent/50 sm:px-4">
          <Search className="h-4 w-4 shrink-0 text-hud-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Search commands and tasks"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? optionId(safeIndex) : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search views and tasks, or type a new task"
            autoComplete="off"
            spellCheck={false}
            // focus-visible:, not a bare outline-none: the global :focus-visible ring has the same
            // specificity as a single class and comes later in the stylesheet, so it used to win and
            // drew a square box inside the rounded field. The row below shows focus instead.
            className="min-h-12 coarse:min-h-14 min-w-0 flex-1 bg-transparent py-3 text-sm coarse:text-base text-white placeholder:text-hud-muted focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex shrink-0 items-center justify-center min-h-8 min-w-8 coarse:min-h-11 coarse:min-w-11 rounded-lg text-neutral-400 transition-colors duration-150 ease-out hover:text-white active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Commands"
          className="h-[min(60vh,26rem)] overflow-y-auto overscroll-contain p-2"
        >
          {results.map((command, index) => {
            const active = index === safeIndex;
            const Icon = command.icon;
            return (
              <li
                key={command.id}
                id={optionId(index)}
                role="option"
                aria-selected={active}
                data-index={index}
                onMouseMove={() => {
                  if (!active) setActiveIndex(index);
                }}
                onClick={() => run(command)}
                className={`flex min-h-10 coarse:min-h-11 cursor-pointer select-none items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150 ease-out active:opacity-80 ${
                  active ? "bg-white/[0.08] text-white" : "text-neutral-300"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-hud-muted"}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{command.label}</span>
                <span className="shrink-0 whitespace-nowrap text-xs text-hud-muted">
                  {command.hint}
                </span>
              </li>
            );
          })}
        </ul>

        {/* Key hints: fine pointers only, a touch screen has no keyboard to read them for. */}
        <div className="hidden items-center gap-x-4 gap-y-1 flex-wrap border-t border-white/[0.08] px-4 py-2.5 text-xs text-hud-muted [@media(pointer:fine)]:flex">
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            Move
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Enter</Kbd>
            Run
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            Close
          </span>
          <span className="inline-flex items-center gap-1.5">
            In Focus, <Kbd>Space</Kbd> pauses and resumes
          </span>
        </div>
      </div>
    </div>
  );
}
