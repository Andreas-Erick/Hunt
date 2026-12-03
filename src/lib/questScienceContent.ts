import type { QuestAccent } from "./domainTypes";

export type GuideTabId = "quests" | "tasks" | "system" | "workshop";

export interface SciencePrinciple {
  id: string;
  number: string;
  title: string;
  /** Where the idea comes from, shown as a plain source line under the explanation. */
  source: string;
  accent: QuestAccent;
  science: string;
  inHunt: string;
  avoid: string;
  aimFor: string;
}

export interface RhythmStep {
  id: string;
  step: string;
  title: string;
  view: "quests" | "plan" | "command" | "telemetry";
  viewLabel: string;
  accent: QuestAccent;
  summary: string;
  practice: string;
}

export interface TaskWorkshopPreset {
  id: string;
  label: string;
  kind: "weak" | "strong";
  title: string;
  notes: string;
}

export interface QuestWorkshopPreset {
  id: string;
  label: string;
  kind: "weak" | "strong";
  title: string;
  description: string;
  targetWeeklyHours: number;
  accent: QuestAccent;
}

export const GUIDE_TABS: ReadonlyArray<{
  id: GuideTabId;
  label: string;
}> = [
  { id: "quests", label: "Quests" },
  { id: "tasks", label: "Tasks" },
  { id: "system", label: "Weekly System" },
  { id: "workshop", label: "Workshop & Audit" },
];

export const QUEST_PRINCIPLES: ReadonlyArray<SciencePrinciple> = [
  {
    id: "goal-shielding",
    number: "01",
    title: "Cap active Quests at 1 to 3",
    source: "Shah, Friedman & Kruglanski (2002), goal shielding",
    accent: "cyan",
    science:
      "When one goal is clearly in focus, competing goals come to mind less often. A long list of equal priorities works against that: every one of them keeps asking for attention, and none gets a real share of the week.",
    inHunt:
      "Keep 1 to 3 active Quests with distinct color identities. Everything else belongs in Other work or waits until a slot opens.",
    avoid: "7 vague life buckets: Career, Health, Finance, Reading, Social, Side Hustle, Admin",
    aimFor: "3 clear Quests: Launch my idea (12h), Write every week (5h), Run a half marathon (4h)",
  },
  {
    id: "input-over-output",
    number: "02",
    title: "Measure weekly input hours, not distant outcomes",
    source: "Locke & Latham (2002), goal setting; Bandura (1997), self-efficacy",
    accent: "emerald",
    science:
      "Outcome goals ('get 10,000 users') give slow, noisy feedback that is partly out of your hands. Hours of focused work are fully yours and show up every week, so you can see whether you are keeping the pace you set.",
    inHunt:
      "Set each Quest's weekly target (h/wk) to a sustainable deep-work budget — usually 12 to 25 hours combined across all Quests.",
    avoid: "Become a bestselling author this year (zero weekly signal you control)",
    aimFor: "Write every week — 5 h/wk of focused drafting and editing",
  },
  {
    id: "intrinsic-anchor",
    number: "03",
    title: "Anchor every Quest to intrinsic meaning",
    source: "Deci & Ryan (2000), self-determination theory",
    accent: "amber",
    science:
      "People tend to stick with goals they chose and care about longer than goals they feel they 'should' pursue, especially once the novelty wears off.",
    inHunt:
      "Use the Quest Description to state why this pursuit matters to you and what concrete kind of work actually moves it forward.",
    avoid: "Empty description, or 'Because I should work harder'",
    aimFor: "Primary product engineering and shipping v1 so I master building software end-to-end.",
  },
  {
    id: "protect-deep-work",
    number: "04",
    title: "Separate Quest work from Maintenance ('Other')",
    source: "Newport (2016), Deep Work",
    accent: "cyan",
    science:
      "Admin tasks (invoices, inbox replies, errands) finish fast and feel productive. Counted in the same bucket as demanding work, they can hide how little of that work actually happened.",
    inHunt:
      "Tag operational chores as Other (slate). Check your Quest vs. Other ratio in Review each week so Quest hours stay honest.",
    avoid: "Logging tax emails and receipt filing under your 'Launch my idea' Quest",
    aimFor: "Tagging 'Reconcile monthly cloud invoices' under Other so deep work is measured cleanly",
  },
];

