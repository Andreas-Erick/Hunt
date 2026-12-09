"use client";

import React from "react";
import { PanelTop } from "lucide-react";
import { useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import { NAV_DRAG_TYPE, setNavDragging, setNavPlacement } from "@/lib/navPlacement";
import { PALETTE_VIEWS } from "./CommandPalette";
import { HuntLogo } from "./HuntLogo";

/**
 * The view tabs docked on the left (desktop only, by choice). Drag the rail to
 * the top edge, or press "Move tabs to the top", to put them back.
 */
export function SideRail() {
  const activeView = useCommandStore((s) => s.activeView);
  const setActiveView = useCommandStore((s) => s.setActiveView);

  return (
    <nav
      aria-label="Views"
      data-testid="side-rail"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(NAV_DRAG_TYPE, "rail");
        e.dataTransfer.effectAllowed = "move";
        // Next tick: changing the page during dragstart cancels the drag in Chromium.
        setTimeout(() => setNavDragging("rail"), 0);
      }}
      onDragEnd={() => setNavDragging(null)}
      className="sticky top-0 z-30 flex h-screen h-[100dvh] w-[88px] shrink-0 flex-col items-center gap-1 overflow-y-auto no-scrollbar border-r border-white/[0.06] bg-void/50 py-5"
    >
      <button
        type="button"
        onClick={() => setActiveView("command")}
        aria-label="Hunt, go to Home"
        className="mb-4 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white active:opacity-80"
      >
        <HuntLogo size={34} />
      </button>

      {PALETTE_VIEWS.map((item) => {
        const isActive =
          activeView === item.id || (item.id === "telemetry" && activeView === "log");
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? "page" : undefined}
            onClick={() => {
              hudAudio.playClick();
              setActiveView(item.id);
            }}
            className={`flex min-h-14 w-[72px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition-[color,background-color,opacity] duration-150 ease-out active:opacity-80 ${
              isActive
                ? "bg-accent/[0.12] text-accent"
                : "text-neutral-400 hover:bg-white/[0.05] hover:text-neutral-200"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            {item.label}
          </button>
        );
      })}

      <div className="flex-1" />
      <button
        type="button"
        onClick={() => {
          hudAudio.playClick();
          setNavPlacement("top");
        }}
        aria-label="Move tabs to the top"
        title="Move tabs to the top (or drag the rail to the top edge)"
        data-testid="rail-to-top"
        className="mt-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-hud-muted transition-colors duration-150 ease-out hover:border-white/20 hover:text-white active:opacity-80"
      >
        <PanelTop className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  );
}

/**
 * While the tabs are dragged, the edge they can dock to lights up: the left
 * edge for the top tabs, the top edge for the rail. Dropping there moves them.
 */
export function NavDropZone({ from }: { from: "top" | "rail" | null }) {
  const [over, setOver] = React.useState(false);
  React.useEffect(() => setOver(false), [from]);
  if (!from) return null;
  const toRail = from === "top";

  return (
    <div
      data-testid="nav-drop-zone"
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes(NAV_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        hudAudio.playClick();
        setNavPlacement(toRail ? "rail" : "top");
      }}
      className={`hunt-backdrop-enter fixed z-50 flex items-center justify-center border-2 border-dashed text-sm font-medium transition-colors duration-150 ease-out ${
        toRail ? "inset-y-3 left-3 w-40 rounded-2xl" : "inset-x-3 top-3 h-24 rounded-2xl"
      } ${
        over
          ? "border-accent bg-accent/20 text-white"
          : "border-accent/60 bg-base/85 text-neutral-200"
      }`}
    >
      <span className={`pointer-events-none ${toRail ? "max-w-[8rem] text-center" : ""}`}>
        {toRail ? "Drop here to dock the tabs on the left" : "Drop here to move the tabs to the top"}
      </span>
    </div>
  );
}
