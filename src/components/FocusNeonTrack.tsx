import React from "react";
import { focusHourProgress } from "./FocusSunArc";

/** Five-minute ticks across the hour; every third one marks a quarter. */
const TICKS = Array.from({ length: 13 }, (_, i) => i);

/**
 * Neon's Focus progress (ADR-0005), the counterpart of Dawn's sun arc and
 * read from the same `focusHourProgress`: a hairline track across one hour
 * with five-minute ticks, a lit run up to now and a glowing head. Past the
 * hour it starts again from the left and the labels move on (1h to 2h).
 *
 * Decoration only: the clock and the Running/Paused label carry the state, so
 * the whole track is `aria-hidden`. It moves only by `transform`, once per
 * clock tick (an hour across the track is a fraction of a pixel per second,
 * so it needs no transition); pausing dims the head with an opacity fade that
 * reduced motion turns off. Hidden in the Dawn look, and on short screens,
 * by `.focus-neon-track` CSS. Its height never changes between states.
 */
export function FocusNeonTrack({
  elapsedSeconds,
  running,
}: {
  elapsedSeconds: number;
  running: boolean;
}) {
  const { hour, fraction } = focusHourProgress(elapsedSeconds);

  return (
    <div
      aria-hidden="true"
      data-testid="focus-neon-track"
      data-running={running ? "true" : "false"}
      className="focus-neon-track mt-6 sm:mt-8 w-full max-w-xl select-none"
    >
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-[10px] h-px bg-accent/20" />
        {TICKS.map((i) => (
          <div
            key={i}
            className={`absolute w-px ${
              i % 3 === 0 ? "top-[3px] h-3.5 bg-accent/50" : "top-[6px] h-2 bg-accent/25"
            }`}
            style={{ left: `calc(${(i / 12) * 100}% - 0.5px)` }}
          />
        ))}
        <div
          data-testid="focus-neon-track-fill"
          className="absolute inset-x-0 top-[9px] h-0.5 origin-left bg-accent/80"
          style={{ transform: `scaleX(${fraction})` }}
        />
        {/* Full-width carrier, so translateX(%) moves the head by a share of
            the track's width rather than its own. */}
        <div
          data-testid="focus-neon-track-head"
          className="absolute inset-0"
          style={{ transform: `translateX(${fraction * 100}%)` }}
        >
          <div
            className={`absolute -left-px top-0.5 h-4 w-0.5 rounded-full bg-accent-hi shadow-neon-cyan-strong transition-opacity duration-300 ease-out motion-reduce:transition-none ${
              running ? "opacity-100" : "opacity-50"
            }`}
          />
        </div>
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] leading-none tabular-nums text-hud-muted">
        <span>{`${hour}h`}</span>
        <span>{`${hour + 1}h`}</span>
      </div>
    </div>
  );
}
