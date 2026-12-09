"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { reads } from "@/lib/reads";
import { useShallow } from "zustand/react/shallow";
import { Play, Plus, Repeat, SlidersHorizontal, Trash2 } from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import { habitDayAmount, habitDaySlips, habitKindOf, habitKindRules } from "@/lib/habitKind";
import * as Count from "./CountHabitControls";
import * as Avoid from "./AvoidHabitControls";
import { NewHabitQuestPicker } from "./HabitQuestPicker";
import { computeHabitStreak } from "@/lib/dateUtils";
import { habitStreakMilestone } from "@/lib/habitMilestone";
import type { Habit, HabitFrequency, Quest } from "@/lib/domainTypes";
import { habitRowMode, habitTodayTally, summarizeHabitDays } from "@/lib/habitDay";
import { isEndedHabit } from "@/lib/habitEnd";
import { habitFrequencyLabel, habitFrequencyOn, isFrequencyAllowedFor } from "@/lib/habitFrequency";
import { MAX_HABIT_TITLE_LENGTH, MAX_LONG_TEXT_LENGTH } from "@/lib/syncTypes";
import { useCommandStore } from "@/store/useCommandStore";
import { MAX_SYNC_HABITS } from "@/lib/syncTypes";
import { hudAudio } from "@/lib/hudAudio";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { useTodayDateKey } from "./useTodayDateKey";
import { HeightReveal } from "./HeightReveal";
import { HabitFrequencyPicker, isHabitFrequencyValid } from "./HabitFrequencyPicker";
import { HabitTodayCheck } from "./HabitCardParts";
import { HabitSkipToday } from "./HabitDayStrip";
import { StableSlot } from "./StableSlot";
import { HabitCardStats } from "./HabitCardStats";
import { HabitDetail } from "./HabitDetail";
import { EndedHabitsSection } from "./EndedHabitsSection";
import { HabitEditForm } from "./HabitEditForm";
import { confirmDiscard } from "./useDiscardGuard";
import { HabitReminderBadge } from "./HabitReminderTimes";
import { BTN_PRIMARY, EmptyState } from "./ui";
import { RollingNumber } from "./RollingNumber";

export { computeHabitStreak };

const EVERY_DAY: HabitFrequency = { type: "everyDay" };

