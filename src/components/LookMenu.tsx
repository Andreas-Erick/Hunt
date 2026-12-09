"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { LOOKS, LOOK_BLURB, LOOK_LABEL, type Look } from "@/lib/lookPreference";
import { LOOK_ICON } from "./lookIcons";
import { StableSlot } from "./StableSlot";

/**
 * The top bar's look picker (ADR-0005): the trigger names the look you are on;
 * the list offers all four. Arrow keys, Home and End move between them; Escape
 * or a click outside closes it and focus returns to the trigger.
 */
export function LookMenu({ look, onSetLook }: { look: Look; onSetLook: (look: Look) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const Icon = LOOK_ICON[look];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, [open]);

  const pick = (next: Look) => {
    setOpen(false);
    triggerRef.current?.focus();
    if (next !== look) onSetLook(next);
  };

  const onListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const options = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const i = options.findIndex((el) => el === document.activeElement);
    const last = options.length - 1;
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? last : e.key === "ArrowDown" ? (i >= last ? 0 : i + 1) : i <= 0 ? last : i - 1;
    options[next]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Look: ${LOOK_LABEL[look]}. Choose a look`}
        title={`Look: ${LOOK_LABEL[look]}`}
        data-testid="look-switch"
        className="inline-flex items-center justify-center gap-2 coarse:min-h-11 coarse:min-w-11 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 sm:p-2.5 text-xs text-neutral-300 hover:border-white/15 hover:text-white transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.98]"
      >
        <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
        {/* Holds the widest look name, so picking a look never resizes the trigger. */}
        <StableSlot
          className="hidden xl:inline-grid"
          active={look}
          states={Object.fromEntries(LOOKS.map((l) => [l, LOOK_LABEL[l]])) as Record<Look, string>}
        />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label="Looks"
          onKeyDown={onListKeyDown}
          data-testid="look-menu"
          className="hunt-popover-enter origin-top-right absolute right-0 z-40 mt-2 w-[min(17rem,calc(100vw-2rem))] rounded-xl border border-white/[0.12] bg-raised p-1 shadow-2xl"
        >
          {LOOKS.map((l) => {
            const LIcon = LOOK_ICON[l];
            const active = l === look;
            return (
              <button
                key={l}
                type="button"
                role="option"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => pick(l)}
                data-look={l}
                className={`flex w-full min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 ease-out active:opacity-80 ${
                  active ? "bg-white/10" : "hover:bg-white/[0.05]"
                }`}
              >
                <LIcon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">{LOOK_LABEL[l]}</span>
                  <span className="block text-xs text-hud-muted">{LOOK_BLURB[l]}</span>
                </span>
                {active && <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
