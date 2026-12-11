import fs from "fs";
import path from "path";
import { toLocalDateKey } from "./dateUtils";
import type { Task, TimeLog } from "./domainTypes";
import {
  createEmptySyncPayload,
  mergeSyncPayloads,
  sameContent,
  syncContentKey,
  validateSyncPayload,
  type SyncPayload,
} from "./syncTypes";

/**
 * The sync server's files: hunt-sync.json (main), its backup, 14 daily
 * snapshots, and kept copies of unreadable files. Reads fall back main ->
 * backup -> snapshots; writes are atomic (temp file + fsync + rename). The HTTP
 * route (src/app/api/sync/route.ts) owns auth, merging and logging.
 */

// HUNT_DATA_DIR lets tests point the server at a throwaway directory.
export const DATA_DIR = process.env.HUNT_DATA_DIR || path.join(process.cwd(), "data");
const SYNC_FILE = path.join(DATA_DIR, "hunt-sync.json");
const BACKUP_FILE = path.join(DATA_DIR, "hunt-sync.backup.json");
const TMP_FILE = path.join(DATA_DIR, "hunt-sync.tmp.json");
const SNAPSHOT_DIR = path.join(DATA_DIR, "backups");
const SNAPSHOT_RE = /^hunt-sync-\d{4}-\d{2}-\d{2}\.json$/;
const SNAPSHOTS_TO_KEEP = 14;

/**
 * The main file as last read or written by this process, keyed by its size and
 * modification time. Every sync POST reads the stored state, and at years of
 * history (several MB) re-reading, parsing and validating it each time blocked
 * the event loop for most of a second; an unchanged file is served from here.
 * The merge never mutates its inputs, so sharing the object is safe.
 */
let mainCache: { mtimeMs: number; size: number; payload: SyncPayload; contentKey: string | null } | null = null;

function mainFileStamp(): { mtimeMs: number; size: number } | null {
  try {
    const st = fs.statSync(SYNC_FILE);
    return { mtimeMs: st.mtimeMs, size: st.size };
  } catch {
    return null;
  }
}

/**
 * syncContentKey of a payload, remembered for the stored state so an idle sync
 * computes it once instead of on every request.
 */
export function storedContentKey(payload: SyncPayload): string {
  if (mainCache && mainCache.payload === payload) {
    return (mainCache.contentKey ??= syncContentKey(payload));
  }
  return syncContentKey(payload);
}

/** A storage step that failed without failing the request; the route logs it. */
export type StoreFailure = "backup_failed" | "snapshot_failed" | "write_failed" | "archive_failed";
export type ReportStoreFailure = (event: StoreFailure, error: unknown) => void;

/** True when hunt-sync.json exists (readable or not). */
export function mainFileExists(): boolean {
  return fs.existsSync(SYNC_FILE);
}

/** A sync file that exists but could not be used, and why (never its content). */
export interface UnreadableFile {
  file: string;
  reason: string;
}

export type ServerRead =
  | {
      payload: SyncPayload;
      source: "main" | "backup" | "snapshot" | "empty";
      /** Files skipped before `source` was reached (empty when main was read). */
      skipped: UnreadableFile[];
    }
  | { payload: null; source: "unreadable"; skipped: UnreadableFile[] };

type PayloadFileRead = { payload: SyncPayload } | { payload: null; reason: string };

