"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { reads } from "@/lib/reads";
import { useShallow } from "zustand/react/shallow";
import {
  GripVertical,
  Volume2,
  VolumeX,
  Radio,
  Search,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import { formatChronoMMSS } from "@/lib/dateUtils";
import { IS_WEB_DEMO } from "@/lib/webDemo";
import {
  PALETTE_ARIA_KEYSHORTCUTS,
  isApplePlatform,
  isPaletteShortcut,
  paletteShortcutKeys,
} from "@/lib/commandPalette";
import { useCommandStore } from "@/store/useCommandStore";
import { hudAudio } from "@/lib/hudAudio";
import {
  applyLook,
  readLook,
  saveLook,
  type Look,
} from "@/lib/lookPreference";
import {
  DesktopWindowControls,
  useIsDesktopLauncher,
} from "./DesktopWindowControls";
import { CommandPalette, PALETTE_VIEWS } from "./CommandPalette";
import { Kbd } from "./ui";
import { DemoPhoneSheet } from "./DemoPhoneSheet";
import { HuntLogo } from "./HuntLogo";
import { LookMenu } from "./LookMenu";
import {
  NAV_DRAG_TYPE,
  setNavDragging,
  setNavPlacement,
  useRailActive,
  useRailCapable,
} from "@/lib/navPlacement";
import { MobileSyncModal } from "./MobileSyncModal";
import { RegionErrorBoundary } from "./RegionErrorBoundary";
import { usePhoneLink, useServerLink } from "./SyncStatus";

const NAV_ITEMS = PALETTE_VIEWS;

/**
 * Running-session pill. Its 1 s tick (only while a timer runs) re-renders just
 * this pill, not the whole header.
 */
function ActiveSessionPill() {
  const { activeTaskId, isRunning, sessionStartedAt, setActiveView } =
    useCommandStore(
      useShallow((s) => ({
        activeTaskId: s.activeTaskId,
        isRunning: s.isRunning,
        sessionStartedAt: s.sessionStartedAt,
        setActiveView: s.setActiveView,
      }))
    );

  const activeTask = useLiveQuery(
    () => reads.task(activeTaskId),
    [activeTaskId]
  );

  const [liveSessionDelta, setLiveSessionDelta] = useState(0);

  useEffect(() => {
    if (!isRunning || !sessionStartedAt) {
      setLiveSessionDelta(0);
      return;
    }
    const updateDelta = () =>
      setLiveSessionDelta(
        Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000))
      );
    updateDelta();
    // Skipped while the window is hidden, like the other tickers; caught up on return.
    const id = setInterval(() => {
      if (!document.hidden) updateDelta();
    }, 1000);
    document.addEventListener("visibilitychange", updateDelta);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", updateDelta);
    };
  }, [isRunning, sessionStartedAt]);

  if (!activeTask) return null;

  const activeTotalSeconds =
    (activeTask.accumulatedSeconds ?? 0) + liveSessionDelta;

  return (
    <button
      type="button"
      onClick={() => setActiveView("focus")}
      title={`Open Focus: ${activeTask.title}`}
      className="flex min-h-8 coarse:min-h-11 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3 sm:px-4 py-1.5 text-xs font-medium text-success hover:bg-success/20 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.98]"
    >
      <Radio className="h-3.5 w-3.5 animate-pulse" />
      {/* Title only on wide headers, so the nav tabs keep their room at laptop widths. */}
      <span className="max-w-[150px] truncate hidden min-[1440px]:inline text-white/90">
        {activeTask.title}
      </span>
      <span className="font-mono font-semibold tabular-nums">
        {formatChronoMMSS(activeTotalSeconds).formatted}
      </span>
    </button>
  );
}

/**
 * "Phone" button. The dot is green only while the PHONE synced recently
 * (phoneLastSeenAt); the local server's own status shows as a separate warning.
 */
function PhoneSyncButton({ onOpen }: { onOpen: () => void }) {
  const phone = usePhoneLink(30_000);
  const server = useServerLink();

  const description =
    server.state === "error"
      ? `${phone.label} · ${server.label}`
      : phone.label;

  return (
    <button
      onClick={() => {
        hudAudio.playClick();
        onOpen();
      }}
      title={`${description} — open Phone & Cross-Device Sync`}
      aria-label={`Phone sync: ${description}`}
      className="flex items-center gap-2 coarse:min-h-11 coarse:min-w-11 coarse:justify-center rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs text-neutral-300 hover:border-white/20 hover:text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.98]"
    >
      <span
        className={`h-2 w-2 rounded-full transition-colors ${
          phone.live
            ? "bg-success shadow-dot-success"
            : "bg-neutral-500"
        }`}
      />
      <Smartphone className="h-4 w-4 text-accent" />
      <span className="hidden xl:inline">Phone</span>
      {/* The warning's box is always there, so it appearing never pushes the header. */}
      <TriangleAlert
        className={`h-3.5 w-3.5 text-warning ${server.state === "error" ? "" : "invisible"}`}
        aria-hidden="true"
      />
    </button>
  );
}

