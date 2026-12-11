# ADR-0012: Sealed History leaves the sync payload

Status: Accepted · Date: 2026-12-11

## Context

Each sync sends the whole state (ADR-0001), and history is
never deleted: Habit days are Task rows (ADR-0008), and
every focus session adds a Time Log. Row sizes measured in
a real `hunt-sync.json` put the growth at about 2–3 MB a
year. The hub refuses a merged state over 16 MB, so after
about 5–7 years every sync would fail with no way back, and
long before then each POST blocks the hub for over a
second.

## Options considered

- **Raise the byte cap.** This only moves the cliff, and
  makes every save, sync and parse on the phone slower.
- **Delta sync or an op-log.** It would bound transfers,
  but it replaces ADR-0001's merge and needs cursors on
  three clients.
- **Seal old closed rows.** Rows that can no longer change
  on their own stop travelling. Each device keeps its own
  copy.

## Decision

`src/lib/sealedHistory.ts`, exported through HuntCore, so
the desktop, the hub and the phone seal the same rows:

- A **Task** is sealed when it is closed, and its newest
  stamp (`updatedAt`, `completedAt`, `createdAt`) is from
  before the cutoff, `SEAL_AFTER_DAYS` (400) local days
  back. Closed means completed, or a Habit day dated before
  the cutoff. Open Tasks and Errands never seal.
- A **Time Log** is sealed once it ended before the
  cutoff.
- Clients leave sealed rows out of the request, and keep
  them. A merge is a union: only tombstones delete, so a
  row the other side does not send is never removed.
- Editing a sealed row stamps it now (R6), which unseals
  it, so the edit syncs like any other.
- The hub takes sealed rows out of its stored state, after
  merging them into `data/archive/hunt-archive-YYYY.json`
  (one SyncPayload per year of the rows' dates; the desktop
  can import it). If the archive cannot be written, the
  rows stay in the live file.
- The hub answers `nearLimit` once the stored state passes
  75% of the cap. Both apps show it in their sync status as
  a backstop.

Two cheaper changes ship with it:

- The hub keeps the stored state in memory, keyed by the
  file's size and mtime, and writes compact JSON.
- It answers `unchanged` when the merge added nothing to
  what the client sent, so the client skips its apply.

## Consequences

- The live payload stays at about 13 months of history,
  around 3 MB, however long Hunt is used.
- A newly paired or reinstalled device gets only the live
  window. Older history stays on the devices that had it
  and in the hub's archive. On a new device, a streak
  longer than the window, or a year view reaching past it,
  starts at the cutoff.
- A browser copy of the phone page whose localStorage is
  full saves itself without its sealed rows instead of
  failing. The APK keeps everything in its own file.
- An older client still sends sealed rows. The hub seals
  them again, finds them already archived, and writes
  nothing.
