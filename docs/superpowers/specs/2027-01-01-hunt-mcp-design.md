# Hunt MCP server: design

Status: approved 2027-01-01 (option 2: read, add, edit, tick)

## Why

Plan and log by chatting with Claude on the laptop: "what's
left today?", "add these Tasks to Thursday", "how did my week
go?"

## What it does

- **See:** a day's plan, a week, Quests with hours against
  target, Habits with Streaks, Errands, Lists, a review of
  logged time.
- **Change:** add, edit, reschedule, complete or reopen Tasks
  and Errands; log a Habit day (tick, amount, Slip, Skip); add
  and tick List items.

## What it never does

- Delete anything. Deletions spread to every device.
- Start, stop or finish the focus timer. A Task in focus is
  refused for completing, and told so.
- Create or restructure Quests, Habits or Lists.
- Open anything new to the network.

## Rules

- Streaks, limits, stamps and merging come from Hunt's own
  `src/lib` modules, never from a second copy.
- Hunt closed, a wrong key or a failed save is a plain message,
  and nothing is changed. The pairing key is never printed,
  and never created by the MCP server.
- A change is reported as done only once the hub's answer
  contains it.

## Approaches

- **A client of the sync hub over stdio (picked).** One more
  device: the hub validates, merges, backs up and saves.
  Trade-off: Hunt must be running.
- **Read and write `data/hunt-sync.json` directly.** Works with
  Hunt closed, but races the running hub and skips its checks.
- **An HTTP MCP endpoint inside the app.** No extra process,
  but it puts a new door on a server that listens on the LAN.

## Left to the builder

Tool names, answer shapes, module split.
