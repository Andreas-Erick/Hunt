"use client";

import React, { useLayoutEffect, useRef, useState } from "react";

/** How long one character takes to roll to its new value. */
export const ROLL_MS = 300;
const ROLL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
/** How far a character travels while it fades (a fraction of its own height). */
const ROLL_DISTANCE = "45%";

function canAnimate(): boolean {
  if (typeof window === "undefined" || typeof Element === "undefined") return false;
  if (typeof Element.prototype.animate !== "function") return false;
  try {
    return !(
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    // matchMedia can throw in odd embeddings; animating is then only cosmetic.
    return true;
  }
}

interface CharState {
  shown: string;
  /** The character rolling out, while it does. */
  leaving: string | null;
  /** Bumped on every change, so a change mid-roll restarts the roll. */
  gen: number;
}

/**
 * One character cell: the new character rolls up into place while the old
 * one rolls out above it. Both sit in the same grid cell, so the cell keeps
 * its width (tabular-nums gives digits one width) and nothing beside it moves.
 * Transform and opacity only.
 */
function RollingChar({ char }: { char: string }) {
  const [state, setState] = useState<CharState>({ shown: char, leaving: null, gen: 0 });
  // A new value arrives: keep the old character for the roll (adjusting state
  // while rendering, so the first paint already shows both layers).
  if (char !== state.shown) {
    setState({
      shown: char,
      leaving: canAnimate() ? state.shown : null,
      gen: state.gen + 1,
    });
  }

  const inRef = useRef<HTMLSpanElement>(null);
  const outRef = useRef<HTMLSpanElement>(null);
  const { gen, leaving } = state;

  useLayoutEffect(() => {
    if (leaving === null) return;
    const inEl = inRef.current;
    const outEl = outRef.current;
    if (!inEl || !outEl || typeof inEl.animate !== "function") return;
    const timing = { duration: ROLL_MS, easing: ROLL_EASING };
    const rollIn = inEl.animate(
      [
        { transform: `translateY(${ROLL_DISTANCE})`, opacity: 0 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      timing
    );
    const rollOut = outEl.animate(
      [
        { transform: "translateY(0)", opacity: 1 },
        { transform: `translateY(-${ROLL_DISTANCE})`, opacity: 0 },
      ],
      { ...timing, fill: "forwards" }
    );
    rollOut.onfinish = () =>
      setState((s) => (s.gen === gen ? { ...s, leaving: null } : s));
    return () => {
      rollIn.cancel();
      rollOut.cancel();
    };
  }, [gen, leaving]);

  return (
    // A point or colon is marked so `.display-figure` can draw it in: in a
    // monospaced face it would otherwise take a full digit's width ("2 . 6h").
    <span className="inline-grid" data-fig-sep={/[.:]/.test(state.shown) ? "" : undefined}>
      <span ref={inRef} className="col-start-1 row-start-1">
        {state.shown}
      </span>
      {leaving !== null && (
        <span
          ref={outRef}
          data-rolling-out="true"
          className="pointer-events-none col-start-1 row-start-1"
        >
          {leaving}
        </span>
      )}
    </span>
  );
}

/**
 * A figure such as "2.6h" whose characters roll to their new value when it
 * changes (about 300ms). The first render and a reduced-motion preference show
 * the value at once. The value itself is read by assistive tech from a visually
 * hidden copy; the rolling layers are aria-hidden. With `visualOnly` the
 * caller already exposes the value (e.g. inside a longer sr-only sentence).
 */
export function RollingNumber({
  value,
  className = "",
  visualOnly = false,
}: {
  value: string;
  className?: string;
  visualOnly?: boolean;
}) {
  const chars = Array.from(value);
  return (
    <span data-rolling-number={value} className={`relative inline-flex whitespace-nowrap tabular-nums ${className}`}>
      {!visualOnly && <span className="sr-only">{value}</span>}
      <span aria-hidden="true" className="inline-flex">
        {chars.map((ch, i) => (
          // Keyed from the right, so "9.9h" → "10.0h" rolls the digits that
          // changed and the new leading digit simply appears.
          <RollingChar key={chars.length - i} char={ch} />
        ))}
      </span>
    </span>
  );
}
