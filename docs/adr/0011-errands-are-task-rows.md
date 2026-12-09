# ADR-0011: Errands are Task rows

Status: Accepted · Date: 2026-12-09

## Context

Some things to do are not work toward a Quest: call
someone, check the internet connection, buy something.
Filed as Other work they sat in Today's queue with a play
button, Focus and time logging, beside real Quest work.
The user wants them apart from Quests and apart from Lists,
with a date and a reminder only when they choose, and an
Errand left undone should come back the next day.

## Options considered

- **A second app.** Clean separation, but a second sync
  client and pairing (ADR-0002), a second APK and signing
  key (ADR-0004), and the reminder and Widget plumbing
  (ADR-0006, ADR-0007) built twice. Two places to check
  for one day.
- **A separate Errand collection.** A clean model, but a
  new synced collection (ADR-0001's checklist), and
  reminders, the Day Widget and Plan the week would each
  need a second path, as ADR-0008 found for Habit days.
- **Task rows with a flag.** An Errand is an ordinary
  Task row with `errand: true`.

## Decision

An Errand is a Task row with `errand: true` and
`questId: null`. `isErrand` in `src/lib/dateUtils.ts`
(exported through HuntCore) is the one test both apps use.

- **Rolls over.** The existing `isTaskVisibleToday`
  already brings an open undated or overdue Task into
  today, so an Errand needs no rule of its own: undone, it
  shows on every later day until done or deleted.
- **Date and reminder are optional.** Creating an Errand
  may leave `scheduledDate` unset. A reminder still needs
  a date (`taskReminder` in `src/lib/reminders.ts`), so an
  undated Errand shows no reminder field until it gets a
  day. A reminder fires once, on its date; a rolled-over
  Errand does not remind again.
- **Never focused or timed.** `pickNextFocusTask` and
  every Focus start skip Errands, and Errand rows have no
  play button, so an Errand never gets a TimeLog. It has
  no Checklist (`canHoldChecklist`): a set of items is a
  List.
- **Its own section.** Today lists open Errands in an
  "Errands" section after Other work, on both apps; they
  stay out of Next up, Up next and the queue count, and a
  Quest filter hides them as it hides Other work. Plan the
  week shows them on their day without a play button.
- **Not work.** Review's completed-task counts and the
  Quest science audit leave Errands out; the heatmap keeps
  counting them as things done that day.

## Consequences

- Sync, reminders, the Day Widget and Pending Ticks work
  for Errands with no change: they are Tasks. `errand` is
  listed in `TASK_FIELDS` (`src/lib/syncValidate.ts`); an
  older server keeps it anyway, as a scalar extra
  (`copyScalarExtras`).
- Errands count toward `MAX_SYNC_TASKS`, shared with
  every other Task.
- Every new place that reads open Tasks for work (Focus,
  queue counts, time) must ask `isErrand`, as it already
  asks `habitId` for Habit days.
- An older phone app shows an Errand as Other work (with
  a play button) until it is updated; the flag survives
  its edits, since rows are changed in place.