export const TASK_PRINCIPLES: ReadonlyArray<SciencePrinciple> = [
  {
    id: "implementation-intentions",
    number: "01",
    title: "Start with a concrete physical verb",
    source: "Gollwitzer & Sheeran (2006), implementation intentions",
    accent: "cyan",
    science:
      "Deciding in advance exactly what you will do makes it more likely you do it; a meta-analysis of 94 studies found a medium-to-large effect on reaching goals. A vague noun means you have to plan before you can start.",
    inHunt:
      "Phrase every task so the first 30 seconds are unmistakable the moment you press Focus.",
    avoid: "Website · Essay · Work on marathon prep",
    aimFor: "Sketch 3 hero layout wireframes on paper · Draft the opening 400 words of essay #4",
  },
  {
    id: "single-sitting-scope",
    number: "02",
    title: "Size tasks to one focus bout (20–90 min)",
    source: "Masicampo & Baumeister (2011), unfulfilled goals and plans",
    accent: "emerald",
    science:
      "Unfinished goals keep coming back to mind until you have a concrete plan for them. A task that spans days is really a project, and it is hard to know where to begin.",
    inHunt:
      "Break milestones into single-sitting actions. If a task sits untouched for two days, split it in half until starting feels easy.",
    avoid: "Build entire authentication, onboarding, and billing system",
    aimFor: "Implement password-reset token validation and add boundary tests",
  },
  {
    id: "clear-done-line",
    number: "03",
    title: "Define a visible 'Done' line",
    source: "Amabile & Kramer (2011), The Progress Principle",
    accent: "amber",
    science:
      "Amabile and Kramer's diary study found that making progress on meaningful work was the event most often linked to good workdays. Without a finish line, a task never feels done, even after hours on it.",
    inHunt:
      "Include a crisp boundary in the title or add a 1-line Definition of Done in the task Notes drawer before you hit Start.",
    avoid: "Research marketing strategies (infinite rabbit hole)",
    aimFor: "Read 3 competitor pricing pages and summarize 5 takeaways in Notes",
  },
  {
    id: "single-task-sequence",
    number: "04",
    title: "Rank and execute one task at a time",
    source: "Rubinstein, Meyer & Evans (2001), task switching; Leroy (2009), attention residue",
    accent: "cyan",
    science:
      "Every switch between tasks costs time, and part of your attention stays on the task you left. Finishing one thing before starting the next avoids paying that cost over and over.",
    inHunt:
      "Order your top 3–5 priorities on Home, enter distraction-free Focus, and let completed bursts build Today's Done-List.",
    avoid: "Keeping 8 'urgent' tasks half-open across tabs all afternoon",
    aimFor: "Lock onto rank #1 in Focus until finished or intentionally paused",
  },
];

export const RHYTHM_STEPS: ReadonlyArray<RhythmStep> = [
  {
    id: "step-quests",
    step: "Step 1",
    title: "Choose 1–3 Quests & weekly hour targets",
    view: "quests",
    viewLabel: "Open Quests",
    accent: "cyan",
    summary:
      "Set a focused roster of 1–3 Quests with honest weekly input budgets (typically 12–25 h/wk total deep work).",
    practice:
      "Keep descriptions centered on why the Quest matters and what high-leverage work moves it forward.",
  },
  {
    id: "step-plan",
    step: "Step 2",
    title: "Sketch 2–4 concrete steps per day",
    view: "plan",
    viewLabel: "Open Plan",
    accent: "amber",
    summary:
      "Rigid hour-by-hour calendars shatter on the first unexpected interruption. A light daily list of 2–4 well-scoped tasks absorbs real-world variance without guilt.",
    practice:
      "Spend 5 minutes the evening before picking tomorrow's concrete #1 step so you start with zero friction.",
  },
  {
    id: "step-focus",
    step: "Step 3",
    title: "Single-task in Focus & build a Done-List",
    view: "command",
    viewLabel: "Open Home",
    accent: "emerald",
    summary:
      "Work top-down from rank #1 in distraction-free Focus. Instead of judging yourself against an idealized schedule, watch your completed blocks form an honest Done-List timeline.",
    practice:
      "When resistance spikes, commit to just 10 minutes on the first concrete verb — initiation breaks inertia.",
  },
  {
    id: "step-review",
    step: "Step 4",
    title: "Review ratios & recalibrate weekly",
    view: "telemetry",
    viewLabel: "Open Review",
    accent: "cyan",
    summary:
      "Once a week, compare logged Quest hours against targets and inspect your Quest vs. Other balance. Missing a target is calibration data, not moral failure.",
    practice:
      "If you miss a weekly target two weeks in a row, lower the target by 20% to rebuild reliable momentum.",
  },
];

export const TASK_LAB_PRESETS: ReadonlyArray<TaskWorkshopPreset> = [
  {
    id: "weak-vague",
    label: "Weak: Vague noun",
    kind: "weak",
    title: "Website",
    notes: "",
  },
  {
    id: "weak-project",
    label: "Weak: Hidden project",
    kind: "weak",
    title: "Work on entire launch and marketing and docs",
    notes: "",
  },
  {
    id: "strong-writing",
    label: "Strong: Writing",
    kind: "strong",
    title: "Draft 500 words for the intro section of essay #4",
    notes: "Done when the hook, core thesis, and 1 concrete example are written.",
  },
  {
    id: "strong-coding",
    label: "Strong: Building",
    kind: "strong",
    title: "Implement CSV export button and verify 3 edge cases",
    notes: "Test empty table, commas in titles, and UTF-8 characters.",
  },
];

export const QUEST_LAB_PRESETS: ReadonlyArray<QuestWorkshopPreset> = [
  {
    id: "weak-overbooked",
    label: "Weak: Vague & overbooked",
    kind: "weak",
    title: "Be successful",
    description: "",
    targetWeeklyHours: 45,
    accent: "cyan",
  },
  {
    id: "strong-craft",
    label: "Strong: Calibrated craft",
    kind: "strong",
    title: "Ship v1 of my audio plugin",
    description:
      "Build core DSP engine, minimal UI, and beta test with 5 musicians to master real-time audio engineering.",
    targetWeeklyHours: 10,
    accent: "emerald",
  },
];
