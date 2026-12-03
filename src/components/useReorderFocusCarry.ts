"use client";

import type React from "react";
import { useLayoutEffect, useRef } from "react";
import type { Task } from "@/lib/domainTypes";
import type { QueueRowReorderHandlers } from "./useQueueReorder";

/** Matches the control of a re-drawn row that plays the same part as `el`. */
function sameControlAs(el: HTMLElement): (control: HTMLElement) => boolean {
  if (el.hasAttribute("data-task-title")) {
    return (c) => c.hasAttribute("data-task-title");
  }
  const label = el.getAttribute("aria-label");
  if (label) return (c) => c.getAttribute("aria-label") === label;
  const title = el.getAttribute("title");
  if (title) return (c) => c.getAttribute("title") === title;
  return () => false;
}

/**
 * Home's Next up card and its queue rows are different components, so a
 * keyboard move (Alt+↑/↓) into or out of first place redraws the task and
 * React cannot keep focus on the pressed control. This wraps the reorder
 * handlers: it remembers the pressed control, and once the new order is drawn
 * focuses the same control of the moved task (its title if there is none).
 */
export function useReorderFocusCarry(
  queue: readonly Task[],
  containerRef: React.RefObject<HTMLElement | null>,
  rowHandlers: (taskId: string) => QueueRowReorderHandlers
): (taskId: string) => QueueRowReorderHandlers {
  const pendingRef = useRef<{
    taskId: string;
    index: number;
    matches: (control: HTMLElement) => boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    const index = queue.findIndex((t) => t.id === pending.taskId);
    if (index === pending.index) return; // the move has not landed yet
    pendingRef.current = null;
    const rowEl = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>('[data-testid="task-row"]') ?? []
    ).find((el) => el.dataset.taskId === pending.taskId);
    if (!rowEl || rowEl.contains(document.activeElement)) return;
    const controls = Array.from(rowEl.querySelectorAll<HTMLElement>("button")).filter(
      (c) => !c.closest("[inert]")
    );
    (
      controls.find(pending.matches) ??
      rowEl.querySelector<HTMLElement>("[data-task-title]")
    )?.focus();
  }, [queue, containerRef]);

  return (taskId) => {
    const base = rowHandlers(taskId);
    return {
      ...base,
      onKeyDown: (e) => {
        const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        const index = queue.findIndex((t) => t.id === taskId);
        const target = index + step;
        if (
          step !== 0 &&
          e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          !e.repeat &&
          e.target instanceof HTMLElement &&
          !e.target.closest("input, textarea, [contenteditable]") &&
          target >= 0 &&
          target < queue.length
        ) {
          pendingRef.current = { taskId, index, matches: sameControlAs(e.target) };
        }
        base.onKeyDown(e);
      },
    };
  };
}
