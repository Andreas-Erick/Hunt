"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  FlaskConical,
  ListChecks,
  Repeat,
  X,
} from "lucide-react";
import { accentStyle } from "@/lib/questAccents";
import { useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import { APP_VERSION } from "@/lib/version";
import {
  GUIDE_TABS,
  QUEST_PRINCIPLES,
  RHYTHM_STEPS,
  TASK_PRINCIPLES,
  type GuideTabId,
  type SciencePrinciple,
} from "@/lib/questScienceContent";
import { GuideLabSection } from "./GuideLabSection";

const PRESSABLE =
  "transition-colors duration-150 ease-out active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/70";

function TabIcon({ id }: { id: GuideTabId }) {
  if (id === "quests") return <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (id === "tasks") return <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (id === "system") return <Repeat className="h-4 w-4 shrink-0" aria-hidden="true" />;
  return <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

/** One flat principle: rule, plain explanation with its source, how it applies
 *  in Hunt, then an avoid / aim-for pair. A divider separates principles; no
 *  nested boxes. `cq-card` keeps the @container query for the two-column pair. */
function PrincipleCard({ principle }: { principle: SciencePrinciple }) {
  const style = accentStyle(principle.accent);
  return (
    <article
      data-testid={`principle-${principle.id}`}
      className="cq-card min-w-0 border-t border-white/[0.08] pt-6"
    >
      <h2 className="flex items-baseline gap-2.5 text-lg font-medium tracking-tight text-white">
        <span className={`h-2 w-2 shrink-0 -translate-y-0.5 rounded-full ${style.bg}`} aria-hidden="true" />
        <span>{principle.title}</span>
      </h2>

      <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-neutral-300">
        {principle.science}
      </p>
      <p className="mt-1.5 text-xs text-hud-muted">Source: {principle.source}</p>

      <p className="mt-4 max-w-[68ch] text-sm leading-relaxed text-neutral-200">
        <span className="font-medium text-hud-cyan">In Hunt: </span>
        {principle.inHunt}
      </p>

      <div className="cq-two-col mt-4">
        <p className="flex min-w-0 items-start gap-2 break-words text-xs leading-relaxed text-neutral-300">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hud-crimson" aria-hidden="true" />
          <span>
            <span className="sr-only">Avoid: </span>
            {principle.avoid}
          </span>
        </p>
        <p className="flex min-w-0 items-start gap-2 break-words text-xs leading-relaxed text-neutral-200">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hud-emerald" aria-hidden="true" />
          <span>
            <span className="sr-only">Aim for: </span>
            {principle.aimFor}
          </span>
        </p>
      </div>
    </article>
  );
}

/** Plain text link to the next Guide tab, in place of a call-to-action banner. */
function NextTabLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex min-h-8 coarse:min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-neutral-300 hover:text-white ${PRESSABLE}`}
      >
        <span>{label}</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function GuideView() {
  const setActiveView = useCommandStore((s) => s.setActiveView);
  const [activeTab, setActiveTab] = useState<GuideTabId>("quests");
  const tabRefs = useRef<Partial<Record<GuideTabId, HTMLButtonElement | null>>>({});
  const ids = useId();

  const tablistRef = useRef<HTMLDivElement | null>(null);
  const scrollToTabsPending = useRef(false);

  const selectTab = (next: GuideTabId, moveFocus = false) => {
    hudAudio.playClick();
    setActiveTab(next);
    if (moveFocus) {
      tabRefs.current[next]?.focus();
    }
  };

  /** "Next: …" sits at the foot of a long panel: open the next one from its top. */
  const goToNextTab = (next: GuideTabId) => {
    scrollToTabsPending.current = true;
    selectTab(next);
  };

  useEffect(() => {
    if (!scrollToTabsPending.current) return;
    scrollToTabsPending.current = false;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Optional call: jsdom and very old engines have no scrollIntoView, and a
    // missed scroll only leaves the reader where they were.
    tablistRef.current?.scrollIntoView?.({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [activeTab]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = GUIDE_TABS.length;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      selectTab(GUIDE_TABS[(index + 1) % count].id, true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      selectTab(GUIDE_TABS[(index - 1 + count) % count].id, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab(GUIDE_TABS[0].id, true);
    } else if (e.key === "End") {
      e.preventDefault();
      selectTab(GUIDE_TABS[count - 1].id, true);
    }
  };

  const panelId = `${ids}-panel-${activeTab}`;
  const tabId = (id: GuideTabId) => `${ids}-tab-${id}`;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-10 sm:py-10 lg:px-16 lg:py-12">
      {/* Page Heading */}
      <div className="mb-8">
        <h1 className="text-[clamp(1.625rem,2.2vw+1rem,2.25rem)] font-medium leading-tight tracking-tight text-white">
          Quest &amp; Task Guide
        </h1>
        <p className="mt-2 max-w-[68ch] text-sm text-hud-muted">
          How to choose a few Quests and write tasks you can start right away. The Workshop
          checks your own drafts and your current setup.
        </p>
      </div>

      {/* Accessible Chapter Tabs */}
      <div
        ref={tablistRef}
        role="tablist"
        aria-label="Guide sections"
        className="mb-8 flex flex-wrap gap-2"
      >
        {GUIDE_TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={tabId(tab.id)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${ids}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`inline-flex min-h-9 coarse:min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium ${PRESSABLE} ${
                selected
                  ? "border-hud-cyan/40 bg-white/[0.08] text-white"
                  : "border-white/[0.07] text-neutral-300 hover:border-white/20 hover:text-white"
              }`}
            >
              <span className={selected ? "text-hud-cyan" : "text-hud-muted"}>
                <TabIcon id={tab.id} />
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tab Panel */}
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(activeTab)}
      >
        {activeTab === "quests" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
              {QUEST_PRINCIPLES.map((principle) => (
                <PrincipleCard key={principle.id} principle={principle} />
              ))}
            </div>

            <NextTabLink label="Next: Tasks" onClick={() => goToNextTab("tasks")} />
          </div>
        )}

        {activeTab === "tasks" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
              {TASK_PRINCIPLES.map((principle) => (
                <PrincipleCard key={principle.id} principle={principle} />
              ))}
            </div>

            <NextTabLink label="Next: Weekly System" onClick={() => goToNextTab("system")} />
          </div>
        )}

        {activeTab === "system" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
              {RHYTHM_STEPS.map((item) => {
                const style = accentStyle(item.accent);
                return (
                  <article
                    key={item.id}
                    className="flex min-w-0 flex-col justify-between border-t border-white/[0.08] pt-6"
                  >
                    <div>
                      <span className={`text-xs font-medium ${style.text}`}>{item.step}</span>
                      <h2 className="mt-2 text-lg font-medium text-white">{item.title}</h2>
                      <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-neutral-300">
                        {item.summary}
                      </p>
                      <p className="mt-3 max-w-[68ch] text-sm leading-relaxed text-neutral-200">
                        <span className="font-medium text-white">Practice: </span>
                        {item.practice}
                      </p>
                    </div>

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => {
                          hudAudio.playClick();
                          setActiveView(item.view);
                        }}
                        className={`inline-flex min-h-8 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-neutral-200 hover:border-white/25 hover:text-white ${PRESSABLE}`}
                      >
                        <span>{item.viewLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Quick Pre-Flight Checklist */}
            <section className="border-t border-white/[0.08] pt-6">
              <h3 className="text-base font-medium text-white">
                30-second pre-flight checklist
              </h3>
              <ul className="mt-3 grid grid-cols-1 gap-x-10 gap-y-2.5 text-sm text-neutral-300 sm:grid-cols-2">
                {[
                  "Do I have 1 to 3 active Quests (not 6+)?",
                  "Is my combined weekly target realistic (roughly 12–25 h/wk)?",
                  "Does today's #1 task start with a concrete physical verb?",
                  "Can I finish today's #1 task in a single 20–90 minute bout?",
                ].map((q) => (
                  <li
                    key={q}
                    className="flex items-start gap-2.5"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hud-emerald" aria-hidden="true" />
                    <span>{q}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {activeTab === "workshop" && <GuideLabSection />}
      </div>

      {/* The app version, kept out of the header: a quiet footer line under every tab. */}
      <p
        data-testid="app-version"
        className="mt-12 border-t border-white/[0.06] pt-4 font-mono text-xs tabular-nums text-hud-muted"
      >
        Hunt v{APP_VERSION}
      </p>
    </div>
  );
}