export function HabitsView() {
  const {
    createHabit,
    deleteHabit,
    materializeDailyHabits,
    ensureHabitTaskForDay,
    completeTaskById,
    reopenTaskById,
    initializeFocus,
  } = useCommandStore(
    useShallow((s) => ({
      createHabit: s.createHabit,
      deleteHabit: s.deleteHabit,
      materializeDailyHabits: s.materializeDailyHabits,
      ensureHabitTaskForDay: s.ensureHabitTaskForDay,
      completeTaskById: s.completeTaskById,
      reopenTaskById: s.reopenTaskById,
      initializeFocus: s.initializeFocus,
    }))
  );

  const quests = useLiveQuery(reads.quests, []);
  const habits = useLiveQuery(reads.habits, []);
  // Index range read: tasks without a habitId are not in the habitId index,
  // and habit ids are non-empty strings, so this is every habit task and no
  // full-table scan.
  const habitTasks = useLiveQuery(reads.habitTasks, []);

  const todayKey = useTodayDateKey();

  // Ensure today's daily habit tasks exist whenever Habits view opens or the day rolls over.
  useEffect(() => {
    void materializeDailyHabits(todayKey);
  }, [materializeDailyHabits, todayKey]);

  // New Habit form state
  const [newTitle, setNewTitle] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const newKind = Count.useNewHabitKind();
  // The Count Habit whose exact-entry form is open (one at a time).
  const [amountHabitId, setAmountHabitId] = useState<string | null>(null);
  // The control that opened exact entry gets focus back when the form closes
  // (its focused input unmounts, which would otherwise drop focus to <body>).
  const amountOpenerRef = useRef<HTMLElement | null>(null);
  const openAmount = (habitId: string) => {
    const active = document.activeElement;
    amountOpenerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setAmountHabitId(habitId);
  };
  const closeAmount = () => {
    setAmountHabitId(null);
    const opener = amountOpenerRef.current;
    amountOpenerRef.current = null;
    if (opener?.isConnected) opener.focus();
  };
  const [newFrequencyChoice, setNewFrequency] = useState<HabitFrequency>(EVERY_DAY);
  // An Avoid Habit never asks N times a week: the form falls back to every day for it.
  const newFrequency = isFrequencyAllowedFor(newKind, newFrequencyChoice) ? newFrequencyChoice : EVERY_DAY;
  const [questChoice, setQuestChoice] = useState<string | null | undefined>(undefined);
  const addingRef = useRef(false);
  // The composer rests as one line; the rest unfolds while it is in use: focused,
  // holding text, or with a choice changed since the last Habit was added.
  const [composerFocused, setComposerFocused] = useState(false);
  const [choicesTouched, setChoicesTouched] = useState(false);
  const pointerInComposer = useRef(false);
  const composerOpen =
    composerFocused || newTitle !== "" || newNotes !== "" || newKind.kind !== "check" || choicesTouched;
  const chooseFrequency = (frequency: HabitFrequency) => {
    setChoicesTouched(true);
    setNewFrequency(frequency);
  };
  const chooseQuest = (questId: string | null | undefined) => {
    setChoicesTouched(true);
    setQuestChoice(questId);
  };

  // Inline Edit drawer (one habit at a time), and whether it holds unsaved edits.
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [editDirty, setEditDirty] = useState(false);
  const [detailHabitId, setDetailHabitId] = useState<string | null>(null);
  const editToggleRef = useRef<HTMLButtonElement | null>(null);

  const questMap = useMemo(() => {
    const map = new Map<string, Quest>();
    quests?.forEach((q) => map.set(q.id, q));
    return map;
  }, [quests]);

  const activeQuests = useMemo(
    () => (quests ?? []).filter((q) => !q.archived),
    [quests]
  );

  const activeQuestMap = useMemo(() => {
    const map = new Map<string, Quest>();
    activeQuests.forEach((q) => map.set(q.id, q));
    return map;
  }, [activeQuests]);

  // Default quest = first active quest (or null = Other work).
  const selectedQuestId: string | null =
    questChoice === null
      ? null
      : questChoice !== undefined && activeQuestMap.has(questChoice)
      ? questChoice
      : activeQuests[0]?.id ?? null;
  const otherSelected = quests !== undefined && selectedQuestId === null;

  // Today's instance, completed days and streak per habit (shared Habit Day rules).
  const habitDays = useMemo(
    () => summarizeHabitDays(habitTasks ?? [], todayKey, habits ?? []),
    [habitTasks, todayKey, habits]
  );

  // An Ended Habit (past its end date) leaves the list for the collapsed Ended section.
  const ended = useMemo(() => (habits ?? []).filter((h) => isEndedHabit(h, todayKey)), [habits, todayKey]);
  const current = useMemo(() => (habits ?? []).filter((h) => !ended.includes(h)), [habits, ended]);

  // Only Habits asked of today (scheduled, not Skipped) count toward "done today".
  const todayTally = useMemo(
    () => habitTodayTally(habits ?? [], habitDays.summaryFor, todayKey),
    [habits, habitDays, todayKey]
  );

  // Ended Habits count: the sync cap is on every Habit row (ADR-0001).
  const atHabitCap = (habits?.length ?? 0) >= MAX_SYNC_HABITS;

  const handleAdd = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const title = newTitle.trim();
    if (!title || !isHabitFrequencyValid(newFrequency) || addingRef.current || !newKind.valid || atHabitCap) return;
    addingRef.current = true;
    const notes = newNotes;
    const frequency = newFrequency;
    setNewTitle("");
    setNewNotes("");
    hudAudio.playClick();
    let created = false;
    try {
      created = await createHabit({
        title,
        notes,
        questId: selectedQuestId,
        frequency,
        ...newKind.fields(),
      });
    } finally {
      addingRef.current = false;
      if (created) {
        newKind.reset();
        setChoicesTouched(false);
      } else {
        setNewTitle((cur) => (cur === "" ? title : cur));
        setNewNotes((cur) => (cur === "" ? notes : cur));
      }
    }
  };

  const startEdit = (habit: Habit, toggle: HTMLButtonElement) => {
    hudAudio.playClick();
    if (!confirmDiscard(editingHabitId !== null && editDirty)) return;
    setEditDirty(false);
    editToggleRef.current = toggle;
    setEditingHabitId((cur) => (cur === habit.id ? null : habit.id));
  };

  // Closes the drawer of `habitId` (a late save of a drawer since closed leaves the open one alone).
  const closeEdit = (habitId: string) => {
    const toggle = editToggleRef.current;
    setEditingHabitId((cur) => (cur === habitId ? null : cur));
    setEditDirty(false);
    if (toggle?.closest("[data-habit-id]")?.getAttribute("data-habit-id") === habitId) toggle.focus();
  };

  const handleToggleToday = async (habit: Habit) => {
    const todayTask =
      habitDays.summaryFor(habit.id).todayTask ??
      (await ensureHabitTaskForDay(habit.id, todayKey));
    if (!todayTask) return;
    if (todayTask.status === "completed") {
      hudAudio.playClick();
      await reopenTaskById(todayTask.id);
    } else {
      hudAudio.playComplete();
      await completeTaskById(todayTask.id);
    }
  };

  const handleLogAmount = Count.useLogHabitAmount(todayKey, habitDays.summaryFor);
  const handleEditSlip = Avoid.useEditHabitSlip(todayKey);

  const handleFocusToday = async (habit: Habit) => {
    const todayTask =
      habitDays.summaryFor(habit.id).todayTask ??
      (await ensureHabitTaskForDay(habit.id, todayKey));
    if (!todayTask) return;
    if (todayTask.status === "completed") {
      await reopenTaskById(todayTask.id);
    }
    hudAudio.playLockOn();
    await initializeFocus(todayTask.id);
  };

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:py-12">
      {/* Header */}
      <div className="mb-8 sm:mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[clamp(1.625rem,2.2vw+1rem,2.25rem)] font-medium leading-tight tracking-tight text-white">
            Daily habits
          </h1>
          <p className="mt-2 max-w-[65ch] text-sm text-neutral-400">
            Recurring routines added to your Home queue every day.
          </p>
        </div>

        {/* Its line is held (hidden) while the Habits load, so the tally arriving moves nothing. */}
        {(habits === undefined || current.length > 0) && (
          <div
            className={`flex items-baseline gap-2 tabular-nums ${habits === undefined ? "invisible" : ""}`}
            aria-hidden={habits === undefined ? true : undefined}
          >
            <span className="display-figure text-2xl font-medium tracking-tight text-white">
              <RollingNumber value={`${todayTally.done} / ${todayTally.asked}`} />
            </span>
            <span className="text-sm text-hud-muted">done today</span>
          </div>
        )}
      </div>

      {/* Dashed Quick-Add Habit Box */}
      <form
        onSubmit={handleAdd}
        data-testid="habit-composer"
        data-open={composerOpen}
        onFocus={() => setComposerFocused(true)}
        // A press inside (a chip that does not take focus, as in Safari) is not leaving.
        onPointerDown={() => {
          pointerInComposer.current = true;
          setComposerFocused(true);
          window.addEventListener("pointerup", () => (pointerInComposer.current = false), { once: true });
        }}
        onBlur={(e) => {
          const next = e.relatedTarget;
          if (next instanceof Node && e.currentTarget.contains(next)) return;
          if (next === null && pointerInComposer.current) return;
          setComposerFocused(false);
        }}
        onKeyDown={(e) => {
          // Escape folds an untouched composer; a draft stays open (and is never cleared).
          if (e.key === "Escape" && !e.defaultPrevented && composerFocused && newTitle === "" && newNotes === "") {
            setComposerFocused(false);
          }
        }}
        className="relative mb-8 rounded-xl border border-white/[0.1] bg-surface/60 px-4 py-2 transition-colors focus-within:border-white/40"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            maxLength={MAX_HABIT_TITLE_LENGTH}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a daily habit..."
            aria-label="Add a daily habit"
            className="min-h-8 coarse:min-h-11 flex-1 bg-transparent px-1 py-1 text-sm text-white placeholder:text-hud-muted focus:outline-none"
          />

          <button
            type="submit"
            disabled={!newTitle.trim() || !isHabitFrequencyValid(newFrequency) || !newKind.valid || atHabitCap}
            className={BTN_PRIMARY}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Habit</span>
          </button>
        </div>

        <HeightReveal show={atHabitCap}>
          <p role="status" className="mt-2 text-xs text-warning">
            Hunt syncs up to {MAX_SYNC_HABITS} Habits. Delete one, ended ones included, to add another.
          </p>
        </HeightReveal>

        {/* The options float over the list under the title row, like a menu: typing a
            habit never pushes the habit cards down (CODING_STANDARDS: Layout shifts). */}
        <div className="absolute inset-x-0 top-full z-20 mt-1.5">
        <HeightReveal show={composerOpen}>
          <div data-testid="habit-composer-options" className="rounded-xl border border-white/[0.12] bg-raised px-4 pb-3 pt-1 shadow-2xl">
          <div className="pt-1">
            <input
              type="text"
              maxLength={MAX_LONG_TEXT_LENGTH}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes (optional)"
              aria-label="Habit notes (optional)"
              className="min-h-8 coarse:min-h-11 w-full bg-transparent px-1 py-1 text-xs text-neutral-200 placeholder:text-hud-muted focus:outline-none"
            />
          </div>

          {newKind.picker}

          <div className="mt-3 border-t border-white/[0.06] pt-3">
            <HabitFrequencyPicker
              label="Frequency for new habit"
              value={newFrequency}
              onChange={chooseFrequency}
              allowPerWeek={habitKindRules(newKind).allowsPerWeek}
            />
          </div>

          <NewHabitQuestPicker
            quests={activeQuests}
            selectedQuestId={selectedQuestId}
            otherSelected={otherSelected}
            onSelect={chooseQuest}
          />
          </div>
        </HeightReveal>
        </div>
      </form>

      {/* Habits List */}
      {habits === undefined ? (
        <div
          aria-busy="true"
          data-testid="habits-loading-skeleton"
          className="space-y-3.5"
        >
          {[0, 1].map((slot) => (
            <div
              key={slot}
              className="rounded-2xl border border-white/[0.06] bg-surface/70 p-5 pl-6"
            >
              <div className="h-5 w-1/2 animate-pulse rounded-lg bg-white/[0.06]" />
              <div className="mt-3.5 h-4 w-1/3 animate-pulse rounded-lg bg-white/[0.04]" />
            </div>
          ))}
        </div>
      ) : current.length === 0 ? (
        <EmptyState title={habits.length === 0 ? "No Habits yet" : "No current Habits"}>
          {habits.length === 0
            ? "Add one above and it joins your Home queue on the days it asks for."
            : "Restart one from Ended below, or add one above."}
        </EmptyState>
      ) : (
        <div className="space-y-3.5">
          {current.map((habit) => {
            const linkedQuest = habit.questId ? questMap.get(habit.questId) : undefined;
            const style = accentStyle(linkedQuest?.accentColor ?? "slate");
            const questLabel = linkedQuest ? linkedQuest.title : "Other work";
            const summary = habitDays.summaryFor(habit.id);
            const { doneToday, todayTask, askedToday } = summary;
            const skippedToday = summary.skipState === "skipped";
            const isEditing = editingHabitId === habit.id;
            const weekly = summary.week !== null;
            // A Count Habit logs +1 / an exact total, an Avoid Habit a Slip (never a tick) on a day it asks for.
            const row = habitRowMode(habit, summary);
            const isCount = row.mode === "count";
            const todayAmount = habitDayAmount(todayTask);
            const isAvoid = row.mode === "slip";
            // A Skip is undone in place: a skipped Count / Avoid day keeps its controls' space, hidden.
            const kind = habitKindOf(habit);
            const countSlot = kind === "count" && (isCount || skippedToday);
            const avoidSlot = kind === "avoid" && (isAvoid || skippedToday);
            // Undefined until the day Tasks load, so a Streak filling in on load is not "reached".
            const milestone = habitTasks === undefined ? undefined : habitStreakMilestone(summary);

            return (
              <div
                key={habit.id}
                data-testid="habit-row"
                data-habit-id={habit.id}
                className="cq-card group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface shadow-card-rim transition-colors hover:border-white/[0.15]"
              >
                <div
                  className={`absolute bottom-3.5 left-0 top-3.5 w-1 rounded-r-full ${style.bg} ${
                    doneToday ? "opacity-45" : ""
                  }`}
                />

                <div className="p-4 sm:p-5 pl-5 sm:pl-6">
                  <div className="flex items-start justify-between gap-3 sm:gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-3.5">
                      {isAvoid ? (
                        <Avoid.AvoidDayMark slipped={habitDaySlips(todayTask) > 0} accentText={style.text} />
                      ) : isCount ? (
                        <Count.CountHabitPlusButton habit={habit} met={doneToday} accentBg={style.bg} onAdd={() => void handleLogAmount(habit, "+1")} onLongPress={() => openAmount(habit.id)} />
                      ) : (
                        <HabitTodayCheck
                          title={habit.title}
                          askedToday={askedToday}
                          weekly={weekly}
                          doneToday={doneToday}
                          accentBg={style.bg}
                          onToggle={() => void handleToggleToday(habit)}
                          milestone={milestone}
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setDetailHabitId(habit.id)}
                          aria-label={`Open habit: ${habit.title}`}
                          className={`-my-1 min-h-8 max-w-full rounded-md py-1 text-left break-words [overflow-wrap:anywhere] [text-wrap:pretty] text-base font-medium leading-snug transition-[color,opacity] duration-150 ease-out hover:text-accent active:opacity-80 coarse:min-h-11 ${
                            doneToday
                              ? "text-hud-muted line-through"
                              : skippedToday
                              ? "text-hud-muted"
                              : "text-white"
                          }`}
                        >
                          {habit.title}
                        </button>
                        {habit.notes && (
                          <p className="mt-1 max-w-[70ch] break-words text-xs text-hud-muted">
                            {habit.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {/* Done today: an invisible stand-in keeps the slot so the title never reflows. */}
                      {!row.focusable && row.holdsFocusSlot && (
                        <span aria-hidden="true" data-testid="focus-slot" className="h-9 w-9 shrink-0 coarse:h-11 coarse:w-11" />
                      )}
                      {row.focusable && (
                        <button
                          type="button"
                          onClick={() => void handleFocusToday(habit)}
                          aria-label={`Start focus: ${habit.title}`}
                          title="Start focus"
                          className="grid h-9 w-9 coarse:h-11 coarse:w-11 place-items-center rounded-lg text-neutral-400 transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:opacity-80"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => startEdit(habit, e.currentTarget)}
                        aria-label={`Edit habit ${habit.title}`}
                        aria-expanded={isEditing}
                        title="Edit habit"
                        className="grid h-9 w-9 coarse:h-11 coarse:w-11 place-items-center rounded-lg text-hud-muted transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:opacity-80"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                      <ConfirmDeleteButton
                        label={`Delete habit ${habit.title}`}
                        confirmLabel="Delete habit?"
                        onConfirm={() => deleteHabit(habit.id)}
                        className="ml-1 flex h-9 min-w-9 coarse:h-11 coarse:min-w-11 items-center justify-center rounded-lg px-2 text-hud-muted hover:bg-white/[0.05] hover:text-danger data-[state=armed]:opacity-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </ConfirmDeleteButton>
                    </div>
                  </div>

                  {/* Metadata Row: Frequency pill, Quest pill, week strip, Streak & Success Rate */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 pl-8">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.02] px-2.5 py-0.5 text-xs text-hud-muted">
                        <Repeat className="h-3 w-3" aria-hidden="true" />
                        <span>{habitFrequencyLabel(habitFrequencyOn(habit, todayKey))}</span>
                      </span>
                      <HabitReminderBadge times={habit.reminderTimes} />

                      {countSlot && (
                        <StableSlot
                          active={isCount ? "on" : null}
                          states={{ on: <Count.CountProgressButton habit={habit} amount={todayAmount} onOpen={() => openAmount(habit.id)} /> }}
                        />
                      )}
                      {avoidSlot && (
                        <StableSlot
                          active={isAvoid ? "on" : null}
                          states={{ on: <Avoid.AvoidSlipControls habit={habit} slips={habitDaySlips(todayTask)} onLog={() => handleEditSlip(habit, "log")} onUndo={() => handleEditSlip(habit, "undo")} /> }}
                        />
                      )}

                      <span className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-xs text-neutral-300">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.bg}`}
                        />
                        <span className="max-w-[160px] truncate" title={questLabel}>
                          {questLabel}
                        </span>
                      </span>
                    </div>

                    {/* Skip today, week strip, Streak and Success Rate */}
                    <div className="flex flex-wrap items-center gap-3">
                      <HabitSkipToday
                        habit={habit}
                        todayKey={todayKey}
                        outcome={summary.skipState}
                        weekly={weekly}
                        focusRunning={todayTask?.status === "active"}
                      />
                      <HabitCardStats
                        summary={summary}
                        todayKey={todayKey}
                        metClass={style.bg}
                        milestone={milestone}
                      />
                    </div>
                  </div>

                  <HeightReveal show={isCount && amountHabitId === habit.id}>
                    <Count.CountAmountForm habit={habit} amount={todayAmount} onClose={closeAmount}
                      onSave={(amount) => { closeAmount(); void handleLogAmount(habit, amount); }} />
                  </HeightReveal>
                </div>

                <HeightReveal show={isEditing}>
                  <div className="border-t border-white/[0.06] bg-sunken px-6 py-4">
                    <HabitEditForm habit={habit} todayKey={todayKey} quests={activeQuests} onDirtyChange={setEditDirty}
                      onSaved={() => closeEdit(habit.id)} onCancel={() => closeEdit(habit.id)} />
                  </div>
                </HeightReveal>
                {detailHabitId === habit.id && (
                  <HabitDetail habit={habit} todayKey={todayKey} summary={summary} metClass={style.bg} quests={activeQuests}
                    onClose={() => setDetailHabitId(null)} />
                )}
              </div>
            );
          })}
        </div>
      )}
      <EndedHabitsSection habits={ended} summaryFor={habitDays.summaryFor} todayKey={todayKey} questMap={questMap} />
    </div>
  );
}
