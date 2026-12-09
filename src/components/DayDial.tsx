"use client";

import React from "react";
import { accentColor, accentStyle } from "@/lib/questAccents";
import type { TimeLog } from "@/lib/domainTypes";

const SIZE = 400;
const C = SIZE / 2;
const R = 160;
const RING = 30;
/** Inner end of the long (6-hourly) ticks. */
const MAJOR_TICK_INNER = R - RING / 2 - 16;
const LABEL_GAP = 8;
/** Where each hour label's tick-facing edge sits, from the centre. */
const LABEL_EDGE = MAJOR_TICK_INNER - LABEL_GAP;
const HOUR_LABELS = [
  { hour: 0, dx: 0, dy: -1, anchor: "middle", baseline: "hanging" },
  { hour: 6, dx: 1, dy: 0, anchor: "end", baseline: "central" },
  { hour: 12, dx: 0, dy: 1, anchor: "middle", baseline: "text-after-edge" },
  { hour: 18, dx: -1, dy: 0, anchor: "start", baseline: "central" },
] as const;

/** Fractional hour of the day for a time. */
function hourOf(ms: number): number {
  const d = new Date(ms);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/** A point on the dial: midnight at the top, clockwise, 24 hours a turn. */
function point(hour: number, r: number): { x: number; y: number } {
  const a = (hour / 24) * 2 * Math.PI - Math.PI / 2;
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
}

/** SVG path of the ring arc from one hour to another (at least a sliver, so a short session shows). */
export function arcPath(fromHour: number, toHour: number, r = R): string {
  const end = Math.max(toHour, fromHour + 0.08);
  const a = point(fromHour, r);
  const b = point(Math.min(end, fromHour + 23.99), r);
  const large = end - fromHour > 12 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function hoursLabel(seconds: number): string {
  return `${(seconds / 3600).toFixed(1)}h`;
}

export interface DayDialProps {
  /** Today's logged sessions, oldest first. */
  logs: TimeLog[];
  /** The running session, drawn as a live arc. */
  live: { startedAt: number; seconds: number; cssVar: string; title: string } | null;
  nowMs: number;
}

/**
 * Home's other way to see today: a 24-hour dial with midnight at the top.
 * Each session is an arc in its Quest's colour, the running one is live, and
 * a hand points at now. The centre holds today's total. A screen reader gets
 * the same sessions as a list.
 */
export function DayDial({ logs, live, nowMs }: DayDialProps) {
  const totalSeconds =
    logs.reduce((sum, l) => sum + l.durationSeconds, 0) + (live ? live.seconds : 0);
  const sessionCount = logs.length + (live ? 1 : 0);
  const nowHour = hourOf(nowMs);
  const hand = point(nowHour, R + RING / 2 + 6);
  const handBase = point(nowHour, R - RING / 2 - 4);

  return (
    <div data-testid="day-dial" className="relative mx-auto w-full max-w-[420px]">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Today on a 24-hour dial: ${sessionCount} session${sessionCount === 1 ? "" : "s"}, ${hoursLabel(totalSeconds)} in all. Now ${clock(nowMs)}.`}
      >
        <circle cx={C} cy={C} r={R} fill="none" stroke="rgb(var(--c-ink) / 0.07)" strokeWidth={RING} />

        {Array.from({ length: 24 }, (_, h) => {
          const major = h % 6 === 0;
          const a = point(h, R - RING / 2 - 6);
          const b = point(h, major ? MAJOR_TICK_INNER : R - RING / 2 - 11);
          return (
            <line
              key={h}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="rgb(var(--c-ink) / 0.3)"
              strokeWidth={major ? 2 : 1}
              strokeLinecap="round"
            />
          );
        })}
        {/* Each label is anchored by its edge that faces the ticks, LABEL_GAP inside their
            inner end: a side label is wider than it is tall, so centring them all on one
            circle pushed 06:00 and 18:00 into the ticks. */}
        {HOUR_LABELS.map(({ hour, dx, dy, anchor, baseline }) => (
          <text
            key={hour}
            x={C + dx * LABEL_EDGE}
            y={C + dy * LABEL_EDGE}
            textAnchor={anchor}
            dominantBaseline={baseline}
            className="fill-hud-muted font-mono text-[17px] tabular-nums"
          >
            {String(hour).padStart(2, "0")}:00
          </text>
        ))}

        {logs.map((l) => (
          <path
            key={l.id}
            data-testid="day-dial-arc"
            d={arcPath(hourOf(l.startTime), hourOf(l.startTime) + l.durationSeconds / 3600)}
            fill="none"
            stroke={accentColor(accentStyle(l.accentColorSnapshot))}
            strokeWidth={RING}
          >
            <title>{`${l.taskTitleSnapshot} (${clock(l.startTime)} – ${clock(l.endTime)})`}</title>
          </path>
        ))}
        {live && (
          <path
            data-testid="day-dial-live"
            d={arcPath(hourOf(live.startedAt), hourOf(live.startedAt) + live.seconds / 3600)}
            fill="none"
            stroke={`rgb(var(${live.cssVar}) / 0.55)`}
            strokeWidth={RING}
          >
            <title>{`${live.title} (running)`}</title>
          </path>
        )}

        <line
          x1={handBase.x}
          y1={handBase.y}
          x2={hand.x}
          y2={hand.y}
          stroke="rgb(var(--c-now))"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <circle cx={hand.x} cy={hand.y} r={5} fill="rgb(var(--c-now))" />
      </svg>

      {/* The centre: today's total and the time now. */}
      <div className="pointer-events-none absolute inset-[30%] flex flex-col items-center justify-center rounded-full text-center">
        <span className="display-figure text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-none text-white">
          {hoursLabel(totalSeconds)}
        </span>
        <span className="mt-1.5 text-xs text-hud-muted">today</span>
        <span className="mt-2 font-mono text-xs font-semibold tabular-nums text-now">{clock(nowMs)}</span>
      </div>

      <ul className="sr-only">
        {logs.map((l) => (
          <li key={l.id}>
            {l.taskTitleSnapshot}, {clock(l.startTime)} to {clock(l.endTime)}
          </li>
        ))}
        {live && <li>{live.title}, running since {clock(live.startedAt)}</li>}
      </ul>
    </div>
  );
}
