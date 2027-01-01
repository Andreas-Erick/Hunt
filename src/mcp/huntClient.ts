import fs from "fs";
import path from "path";
import type { List, Task } from "@/lib/domainTypes";
import { createEmptySyncPayload, sameContent, validateSyncPayload, type SyncPayload } from "@/lib/syncTypes";

/**
 * The MCP server's side of the sync hub (ADR-0013): one more device that reads
 * the merged state and posts only the rows it changed. The hub validates,
 * merges, backs up and saves them as it does the phone's.
 */

/** A failure told to the person as it is; its message never holds the pairing key. */
export class HuntError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HuntError";
  }
}

/** The rows one edit writes. None at all means the edit changed nothing. */
export interface HuntChange {
  tasks?: Task[];
  lists?: List[];
}

export interface HuntClient {
  /** The hub's current state. */
  read: () => Promise<SyncPayload>;
  /**
   * Runs `edit` on the current state and saves the rows it returns. Edits run
   * one at a time, so several at once keep their order and see each other.
   */
  change: (edit: (state: SyncPayload) => HuntChange) => Promise<{ state: SyncPayload; change: HuntChange }>;
}

const REQUEST_TIMEOUT_MS = 10_000;

const STATUS_MESSAGES: Record<number, string> = {
  401: "Hunt refused the pairing key. Check that the MCP server and Hunt use the same data folder.",
  503: "Hunt could not save or read its data folder. Nothing was confirmed as saved.",
  507: "Hunt refused the request: its data is unreadable or over the size limit. Open Hunt to see why.",
};

function readPairingKey(dataDir: string): string {
  try {
    const key = fs.readFileSync(path.join(dataDir, "hunt-sync.key"), "utf8").trim();
    if (key) return key;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new HuntError("Hunt's pairing key could not be read from its data folder.");
    }
  }
  throw new HuntError("Hunt has no pairing key yet. Open Hunt once on this laptop, then try again.");
}

/** True when the saved state holds every row of `change` as it was sent. */
function holdsChange(state: SyncPayload, change: HuntChange): boolean {
  const holds = <Row extends { id: string }>(saved: readonly Row[] | undefined, sent: readonly Row[] | undefined) =>
    (sent ?? []).every((row) => {
      const found = saved?.find((r) => r.id === row.id);
      // The hub keeps the larger focus counter, so that field may differ.
      return found !== undefined && sameContent(found, row, "accumulatedSeconds");
    });
  return holds(state.tasks, change.tasks) && holds(state.lists, change.lists);
}

export function createHuntClient(options: { dataDir: string; port: number; fetch?: typeof fetch }): HuntClient {
  const send = options.fetch ?? fetch;
  // Always this machine: the pairing key is never sent anywhere else.
  const url = `http://127.0.0.1:${options.port}/api/sync`;

  async function request(body?: SyncPayload): Promise<SyncPayload> {
    const key = readPairingKey(options.dataDir);
    const unsure = body ? " The change may or may not have been saved; check before trying again." : "";
    let response: Response;
    let text: string;
    try {
      response = await send(url, {
        method: body ? "POST" : "GET",
        headers: {
          "X-Hunt-Token": key,
          "X-Hunt-Client": "mcp",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      text = await response.text();
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new HuntError(`Hunt did not answer in time.${unsure}`);
      }
      throw new HuntError(`Hunt is not running on this laptop. Open Hunt, then try again.${unsure}`);
    }
    if (!response.ok) {
      throw new HuntError(STATUS_MESSAGES[response.status] ?? `Hunt refused the request (HTTP ${response.status}).`);
    }
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      throw new HuntError(`Port ${options.port} did not answer like Hunt.${unsure}`);
    }
    const check = validateSyncPayload((answer as { payload?: unknown } | null)?.payload);
    if (!check.valid) throw new HuntError(`Port ${options.port} did not answer like Hunt.${unsure}`);
    return check.payload;
  }

  async function runChange(edit: (state: SyncPayload) => HuntChange) {
    const before = await request();
    const change = edit(before);
    if (!change.tasks?.length && !change.lists?.length) return { state: before, change };
    // Only the changed rows travel: a merge is a union. The empty focus (stamp 0) never wins.
    const state = await request({ ...createEmptySyncPayload(), tasks: change.tasks ?? [], lists: change.lists ?? [] });
    if (!holdsChange(state, change)) {
      throw new HuntError("The change did not take effect: the item was changed or deleted on another device.");
    }
    return { state, change };
  }

  let last: Promise<unknown> = Promise.resolve();
  return {
    read: () => request(),
    change(edit) {
      const run = last.then(() => runChange(edit));
      last = run.catch(() => undefined); // The caller gets the error; the next edit still runs.
      return run;
    },
  };
}
