import { db } from "@/lib/db";
import { dateKeyFromOffset, toLocalDateKey } from "@/lib/dateUtils";
import type { Quest, Task } from "@/lib/domainTypes";

/**
 * A small populated database for view tests: 3 Quests plus queued tasks for
 * today and the next two days, and no history. (Until 2026-12-08 the desktop
 * app wrote these rows itself on first run; it now starts empty, like the
 * phone, and greets the user with a welcome instead.)
 */
export async function seedStarterData(): Promise<void> {
  const now = Date.now();
  const todayKey = toLocalDateKey(now);
  const tomorrowKey = dateKeyFromOffset(todayKey, 1);
  const inTwoDaysKey = dateKeyFromOffset(todayKey, 2);

  const defaultQuests: Quest[] = [
    {
      id: "quest-slot-0",
      slotIndex: 0,
      code: "CORE-ARCH",
      title: "Launch my idea",
      description:
        "Primary product architecture, core engineering milestones, and shipping the v1 release.",
      accentColor: "cyan",
      targetWeeklyHours: 12,
      archived: false,
      createdAt: now,
    },
    {
      id: "quest-slot-1",
      slotIndex: 1,
      code: "WRITING",
      title: "Write every week",
      description:
        "Publish deep technical essays, product updates, and share insights consistently.",
      accentColor: "amber",
      targetWeeklyHours: 5,
      archived: false,
      createdAt: now,
    },
    {
      id: "quest-slot-2",
      slotIndex: 2,
      code: "MARATHON",
      title: "Run a half marathon",
      description:
        "Zone-2 aerobic base building, long runs, and deliberate physical conditioning.",
      accentColor: "emerald",
      targetWeeklyHours: 4,
      archived: false,
      createdAt: now,
    },
  ];

  const defaultTasks: Task[] = [
    // Today's active/queued tasks
    {
      id: "tsk-01",
      title: "Design the next chapter",
      notes:
        "Outline core user flow, finalize focus timer interactions, and review weekly progress metrics.",
      questId: "quest-slot-0",
      status: "queued",
      rank: 1000,
      accumulatedSeconds: 0,
      scheduledDate: todayKey,
      createdAt: now,
    },
    {
      id: "tsk-02",
      title: "Make the first impression feel effortless",
      notes:
        "Refine onboarding interactions and eliminate any unnecessary setup friction.",
      questId: "quest-slot-0",
      status: "queued",
      rank: 2000,
      accumulatedSeconds: 0,
      scheduledDate: todayKey,
      createdAt: now,
    },
    {
      id: "tsk-03",
      title: "Draft this week's essay",
      notes:
        "Focus on the 6 principles of calm productivity: Done-list over rigid timeblocking, and Input over Output.",
      questId: "quest-slot-1",
      status: "queued",
      rank: 3000,
      accumulatedSeconds: 0,
      scheduledDate: todayKey,
      createdAt: now,
    },
    {
      id: "tsk-04",
      title: "Easy 5 km. Leave the headphones at home.",
      notes: "Nasal breathing pace, enjoy the route.",
      questId: "quest-slot-2",
      status: "queued",
      rank: 4000,
      accumulatedSeconds: 0,
      scheduledDate: todayKey,
      createdAt: now,
    },
    // Other / Maintenance work for today
    {
      id: "tsk-05",
      title: "Reconcile monthly cloud invoices & receipts",
      notes: "Export billing CSVs to accounting folder.",
      questId: null,
      status: "queued",
      rank: 5000,
      accumulatedSeconds: 0,
      scheduledDate: todayKey,
      createdAt: now,
    },
    // Tomorrow planned tasks (for "Plan the week")
    {
      id: "tsk-tom-01",
      title: "Polish the details that matter",
      notes: "Micro-interactions, keyboard shortcuts, and visual balance.",
      questId: "quest-slot-0",
      status: "queued",
      rank: 6000,
      accumulatedSeconds: 0,
      scheduledDate: tomorrowKey,
      createdAt: now,
    },
    {
      id: "tsk-tom-02",
      title: "Publish this week's essay",
      notes: "Final proofread and send to newsletter subscribers.",
      questId: "quest-slot-1",
      status: "queued",
      rank: 7000,
      accumulatedSeconds: 0,
      scheduledDate: tomorrowKey,
      createdAt: now,
    },
    // In 2 days planned tasks
    {
      id: "tsk-sat-01",
      title: "Long run · enjoy the route",
      notes: "12 km easy aerobic pace.",
      questId: "quest-slot-2",
      status: "queued",
      rank: 8000,
      accumulatedSeconds: 0,
      scheduledDate: inTwoDaysKey,
      createdAt: now,
    },
  ];

  await db.transaction("rw", db.quests, db.tasks, async () => {
    await db.quests.bulkPut(defaultQuests);
    await db.tasks.bulkPut(defaultTasks);
  });
}
