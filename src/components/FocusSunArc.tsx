import React from "react";

const W = 640;
const H = 224;
const CX = W / 2;
const GROUND = 196;
const RX = 280;
const RY = 172;

/** Point on the arc for a fraction of the hour (0 = left horizon, 1 = right). */
export function sunPosition(fraction: number): { x: number; y: number } {
  const f = Math.min(1, Math.max(0, fraction));
  const angle = Math.PI * (1 - f);
  return { x: CX + RX * Math.cos(angle), y: GROUND - RY * Math.sin(angle) };
}

/**
 * Where a Focus session stands in its current hour. Both looks' Focus stage
 * decoration reads this one source: Dawn's sun arc and Neon's track
 * (`FocusNeonTrack`). Tasks carry no planned duration, so the hour is the
 * span: `fraction` runs 0 to 1 across it and starts again at 0 for the next
 * hour, with `hour` counting the full hours already logged.
 */
export function focusHourProgress(elapsedSeconds: number): {
  hour: number;
  fraction: number;
  minutes: number;
} {
  const total = Number.isFinite(elapsedSeconds)
    ? Math.max(0, Math.floor(elapsedSeconds))
    : 0;
  const intoHour = total % 3600;
  return {
    hour: Math.floor(total / 3600),
    fraction: intoHour / 3600,
    minutes: Math.floor(intoHour / 60),
  };
}

/**
 * Dawn's Focus progress (ADR-0005): the sun makes one pass across the sky per
 * hour on this task, rising at :00, highest at :30, setting at :60, then rises
 * again for the next hour. Hidden in the Neon look by `.focus-sun-arc` CSS;
 * Neon shows `FocusNeonTrack` in its place.
 */
export function FocusSunArc({ elapsedSeconds }: { elapsedSeconds: number }) {
  const { hour, fraction, minutes } = focusHourProgress(elapsedSeconds);
  const start = sunPosition(0);
  const sun = sunPosition(fraction);
  // The hour labels are HTML under the drawing: SVG text would shrink with the
  // viewBox to ~8px, below the 12px floor. They sit at the horizon's two ends.
  const labelTop = `${((GROUND + 6) / H) * 100}%`;
  const labelClass = "absolute -translate-x-1/2 whitespace-nowrap text-xs leading-4 text-hud-muted";

  return (
    <div
      role="img"
      aria-label={`Minute ${minutes} of hour ${hour + 1} on this task`}
      data-testid="focus-sun-arc"
      // Width, not a max-height, keeps it short on low screens (18vh tall at most),
      // so the drawing always fills the box and the labels stay on its ends.
      className="focus-sun-arc relative mt-4 sm:mt-6 -mb-2 w-full max-w-[min(36rem,51.4vh)]"
    >
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="block w-full">
        <path
          d={`M${start.x} ${GROUND} A${RX} ${RY} 0 0 1 ${CX + RX} ${GROUND}`}
          fill="none"
          className="stroke-white/20"
          strokeWidth={1.2}
          strokeDasharray="2 6"
          strokeLinecap="round"
        />
        {fraction > 0 && (
          <path
            d={`M${start.x} ${start.y} A${RX} ${RY} 0 0 1 ${sun.x} ${sun.y}`}
            fill="none"
            className="stroke-accent"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        )}
        <line x1={0} y1={GROUND} x2={W} y2={GROUND} className="stroke-white/35" strokeWidth={1} />
        <circle cx={sun.x} cy={sun.y} r={22} className="fill-accent/15" />
        <circle cx={sun.x} cy={sun.y} r={10} className="fill-accent" />
      </svg>
      <span className={labelClass} style={{ left: `${(start.x / W) * 100}%`, top: labelTop }}>
        {hour === 0 ? "Start" : `${hour}h`}
      </span>
      <span className={labelClass} style={{ left: `${((CX + RX) / W) * 100}%`, top: labelTop }}>
        {`${hour + 1}h`}
      </span>
    </div>
  );
}
