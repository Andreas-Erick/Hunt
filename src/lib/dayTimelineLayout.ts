/**
 * Layout for Home's day timeline (components/DayTimeline.tsx): hour window,
 * non-overlapping columns for the day's focus blocks, and the vertical scale
 * that folds long runs of empty hours.
 */
import { safeSeconds } from "./reviewCommon";

export interface TimelineBlockInput {
  id: string;
  startTime: number;
  durationSeconds: number;
}

export interface TimelineBlockPlacement {
  id: string;
  startHour: number;
  endHour: number;
  colIndex: number;
  totalCols: number;
}

export interface DayTimelineLayout {
  windowStartHour: number;
  windowEndHour: number;
  hours: number[];
  placements: Map<string, TimelineBlockPlacement>;
}

/**
 * Computes dynamic hour bounds (expanding beyond 08:00–22:00 for early/late
 * sessions) and non-overlapping column lanes (capped at 4 columns) so dense or
 * concurrent sessions on Today's Timeline remain distinct and readable.
 */
export function layoutTimelineBlocks(
  items: readonly TimelineBlockInput[],
  defaultStartHour = 8,
  defaultEndHour = 22
): DayTimelineLayout {
  let minStart = defaultStartHour;
  let maxEnd = defaultEndHour;

  const raw = items.map((item) => {
    const d = new Date(item.startTime);
    const rawStart = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    const safeStart = Number.isFinite(rawStart) ? Math.max(0, Math.min(23.75, rawStart)) : defaultStartHour;
    const durHr = Math.max(0.42, safeSeconds(item.durationSeconds) / 3600);
    const safeEnd = Math.min(24, safeStart + durHr);
    if (safeStart < minStart) minStart = Math.max(0, Math.floor(safeStart));
    if (safeEnd > maxEnd) maxEnd = Math.min(24, Math.ceil(safeEnd));
    return { id: item.id, startHour: safeStart, endHour: safeEnd };
  });

  raw.sort((a, b) => a.startHour - b.startHour || b.endHour - a.endHour);

  const MAX_COLS = 4;
  const placements = new Map<string, TimelineBlockPlacement>();
  let cluster: Array<{ id: string; startHour: number; endHour: number; col: number }> = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const usedCols = Math.min(
      MAX_COLS,
      Math.max(1, ...cluster.map((c) => c.col + 1))
    );
    for (const c of cluster) {
      placements.set(c.id, {
        id: c.id,
        startHour: c.startHour,
        endHour: c.endHour,
        colIndex: c.col % usedCols,
        totalCols: usedCols,
      });
    }
    cluster = [];
    clusterEnd = -1;
    laneEnds = [];
  };

  for (const item of raw) {
    if (cluster.length > 0 && item.startHour >= clusterEnd - 0.01) {
      flushCluster();
    }
    let assigned = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] <= item.startHour + 0.01) {
        assigned = i;
        laneEnds[i] = item.endHour;
        break;
      }
    }
    if (assigned === -1) {
      if (laneEnds.length < MAX_COLS) {
        assigned = laneEnds.length;
        laneEnds.push(item.endHour);
      } else {
        // Pick lane finishing earliest so >4 simultaneous bursts never vanish
        let earliestIdx = 0;
        for (let i = 1; i < laneEnds.length; i++) {
          if (laneEnds[i] < laneEnds[earliestIdx]) earliestIdx = i;
        }
        assigned = earliestIdx;
        laneEnds[earliestIdx] = Math.max(laneEnds[earliestIdx], item.endHour);
      }
    }
    cluster.push({ ...item, col: assigned });
    if (item.endHour > clusterEnd) clusterEnd = item.endHour;
  }
  flushCluster();

  const hours: number[] = [];
  for (let h = minStart; h <= maxEnd; h++) hours.push(h);

  return {
    windowStartHour: minStart,
    windowEndHour: maxEnd,
    hours,
    placements,
  };
}

/** One row of the drawn timeline: a full-height hour, or a run of empty hours folded into a short band. */
export type TimelineRow =
  | { kind: "hour"; hour: number; topPx: number; heightPx: number }
  | { kind: "gap"; startHour: number; endHour: number; topPx: number; heightPx: number };

export interface TimelineScale {
  rows: TimelineRow[];
  /** Height of the whole window. */
  heightPx: number;
  /** Vertical position of a time of day (fractional hours), clamped to the window. */
  toPx: (hour: number) => number;
}

export interface TimelineScaleInput {
  windowStartHour: number;
  windowEndHour: number;
  /** Spans that hold something (sessions, at their drawn extent), in fractional hours. */
  busy: ReadonlyArray<{ startHour: number; endHour: number }>;
  /** The current time in fractional hours, or null when it is not today. */
  nowHour: number | null;
  hourPx: number;
  /** Height of a folded run of empty hours. */
  gapPx: number;
  /** Shortest run of empty hours that folds (shorter runs keep their height). */
  minGapHours?: number;
  /** Hours either side of the current hour that never fold, so "now" has context. */
  nowPadHours?: number;
}

/**
 * Folds Home's day timeline: every hour that holds a session, or sits within
 * `nowPadHours` of the current hour, keeps `hourPx`; a run of at least
 * `minGapHours` other hours becomes one `gapPx` band ("13:00–17:00"). `toPx`
 * is continuous and linear inside full hours, so sessions and the now line
 * land exactly where an unfolded grid would put them relative to their hour.
 */
export function buildTimelineScale({
  windowStartHour,
  windowEndHour,
  busy,
  nowHour,
  hourPx,
  gapPx,
  minGapHours = 3,
  nowPadHours = 1,
}: TimelineScaleInput): TimelineScale {
  const start = Math.floor(windowStartHour);
  const end = Math.max(start, Math.ceil(windowEndHour));
  const nowSlot =
    nowHour !== null && Number.isFinite(nowHour) ? Math.floor(nowHour) : null;

  const isKept = (h: number) =>
    (nowSlot !== null && Math.abs(h - nowSlot) <= nowPadHours) ||
    busy.some((b) => b.startHour < h + 1 && b.endHour > h);

  const rows: TimelineRow[] = [];
  let top = 0;
  let h = start;
  while (h < end) {
    if (isKept(h)) {
      rows.push({ kind: "hour", hour: h, topPx: top, heightPx: hourPx });
      top += hourPx;
      h += 1;
      continue;
    }
    let runEnd = h;
    while (runEnd < end && !isKept(runEnd)) runEnd += 1;
    if (runEnd - h >= minGapHours) {
      rows.push({ kind: "gap", startHour: h, endHour: runEnd, topPx: top, heightPx: gapPx });
      top += gapPx;
    } else {
      for (let k = h; k < runEnd; k++) {
        rows.push({ kind: "hour", hour: k, topPx: top, heightPx: hourPx });
        top += hourPx;
      }
    }
    h = runEnd;
  }

  const heightPx = top;
  const toPx = (hour: number): number => {
    if (!Number.isFinite(hour) || rows.length === 0) return 0;
    const t = Math.max(start, Math.min(end, hour));
    for (const row of rows) {
      const rowStart = row.kind === "hour" ? row.hour : row.startHour;
      const rowEnd = row.kind === "hour" ? row.hour + 1 : row.endHour;
      if (t < rowEnd || row === rows[rows.length - 1]) {
        const frac = (t - rowStart) / (rowEnd - rowStart);
        return row.topPx + Math.max(0, Math.min(1, frac)) * row.heightPx;
      }
    }
    return heightPx;
  };

  return { rows, heightPx, toPx };
}
