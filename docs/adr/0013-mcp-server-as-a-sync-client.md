# ADR-0013: The MCP server is a sync client

Status: Accepted · Date: 2027-01-01

## Context

An AI assistant on the laptop should be able to read Hunt and
make everyday changes. The data lives in each device's own
store and in the hub's file (ADR-0002), and every change has
to survive the merge (ADR-0001).

## Options considered

- **Read and write the hub's file directly.** Works with Hunt
  closed, but races the running hub and skips its checks and
  backups.
- **An HTTP MCP endpoint in the app.** No extra process, but
  a new door on a server that listens on the LAN.
- **A local process that syncs like a phone.** Uses the door
  that is already there, with the same key.

## Decision

`scripts/hunt-mcp.mjs` runs `src/mcp/` over stdio.

- It reads the state from `/api/sync` and posts only the rows
  it changed. The hub validates, merges, backs up and saves.
- It only ever talks to `127.0.0.1`. It reads the pairing key
  from the data folder, and never creates or prints it.
- Rows, Outcomes, Streaks and reviews come from the shared
  `src/lib` rules.
- Edits run one at a time, and count as saved only when the
  hub's answer holds them.
- No tool deletes, runs the focus timer, or creates Quests,
  Habits or Lists. A deletion reaches every device and can't
  be undone, and only the device running a session may log it.
- The script bundles the source on each start, so it can't go
  stale.

## Consequences

- It works only while Hunt is running.
- What an assistant reads goes to its provider. The server is
  off until the user adds it to their assistant.
- An open Hunt window shows a change at its next sync, within
  about 5 seconds.
- It sees the live state only: Sealed History (ADR-0012) is
  missing, so a Streak longer than about 13 months reads
  shorter than on a device that has the older days.
- It ships with the source, not with the Windows installer.
