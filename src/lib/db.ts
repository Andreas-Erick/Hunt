import Dexie, { type EntityTable } from "dexie";
import type { Habit, List, Quest, Task, TimeLog } from "./domainTypes";
import { compareQuestSlot } from "./dateUtils";
import { DEMO_DATABASE_NAME, IS_WEB_DEMO, NATIVE_DATABASE_NAME } from "./webDemo";

class CommandCenterDB extends Dexie {
  quests!: EntityTable<Quest, "id">;
  tasks!: EntityTable<Task, "id">;
  timeLogs!: EntityTable<TimeLog, "id">;
  habits!: EntityTable<Habit, "id">;
  lists!: EntityTable<List, "id">;

  constructor() {
    super(IS_WEB_DEMO ? DEMO_DATABASE_NAME : NATIVE_DATABASE_NAME);

    this.version(1).stores({
      quests: "id, slotIndex, archived",
      tasks: "id, [status+rank], status, rank, questId, completedAt",
      timeLogs: "id, dateKey, questId, taskId, startTime, [dateKey+questId]",
    });

    this.version(2).stores({
      quests: "id, slotIndex, archived",
      tasks: "id, [status+rank], status, rank, questId, scheduledDate, completedAt",
      timeLogs: "id, dateKey, questId, taskId, startTime, [dateKey+questId]",
    });

    this.version(3).stores({
      quests: "id, slotIndex, archived",
      tasks: "id, [status+rank], status, rank, questId, scheduledDate, habitId, completedAt",
      timeLogs: "id, dateKey, questId, taskId, startTime, [dateKey+questId]",
      habits: "id, rank, questId",
    });

    // Standalone Lists, a synced collection of their own (read whole, sorted by rank in memory).
    this.version(4).stores({
      quests: "id, slotIndex, archived",
      tasks: "id, [status+rank], status, rank, questId, scheduledDate, habitId, completedAt",
      timeLogs: "id, dateKey, questId, taskId, startTime, [dateKey+questId]",
      habits: "id, rank, questId",
      lists: "id",
    });

    // Yield stale connections on schema upgrades while keeping auto-open enabled
    // (Dexie 4's default close() sets disableAutoOpen: true, which permanently
    // locks out liveQueries in this tab if a versionchange fires during boot).
    this.on("versionchange", () => {
      this.close({ disableAutoOpen: false });
    });
  }
}

export const db = new CommandCenterDB();

/** Reads all quests from the primary store and sorts safely in memory. */
export async function loadSortedQuests(): Promise<Quest[]> {
  return (await db.quests.toArray()).sort(compareQuestSlot);
}
