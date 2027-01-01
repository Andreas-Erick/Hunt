"use client";

import React, { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";

const CLAMP = { 2: "line-clamp-2", 3: "line-clamp-3" } as const;

/**
 * A description of any length on a card: a short preview with the typed line
 * breaks, and a "Show more" that opens it in place, only when text is cut off.
 * The phone page does the same in `longTextHtml`.
 */
export function LongText({
  text,
  about,
  lines,
  className = "",
}: {
  text: string;
  /** The title of the item it describes, which names the button. */
  about: string;
  lines: keyof typeof CLAMP;
  /** Size and spacing of the text. */
  className?: string;
}) {
  const id = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const heightBefore = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [tooLong, setTooLong] = useState(false);

  // Against the line height, not the box: the answer is the same open or closed.
  const measure = useCallback(() => {
    const el = textRef.current;
    if (el) setTooLong(el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * lines + 1);
  }, [lines]);

  useLayoutEffect(measure, [measure, text]);
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // What is below slides instead of jumping. Nothing is left on the element afterwards.
  useLayoutEffect(() => {
    const el = textRef.current;
    const from = heightBefore.current;
    heightBefore.current = null;
    if (!el || from === null || reduceMotion || typeof el.animate !== "function") return;
    el.animate([{ height: `${from}px` }, { height: `${el.offsetHeight}px` }], {
      duration: 200,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  }, [open, reduceMotion]);

  return (
    <div className="min-w-0">
      <p
        ref={textRef}
        id={id}
        className={`max-w-[65ch] overflow-hidden whitespace-pre-wrap leading-relaxed text-hud-muted [overflow-wrap:anywhere] ${className} ${
          open ? "" : CLAMP[lines]
        }`}
      >
        {text}
      </p>
      {tooLong && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`${open ? "Show less" : "Show more"}: ${about}`}
          onClick={() => {
            heightBefore.current = textRef.current?.offsetHeight ?? null;
            setOpen(!open);
          }}
          className="-mb-1 -ml-2 inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-medium text-neutral-300 transition-colors duration-150 ease-out hover:text-white active:opacity-80 coarse:min-h-11"
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
