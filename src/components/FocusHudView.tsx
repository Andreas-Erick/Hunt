"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { reads } from "@/lib/reads";
import { motion } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { Play, Pause, Check, ArrowLeft, X } from "lucide-react";
import { formatChronoMMSS } from "@/lib/dateUtils";
import { accentStyle } from "@/lib/questAccents";
import { pickNextFocusTask, useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import { DesktopWindowControls } from "./DesktopWindowControls";
import { FocusNeonTrack } from "./FocusNeonTrack";
import { FocusSunArc } from "./FocusSunArc";
import { TaskNotesField } from "./TaskNotesField";
import { TaskChecklistEditor } from "./TaskChecklist";
import { canHoldChecklist, checklistOf } from "@/lib/checklist";
import { useTodayDateKey } from "./useTodayDateKey";
import { HeightReveal } from "./HeightReveal";
import { GROWS_WITH_TEXT, Kbd } from "./ui";

/**
 * Space inside these keeps its native meaning (activate the focused control,
 * type a space) instead of toggling the timer.
 */
const NATIVE_SPACE_TARGETS =
  'button, a, input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** How long .focus-chrono-wake runs (globals.css); the flag clears after it. */
const CHRONO_WAKE_MS = 700;
const STAGE_TRANSITION = { duration: 0.25, ease: [0.22, 1, 0.36, 1] } as const;

export function FocusHudView() {
  const {
    activeTaskId,
    isRunning,
    sessionStartedAt,
    lastCompletedFeedback,
    clearFeedback,
    initializeFocus,
    engageTimer,
    suspendTimer,
    completeActiveTask,
    returnToQueue,
  } = useCommandStore(
    useShallow((s) => ({
      activeTaskId: s.activeTaskId,
      isRunning: s.isRunning,
      sessionStartedAt: s.sessionStartedAt,
      lastCompletedFeedback: s.lastCompletedFeedback,
      clearFeedback: s.clearFeedback,
      initializeFocus: s.initializeFocus,
      engageTimer: s.engageTimer,
      suspendTimer: s.suspendTimer,
      completeActiveTask: s.completeActiveTask,
      returnToQueue: s.returnToQueue,
    }))
  );

  // undefined = still loading. While it re-reads for a new activeTaskId,
  // useLiveQuery keeps the previous result; `forId` tells the two apart.
  const focusRead = useLiveQuery(
    async () => ({
      forId: activeTaskId,
      task: (await reads.task(activeTaskId)) ?? null,
    }),
    [activeTaskId]
  );
  // undefined = still loading, null = no focused task.
  const activeTask = focusRead?.task;

  const linkedQuest = useLiveQuery(
    () => reads.quest(activeTask?.questId),
    [activeTask?.questId]
  );

  // Recomputed when the day changes (the view can stay open past midnight).
  const todayKey = useTodayDateKey();
  // undefined = still loading, null = nothing queued for today.
  const topQueuedTask = useLiveQuery(
    async () =>
      pickNextFocusTask(
        await reads.queuedTasks(),
        todayKey
      ),
    [todayKey]
  );

  const topQueuedQuest = useLiveQuery(
    () => reads.quest(topQueuedTask?.questId),
    [topQueuedTask?.questId]
  );

  const [liveDeltaSeconds, setLiveDeltaSeconds] = useState(0);
  // Task whose (still empty) notes field was opened; keeps the field mounted
  // while its text is cleared, and resets when focus moves to another task.
  const [notesOpenForTaskId, setNotesOpenForTaskId] = useState<string | null>(
    null
  );
  // Same for the Checklist editor of a Task that has no items yet.
  const [checklistOpenForTaskId, setChecklistOpenForTaskId] = useState<
    string | null
  >(null);
  // Set synchronously by Complete: clicks that arrive before React re-renders
  // (or while the next task is being started) must not complete it as well.
  const completingRef = useRef(false);
  const [completing, setCompleting] = useState(false);
  // Set by Start focus only: the dimmed idle clock wakes once into the running
  // one (the phone's focusClockWakePending). A revisit or a task switch does not
  // replay it, so the clock never blinks in on its own.
  const [wakeClock, setWakeClock] = useState(false);
  // The last banner shown, kept while it slides out after Dismiss clears it.
  const [shownFeedback, setShownFeedback] = useState(lastCompletedFeedback);
  if (lastCompletedFeedback && lastCompletedFeedback !== shownFeedback) {
    setShownFeedback(lastCompletedFeedback);
  }

  useEffect(() => {
    if (!wakeClock) return;
    const timer = setTimeout(() => setWakeClock(false), CHRONO_WAKE_MS);
    return () => clearTimeout(timer);
  }, [wakeClock]);

  useEffect(() => {
    if (!isRunning || !sessionStartedAt) {
      setLiveDeltaSeconds(0);
      return;
    }

    const update = () => {
      const elapsedMs = Math.max(0, Date.now() - sessionStartedAt);
      setLiveDeltaSeconds(Math.floor(elapsedMs / 1000));
    };

    update();
    // No re-renders while the window is hidden; catch up when it shows again.
    const interval = setInterval(() => {
      if (!document.hidden) update();
    }, 500);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [isRunning, sessionStartedAt]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !activeTaskId) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target instanceof Element && target.closest(NATIVE_SPACE_TARGETS)) {
        return;
      }
      e.preventDefault();
      // A held Space repeats keydowns; only the first press toggles.
      if (e.repeat) return;
      hudAudio.playClick();
      if (isRunning) {
        suspendTimer();
      } else {
        engageTimer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTaskId, isRunning, engageTimer, suspendTimer]);

  // The store may already focus the next task while the view still shows the
  // completed one (the live query has not caught up yet).
  const showsFocusedTask = !!activeTask && activeTask.id === activeTaskId;

  const handleComplete = (e: React.MouseEvent<HTMLButtonElement>) => {
    // detail > 1: the second click of a double-click would land on the next
    // task, which starts under the same button.
    if (e.detail > 1 || completingRef.current || !showsFocusedTask) return;
    completingRef.current = true;
    setCompleting(true);
    hudAudio.playComplete();
    // The store action never rejects (failures surface through actionError).
    void completeActiveTask().finally(() => {
      completingRef.current = false;
      setCompleting(false);
    });
  };

  // No focused task to show: wait for the queue, and for the store's new
  // focus (just started) instead of offering the queue it was taken from.
  const loading =
    activeTask === undefined ||
    (activeTask === null &&
      (focusRead?.forId !== activeTaskId || topQueuedTask === undefined));

  if (loading) {
    // Same container as the idle screen, without copy that may not be true yet.
    return (
      <div
        aria-busy="true"
        className="focus-stage-shell mx-auto flex min-h-screen min-h-[100dvh] w-full max-w-[1440px] flex-col bg-base px-4 py-6 sm:px-14 sm:py-10 text-center"
      />
    );
  }

  if (!activeTask) {
    const nextQuestStyle = accentStyle(
      topQueuedQuest ? topQueuedQuest.accentColor : "slate"
    );
    return (
      <div className="focus-stage-shell mx-auto flex min-h-screen min-h-[100dvh] w-full max-w-[1440px] flex-col bg-base px-4 py-6 sm:px-14 sm:py-10 text-center">
        <div className="flex w-full items-center justify-end">
          <DesktopWindowControls />
        </div>

        <div className="my-auto flex flex-col items-center justify-center">
        <div role="status" aria-live="polite" className="w-full max-w-lg">
          {/* Slides in and out, so dismissing it never jumps the block below. */}
          <HeightReveal show={!!lastCompletedFeedback}>
          {shownFeedback && (
            <div className="mb-8 flex items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-left text-xs text-success">
              <span className="min-w-0 line-clamp-3 [overflow-wrap:anywhere]">
                Completed{" "}
                <strong className="font-semibold text-white">
                  {shownFeedback.taskTitle}
                </strong>{" "}
                ·{" "}
                <span className="font-mono tabular-nums">
                  {formatChronoMMSS(shownFeedback.loggedSeconds).formatted}
                </span>{" "}
                logged
              </span>
              <button
                type="button"
                onClick={clearFeedback}
                aria-label="Dismiss"
                className="-my-1.5 -mr-2 inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg p-1.5 coarse:p-3.5 text-neutral-400 transition-colors duration-150 ease-out hover:bg-white/[0.06] hover:text-white active:opacity-80"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
          </HeightReveal>
        </div>

        <HeightReveal show={!!lastCompletedFeedback && !!topQueuedTask}>
          <p className="mb-5 text-sm font-medium text-hud-muted">Up next</p>
        </HeightReveal>

        {topQueuedTask ? (
          <div className="flex w-full max-w-3xl flex-col items-center">
            {topQueuedQuest && (
              <div
                className={`flex max-w-full items-center gap-2 rounded-full border ${nextQuestStyle.border} bg-white/[0.02] px-3.5 py-1 text-xs text-neutral-200`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${nextQuestStyle.bg}`}
                />
                <span className="truncate" title={topQueuedQuest.title}>
                  {topQueuedQuest.title}
                </span>
              </div>
            )}
            <h2 title={topQueuedTask.title} className="mt-4 sm:mt-6 w-full max-w-2xl line-clamp-4 [overflow-wrap:anywhere] [text-wrap:balance] text-[clamp(1.35rem,2.4vw+0.8rem,2.25rem)] font-normal leading-snug text-white">
              {topQueuedTask.title}
            </h2>

            {/* The clock at rest: the running stage's clock in the muted text
                colour (readable, still quieter than the white running clock),
                showing what this task has logged so far. Starting the session
                wakes it. The caption says so, so it never reads as a countdown. */}
            <div
              data-testid="focus-idle-clock"
              aria-hidden="true"
              className="focus-fluid-chrono mt-6 sm:mt-8 max-w-full select-none font-chrono text-7xl font-medium leading-none tracking-tight text-hud-muted tabular-nums sm:text-[8.5rem] md:text-[9.5rem]"
            >
              {formatChronoMMSS(topQueuedTask.accumulatedSeconds || 0).formatted}
            </div>
            <p className="mb-6 mt-3 text-sm text-hud-muted sm:mb-8">
              <span className="sr-only">
                {formatChronoMMSS(topQueuedTask.accumulatedSeconds || 0).formatted}{" "}
              </span>
              logged so far
            </p>

            <button
              type="button"
              onClick={() => {
                hudAudio.playLockOn();
                setWakeClock(true);
                initializeFocus(topQueuedTask.id);
              }}
              className="flex min-w-[148px] items-center justify-center gap-2.5 rounded-xl bg-accent px-7 py-3.5 text-sm font-semibold text-black transition-[background-color,opacity,transform] duration-150 ease-out hover:bg-accent-hi active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              Start focus
            </button>
          </div>
        ) : (
          <p className="text-base text-neutral-400">
            All tasks completed for today.
          </p>
        )}

        <button
          type="button"
          onClick={() => returnToQueue()}
          className="mt-6 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 coarse:py-3 text-sm text-hud-muted transition-colors duration-150 ease-out hover:bg-white/[0.04] hover:text-neutral-300 active:opacity-80"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </button>
        </div>
      </div>
    );
  }

  const totalElapsedSeconds =
    (activeTask.accumulatedSeconds || 0) + liveDeltaSeconds;
  const chrono = formatChronoMMSS(totalElapsedSeconds);
  const style = accentStyle(linkedQuest ? linkedQuest.accentColor : "slate");
  const questLabel = linkedQuest ? linkedQuest.title : "Other work";
  const topBarLabel = `Focus · ${linkedQuest ? linkedQuest.title : "Other work"}`;

  return (
    <div
      style={{ ["--q" as string]: `var(${style.cssVar})` }}
      className={`focus-stage-shell focus-stage-light ${isRunning ? "" : "is-paused"} mx-auto flex min-h-screen min-h-[100dvh] w-full max-w-[1440px] flex-col bg-base px-4 py-6 sm:px-14 sm:py-10`}
    >
      {/* Top Bar: "● FOCUS · QUEST NAME" on Left, "←" Back Arrow on Right */}
      <div className="flex w-full items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2.5 text-xs font-medium text-neutral-400">
          <span className={`h-2 w-2 shrink-0 rounded-full ${style.bg}`} />
          <span className="truncate" title={topBarLabel}>
            {topBarLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              hudAudio.playClick();
              returnToQueue();
            }}
            aria-label="End session and return to Home"
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 coarse:py-3 text-sm text-neutral-400 hover:bg-white/[0.05] hover:text-white transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.98]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            <span>End session</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden sm:block h-5 w-px bg-white/[0.08]"
          />

          <DesktopWindowControls />
        </div>
      </div>

      {/* Center Focus Stage (Quest.app Focus Screen) */}
      <motion.div
        key={activeTask.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={STAGE_TRANSITION}
        // Anchored from the top (about centred for the usual stage on a tall screen),
        // not my-auto: opening notes or a checklist grows the stage downward and never
        // moves the title, clock or buttons. Short screens (max-height 560px) get 1rem.
        className="mx-auto mt-[clamp(1rem,calc(50dvh-19rem),14rem)] flex w-full max-w-3xl flex-col items-center pb-6 text-center"
      >
        {/* Quest Pill */}
        <div
          className={`flex max-w-full items-center gap-2.5 rounded-full border ${style.border} bg-white/[0.02] px-4 py-1.5 text-xs text-neutral-200`}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${style.bg}`} />
          <span className="truncate" title={questLabel}>
            {questLabel}
          </span>
        </div>

        {/* Active Task Title: at most 4 lines, so a long title never pushes Pause / Complete
            below the fold (the phone clamps it the same way). */}
        <h1 title={activeTask.title} className="mt-4 sm:mt-6 w-full max-w-2xl line-clamp-4 [overflow-wrap:anywhere] [text-wrap:balance] text-[clamp(1.35rem,2.4vw+0.8rem,2.25rem)] font-normal leading-snug text-white">
          {activeTask.title}
        </h1>

        {/* One per look, from the same hour progress; CSS shows one. */}
        <FocusSunArc elapsedSeconds={totalElapsedSeconds} />
        <FocusNeonTrack
          elapsedSeconds={totalElapsedSeconds}
          running={isRunning}
        />

        {/* Giant Tabular-Nums Timer */}
        <div
          data-testid="focus-timer"
          className={`focus-fluid-chrono ${wakeClock ? "focus-chrono-wake" : ""} my-6 sm:my-8 max-w-full select-none font-chrono text-7xl font-medium leading-none tracking-tight text-white tabular-nums sm:text-[8.5rem] md:text-[9.5rem]`}
        >
          {chrono.formatted}
        </div>

        {/* RUNNING / PAUSED Status Label */}
        <div className="focus-status-label mb-8 sm:mb-10 text-sm font-medium text-hud-muted">
          {isRunning ? "Running" : "Paused"}
        </div>

        {/* Pause / Resume is the companion; Complete is the stage's one filled
            button, in the success colour, as on the phone. */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
          {isRunning ? (
            <button
              type="button"
              onClick={() => {
                hudAudio.playClick();
                suspendTimer();
              }}
              className="flex min-w-[128px] sm:min-w-[136px] items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white/[0.03] px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-medium text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out hover:border-white/25 hover:bg-white/[0.07] active:scale-[0.98]"
            >
              <Pause className="h-4 w-4" />
              <span>Pause</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                hudAudio.playLockOn();
                engageTimer();
              }}
              className="flex min-w-[128px] sm:min-w-[136px] items-center justify-center gap-2.5 rounded-xl border border-white/25 bg-white/[0.08] px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-medium text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out hover:bg-white/[0.14] active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Resume</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleComplete}
            disabled={completing || !showsFocusedTask}
            aria-busy={completing || !showsFocusedTask}
            className="flex min-w-[136px] sm:min-w-[148px] items-center justify-center gap-2.5 rounded-xl bg-success px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-semibold text-black transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out hover:bg-success-hi active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            <span>Complete</span>
          </button>
        </div>

        {/* Optional Notes */}
        <div className="focus-notes-wrap mt-8 sm:mt-12 w-full max-w-md">
          {activeTask.notes || notesOpenForTaskId === activeTask.id ? (
            <TaskNotesField
              key={activeTask.id}
              taskId={activeTask.id}
              notes={activeTask.notes}
              rows={3}
              autoFocus={
                notesOpenForTaskId === activeTask.id && !activeTask.notes
              }
              onFocus={() => setNotesOpenForTaskId(activeTask.id)}
              placeholder="Session notes..."
              aria-label="Session notes"
              className={`${GROWS_WITH_TEXT} min-h-[calc(3lh+1.875rem)] w-full resize-none rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 text-left text-sm leading-relaxed text-neutral-300 placeholder:text-hud-muted focus:border-hud-cyan focus:outline-none`}
            />
          ) : (
            <button
              type="button"
              onClick={() => setNotesOpenForTaskId(activeTask.id)}
              className="-my-2 rounded-lg px-3 py-2 coarse:py-3 text-xs text-hud-muted transition-colors hover:bg-white/[0.04] hover:text-neutral-300 active:opacity-80"
            >
              + Add notes
            </button>
          )}

          {canHoldChecklist(activeTask) &&
            (checklistOf(activeTask).length > 0 ||
            checklistOpenForTaskId === activeTask.id ? (
              <TaskChecklistEditor
                task={activeTask}
                className="mt-4 text-left"
              />
            ) : (
              <button
                type="button"
                onClick={() => setChecklistOpenForTaskId(activeTask.id)}
                className={`${activeTask.notes || notesOpenForTaskId === activeTask.id ? "mt-3" : "-my-2 ml-2"} rounded-lg px-3 py-2 coarse:py-3 text-xs text-hud-muted transition-colors hover:bg-white/[0.04] hover:text-neutral-300 active:opacity-80`}
              >
                + Add checklist
              </button>
            ))}
        </div>
      </motion.div>

      {/* Bottom Spacer / Subtle Keyboard Hint (mt-auto holds it at the foot) */}
      <div className="mt-auto text-center text-xs text-hud-muted">
        Press <Kbd>Space</Kbd> to pause or resume
      </div>
    </div>
  );
}
