"use client";

import React from "react";
import { BTN_PRIMARY, BTN_SECONDARY, EmptyState } from "./ui";

/**
 * What Home's quest queue shows when it is empty:
 * - `first-run`: no Quest and no Task of any kind today. The same welcome the
 *   phone shows, with the two ways to begin.
 * - `no-quests`: there are tasks, but no active Quest. New tasks land in Other
 *   work, so "add above" could never fill this queue: it points to Quests.
 * - `nothing-queued`: Quests exist and nothing is queued for today.
 */
export function HomeQueueEmptyState({
  kind,
  onNewTask,
  onGoToQuests,
}: {
  kind: "first-run" | "no-quests" | "nothing-queued";
  /** Puts the caret in Home's composer. */
  onNewTask: () => void;
  onGoToQuests: () => void;
}) {
  if (kind === "first-run") {
    return (
      <EmptyState
        data-flow-key="empty-queue"
        title="A clean slate"
        action={
          <>
            <button type="button" onClick={onNewTask} className={BTN_PRIMARY}>
              New Task
            </button>
            <button type="button" onClick={onGoToQuests} className={BTN_SECONDARY}>
              New Quest
            </button>
          </>
        }
      >
        Add the one task that matters most today. Quests group bigger goals and track their weekly hours.
      </EmptyState>
    );
  }
  if (kind === "no-quests") {
    return (
      <EmptyState
        data-flow-key="empty-queue"
        title="No active Quests"
        action={
          <button type="button" onClick={onGoToQuests} className={BTN_SECONDARY}>
            Go to Quests
          </button>
        }
      >
        Create a Quest to give your most important work a home.
      </EmptyState>
    );
  }
  return (
    <EmptyState data-flow-key="empty-queue" title="No Quest tasks queued">
      Add your most important work above.
    </EmptyState>
  );
}