function readPayloadFile(filePath: string): PayloadFileRead {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    return { payload: null, reason: `read failed: ${err instanceof Error ? err.message : String(err)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (err) {
    return { payload: null, reason: `invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const check = validateSyncPayload(parsed);
  return check.valid ? { payload: check.payload } : { payload: null, reason: `invalid payload: ${check.error}` };
}

export function describeSkipped(skipped: UnreadableFile[]): string {
  return skipped.map((s) => `${s.file} (${s.reason})`).join("; ");
}

/**
 * Copies an unreadable main file to `hunt-sync.corrupt-<ms>.json` before a recovery
 * write replaces it, so the bytes stay available for manual repair. Returns the
 * copy's file name, or null when it could not be kept.
 */
export function preserveCorruptMainFile(): string | null {
  try {
    const name = `hunt-sync.corrupt-${Date.now()}.json`;
    fs.copyFileSync(SYNC_FILE, path.join(DATA_DIR, name));
    return name;
  } catch {
    return null;
  }
}

function listSnapshotsNewestFirst(): string[] {
  try {
    if (!fs.existsSync(SNAPSHOT_DIR)) return [];
    return fs
      .readdirSync(SNAPSHOT_DIR)
      .filter((name) => SNAPSHOT_RE.test(name))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

/**
 * Reads the server's merged state: the main file, else the backup, else (only
 * when those exist but are unreadable) the newest daily snapshot. When no file
 * exists at all the server is fresh (empty). When files exist but none can be
 * read, returns `unreadable` so callers never overwrite them with a merge
 * against an empty base (that would drop everything but the posting client's data).
 */
export function readServerSyncFile(): ServerRead {
  const skipped: UnreadableFile[] = [];
  let sawFile = false;
  const stamp = mainFileStamp();
  if (stamp && mainCache && mainCache.mtimeMs === stamp.mtimeMs && mainCache.size === stamp.size) {
    return { payload: mainCache.payload, source: "main", skipped };
  }
  for (const [source, filePath] of [
    ["main", SYNC_FILE],
    ["backup", BACKUP_FILE],
  ] as const) {
    if (!fs.existsSync(filePath)) continue;
    sawFile = true;
    const read = readPayloadFile(filePath);
    if (read.payload) {
      if (source === "main" && stamp) mainCache = { ...stamp, payload: read.payload, contentKey: null };
      return { payload: read.payload, source, skipped };
    }
    skipped.push({ file: path.basename(filePath), reason: read.reason });
  }
  if (!sawFile) return { payload: createEmptySyncPayload(), source: "empty", skipped };

  for (const name of listSnapshotsNewestFirst()) {
    const read = readPayloadFile(path.join(SNAPSHOT_DIR, name));
    if (read.payload) return { payload: read.payload, source: "snapshot", skipped };
    skipped.push({ file: `backups/${name}`, reason: read.reason });
  }
  return { payload: null, source: "unreadable", skipped };
}

/**
 * Before the main file is replaced: keep it as `hunt-sync.backup.json` (the
 * previous DISTINCT version, since we only write on change) and, on the first
 * change of each day, as `backups/hunt-sync-YYYY-MM-DD.json` (newest 14 kept).
 */
function rotateBackups(report: ReportStoreFailure): void {
  if (!fs.existsSync(SYNC_FILE)) return;
  try {
    fs.copyFileSync(SYNC_FILE, BACKUP_FILE);
  } catch (err) {
    report("backup_failed", err);
  }
  try {
    const snapshot = path.join(SNAPSHOT_DIR, `hunt-sync-${toLocalDateKey()}.json`);
    if (!fs.existsSync(snapshot)) {
      fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
      fs.copyFileSync(SYNC_FILE, snapshot);
      for (const old of listSnapshotsNewestFirst().slice(SNAPSHOTS_TO_KEEP)) {
        try {
          fs.unlinkSync(path.join(SNAPSHOT_DIR, old));
        } catch {
          // ignore
        }
      }
    }
  } catch (err) {
    report("snapshot_failed", err);
  }
}

/**
 * Writes the main file via a temp file that is flushed to disk (fsync) before
 * the rename, so a power cut cannot leave a truncated hunt-sync.json behind;
 * false when it was not stored.
 */
export function writeServerSyncFileAtomic(
  payload: SyncPayload,
  options: {
    rotate: boolean;
    report: ReportStoreFailure;
    /** JSON.stringify(payload), when the caller already made it (the route measures its size). */
    serialized?: string;
    /** syncContentKey(payload), when the caller already computed it. */
    contentKey?: string;
  }
): boolean {
  mainCache = null;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    // Only a VALID main file is rotated into the backups; a corrupt main file
    // must not overwrite the good backup we just recovered from.
    if (options.rotate) rotateBackups(options.report);
    // Compact: pretty-printing made the file a third larger and slower to write and parse.
    const serialized = options.serialized ?? JSON.stringify(payload);
    const fd = fs.openSync(TMP_FILE, "w");
    try {
      fs.writeFileSync(fd, serialized, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(TMP_FILE, SYNC_FILE);
    const stamp = mainFileStamp();
    if (stamp) mainCache = { ...stamp, payload, contentKey: options.contentKey ?? null };
    return true;
  } catch (err) {
    options.report("write_failed", err);
    try {
      fs.rmSync(TMP_FILE, { force: true });
    } catch {
      // Best effort: the next successful write replaces it.
    }
    return false;
  }
}

// ---------------------------------------------------------------------------
// Sealed History archive (ADR-0012)
// ---------------------------------------------------------------------------

const ARCHIVE_DIR = path.join(DATA_DIR, "archive");

/** Archived rows per year file, as last read or written (the file is only ever written here). */
const archiveCache = new Map<string, SyncPayload>();

function archiveYearOfTask(task: Task): string {
  const key =
    typeof task.scheduledDate === "string" && task.scheduledDate
      ? task.scheduledDate
      : toLocalDateKey(task.completedAt ?? task.updatedAt ?? task.createdAt ?? 0);
  return key.slice(0, 4);
}

function archiveYearOfLog(log: TimeLog): string {
  return (typeof log.dateKey === "string" && log.dateKey ? log.dateKey : toLocalDateKey(log.startTime)).slice(0, 4);
}

function readArchive(file: string): SyncPayload | null {
  const cached = archiveCache.get(file);
  if (cached) return cached;
  if (!fs.existsSync(file)) return createEmptySyncPayload();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<SyncPayload>;
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.timeLogs)) return null;
    return { ...createEmptySyncPayload(), tasks: parsed.tasks, timeLogs: parsed.timeLogs };
  } catch {
    return null; // never overwrite an archive we cannot read
  }
}

/** True when every row is already in `existing` with the same content. */
function allKnown<T extends { id: string }>(existing: readonly T[], rows: readonly T[]): boolean {
  if (rows.length === 0) return true;
  const byId = new Map(existing.map((r) => [r.id, r]));
  return rows.every((r) => {
    const old = byId.get(r.id);
    return !!old && sameContent(old, r);
  });
}

function writeFileAtomic(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeFileSync(fd, text, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/**
 * Merges sealed rows into `data/archive/hunt-archive-YYYY.json` (one file per
 * year of the rows' dates, each a SyncPayload the desktop can import). Rows the
 * archive already holds unchanged write nothing. False when any year could not
 * be stored: the caller then keeps the rows in the main file, so nothing is lost.
 */
export function archiveSealedRows(
  rows: { tasks: Task[]; timeLogs: TimeLog[] },
  report: ReportStoreFailure
): boolean {
  const byYear = new Map<string, { tasks: Task[]; timeLogs: TimeLog[] }>();
  const bucket = (year: string) => {
    let b = byYear.get(year);
    if (!b) byYear.set(year, (b = { tasks: [], timeLogs: [] }));
    return b;
  };
  for (const t of rows.tasks) bucket(archiveYearOfTask(t)).tasks.push(t);
  for (const l of rows.timeLogs) bucket(archiveYearOfLog(l)).timeLogs.push(l);

  let ok = true;
  for (const [year, add] of byYear) {
    const file = path.join(ARCHIVE_DIR, `hunt-archive-${/^\d{4}$/.test(year) ? year : "undated"}.json`);
    try {
      const existing = readArchive(file);
      if (!existing) throw new Error(`unreadable archive ${path.basename(file)}`);
      if (allKnown(existing.tasks, add.tasks) && allKnown(existing.timeLogs, add.timeLogs)) {
        archiveCache.set(file, existing);
        continue;
      }
      const merged = mergeSyncPayloads(existing, { ...createEmptySyncPayload(), ...add });
      const next: SyncPayload = { ...createEmptySyncPayload(), tasks: merged.tasks, timeLogs: merged.timeLogs };
      fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
      writeFileAtomic(file, JSON.stringify(next));
      archiveCache.set(file, next);
    } catch (err) {
      archiveCache.delete(file);
      report("archive_failed", err);
      ok = false;
    }
  }
  return ok;
}