export function TopTelemetryBar() {
  const activeView = useCommandStore((s) => s.activeView);
  const setActiveView = useCommandStore((s) => s.setActiveView);

  const [muted, setMuted] = useState(false);
  // Read on first render, not in an effect: the bar only ever renders on the client (the page
  // shows "Loading Hunt..." until boot), and a corrected-later value redraws the Look trigger
  // and the Search keycaps a frame after launch, shifting the header's right cluster.
  const [look, setLook] = useState<Look>(() => readLook());
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [appleKeys] = useState(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    return isApplePlatform(nav.userAgentData?.platform ?? nav.platform);
  });
  const navRef = useRef<HTMLElement>(null);
  const isDesktopLauncher = useIsDesktopLauncher();
  const inFocus = activeView === "focus";
  const railActive = useRailActive();
  const railCapable = useRailCapable();

  useEffect(() => {
    setMuted(hudAudio.syncFromStorage());
    // Re-applies so theme-color matches; the head script already set data-theme.
    applyLook(readLook());
  }, []);

  // Ctrl/Cmd+K toggles the palette, from any field too (it types nothing). Focus hides
  // the top bar to stay distraction-free, so the palette stays shut there; and it never
  // opens over another modal sheet.
  useEffect(() => {
    if (inFocus) {
      setPaletteOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPaletteShortcut(e)) return;
      const palette = document.querySelector('[data-testid="command-palette"]');
      if (!palette && document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      if (e.repeat) return;
      setPaletteOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inFocus]);

  // At narrow widths the nav scrolls sideways: keep the active tab in view
  // (e.g. Review or Guide on a half-screen window). Also when the strip is rebuilt
  // after the side rail is undocked: a new strip starts scrolled to its start.
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    const navBox = nav.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < navBox.left) {
      nav.scrollLeft -= navBox.left - tabBox.left;
    } else if (tabBox.right > navBox.right) {
      nav.scrollLeft += tabBox.right - navBox.right;
    }
  }, [activeView, railActive]);

  // Hide the top bar completely when inside Focus view so Focus mode is 100% distraction-free
  if (inFocus) {
    return null;
  }

  const handleToggleMute = () => {
    const next = !muted;
    hudAudio.muted = next;
    setMuted(next);
    if (!next) hudAudio.playClick();
  };

  const handleSetLook = (next: Look) => {
    hudAudio.playClick();
    saveLook(next);
    setLook(next);
  };

  const shortcutKeys = paletteShortcutKeys(appleKeys);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-base/95">
        <div className="top-telemetry-shell mx-auto flex h-16 sm:h-20 max-w-[1440px] items-center justify-between gap-2 sm:gap-3 px-3.5 sm:px-6 lg:px-12 xl:px-16">
          {/* Left: HUNT Logo + Clean Navigation Tabs (the version lives in the Guide).
              With the tabs docked on the left (SideRail) the rail carries both. */}
          {railActive ? (
            <div className="min-w-0 flex-1" />
          ) : (
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-4 lg:gap-7">
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveView("command")}
                aria-label="Hunt, go to Home"
                className="group flex shrink-0 items-center justify-center gap-2.5 rounded-lg text-left coarse:min-h-11 coarse:min-w-11 active:opacity-80"
              >
                <HuntLogo
                  size={36}
                  className="transition-transform duration-200 [@media(hover:hover)]:group-hover:scale-105"
                />
                {/* From lg up: between sm and lg the eight tabs need the room to show whole. */}
                {/* A fixed width: the wordmark changes face with the look, and the tabs after it must not move. */}
                <span className="hidden lg:inline-block w-[2.75rem] font-display text-lg font-semibold tracking-tight text-white">
                  Hunt
                </span>
              </button>
            </div>

            {railCapable && (
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(NAV_DRAG_TYPE, "top");
                  e.dataTransfer.effectAllowed = "move";
                  // Next tick: changing the page during dragstart cancels the drag in Chromium.
                  setTimeout(() => setNavDragging("top"), 0);
                }}
                onDragEnd={() => setNavDragging(null)}
                onClick={() => {
                  hudAudio.playClick();
                  setNavPlacement("rail");
                }}
                aria-label="Dock the tabs on the left"
                title="Drag the tabs to the left edge, or click, to dock them as a side rail"
                data-testid="nav-grip"
                className="hidden lg:-mx-5 lg:inline-flex h-10 w-8 shrink-0 cursor-grab items-center justify-center rounded-md text-hud-muted transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-white active:cursor-grabbing"
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <nav
              ref={navRef}
              draggable={railCapable || undefined}
              onDragStart={
                railCapable
                  ? (e) => {
                      e.dataTransfer.setData(NAV_DRAG_TYPE, "top");
                      e.dataTransfer.effectAllowed = "move";
                      setTimeout(() => setNavDragging("top"), 0);
                    }
                  : undefined
              }
              onDragEnd={railCapable ? () => setNavDragging(null) : undefined}
              className="scroll-shadow-x -my-1 flex min-w-0 items-center gap-2 overflow-x-auto no-scrollbar px-1 py-1 [--scroll-shadow-cover:rgb(var(--c-base))] [--scroll-shadow-cover-clear:rgb(var(--c-base)_/_0)]"
            >
              {NAV_ITEMS.map((item) => {
                const isActive =
                  activeView === item.id ||
                  (item.id === "telemetry" && activeView === "log");
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      hudAudio.playClick();
                      setActiveView(item.id);
                    }}
                    className={`inline-flex min-h-10 coarse:min-h-11 shrink-0 items-center rounded-lg px-2 lg:px-3 text-xs lg:text-sm transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:opacity-80 ${
                      isActive
                        ? "bg-white/[0.09] text-white"
                        : "text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-200"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
          )}

          {/* Right: Active Running Session Pill + Phone/Tablet Sync + Sound Toggle + Desktop Window Controls */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <RegionErrorBoundary region="Session timer" fallback={null}>
              <ActiveSessionPill />
            </RegionErrorBoundary>

            {/* Command palette: also the touch way to Look and sound below sm. */}
            <button
              type="button"
              onClick={() => {
                hudAudio.playClick();
                setPaletteOpen(true);
              }}
              aria-label="Search commands"
              aria-haspopup="dialog"
              aria-keyshortcuts={PALETTE_ARIA_KEYSHORTCUTS}
              title={`Search commands (${shortcutKeys.join(appleKeys ? "" : "+")})`}
              data-testid="command-palette-trigger"
              className="inline-flex items-center justify-center gap-2 coarse:min-h-11 coarse:min-w-11 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 sm:p-2.5 text-xs text-neutral-300 hover:border-white/15 hover:text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.98]"
            >
              <Search className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="hidden xl:inline">Search</span>
              {/* The keys only on wide headers (they stay in the title), so the eight tabs keep room
                  at laptop widths: at 1280px they fit by only ~10px, less than Linux text rendering adds. */}
              <span aria-hidden="true" className="hidden min-[1440px]:[@media(pointer:fine)]:inline-flex items-center gap-1">
                {shortcutKeys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            </button>

            {/* Mobile & Cross-Device Sync Button */}
            <PhoneSyncButton onOpen={() => setSyncModalOpen(true)} />

            {/* The tabs come first: Look shows from md and sound from lg. Below
                that both are in the command palette (the Search button). */}
            <span className="hidden md:inline-flex">
              <LookMenu look={look} onSetLook={handleSetLook} />
            </span>

            <button
              type="button"
              onClick={handleToggleMute}
              title={muted ? "Unmute interface audio" : "Mute interface audio"}
              aria-label={muted ? "Unmute interface audio" : "Mute interface audio"}
              className="hidden lg:inline-flex items-center justify-center coarse:min-h-11 coarse:min-w-11 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 sm:p-2.5 text-neutral-400 hover:border-white/15 hover:text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.98]"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            {isDesktopLauncher && (
              <span
                aria-hidden="true"
                className="hidden sm:block h-5 w-px bg-white/[0.08] mx-0.5"
              />
            )}

            <DesktopWindowControls />
          </div>
        </div>
      </header>

      <RegionErrorBoundary
        region="Phone & Sync"
        onDismiss={() => setSyncModalOpen(false)}
      >
        {/* The demo has no sync server to pair with (ADR-0010). */}
        {IS_WEB_DEMO ? (
          <DemoPhoneSheet isOpen={syncModalOpen} onClose={() => setSyncModalOpen(false)} />
        ) : (
          <MobileSyncModal
            isOpen={syncModalOpen}
            onClose={() => setSyncModalOpen(false)}
          />
        )}
      </RegionErrorBoundary>

      <RegionErrorBoundary region="Command palette" onDismiss={() => setPaletteOpen(false)}>
        <CommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          look={look}
          onSetLook={handleSetLook}
          muted={muted}
          onToggleSound={handleToggleMute}
          nav={
            railCapable
              ? { railActive, onToggle: () => setNavPlacement(railActive ? "top" : "rail") }
              : undefined
          }
        />
      </RegionErrorBoundary>
    </>
  );
}
