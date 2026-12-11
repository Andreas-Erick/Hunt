// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { createEmptySyncPayload, type SyncPayload } from "@/lib/syncTypes";
import type { Task } from "@/lib/domainTypes";

// The route resolves its data directory at import time; point it at a
// throwaway directory so the real data/hunt-sync.json is never touched. Each
// test gets its own directory and route import, and seeds what it relies on,
// so the suite passes in any order (vitest --sequence.shuffle).
const KEY = "k".repeat(64);
let dir = "";
let route: typeof import("@/app/api/sync/route");

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: `Task ${id}`,
    notes: "",
    questId: null,
    status: "queued",
    rank: 1000,
    accumulatedSeconds: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function body(p: Partial<SyncPayload>): SyncPayload {
  return { ...createEmptySyncPayload(), ...p };
}

function request(method: "GET" | "POST", client: string | null, payload?: unknown) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Hunt-Token": KEY,
  };
  if (client) headers["X-Hunt-Client"] = client;
  return new Request("http://192.168.1.5:3000/api/sync", {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

const syncFile = () => path.join(dir, "hunt-sync.json");
const backupFile = () => path.join(dir, "hunt-sync.backup.json");
const snapshotDir = () => path.join(dir, "backups");
const read = (f: string) => fs.readFileSync(f, "utf8");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Posts a change from the desktop and asserts it was stored. */
async function postTasks(...tasks: Task[]) {
  const res = await route.POST(request("POST", "desktop", body({ tasks })));
  expect(res.status).toBe(200);
}

describe("/api/sync route", () => {
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "hunt-sync-route-test-"));
    fs.writeFileSync(path.join(dir, "hunt-sync.key"), KEY, "utf8");
    process.env.HUNT_DATA_DIR = dir;
    // Peers live on globalThis (they survive dev recompiles), so reset them too.
    delete (globalThis as { __huntSyncPeers?: unknown }).__huntSyncPeers;
    vi.resetModules();
    route = await import("@/app/api/sync/route");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.HUNT_DATA_DIR;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("does not advertise wildcard CORS (all clients are same-origin or native)", async () => {
    const res = await route.GET(request("GET", "desktop"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("rejects requests without a valid token", async () => {
    const res = await route.POST(
      new Request("http://192.168.1.5:3000/api/sync", {
        method: "POST",
        headers: { "X-Hunt-Token": "wrong" },
        body: "{}",
      })
    );
    expect(res.status).toBe(401);
  });

  it("reports when the phone was last seen (desktop requests do not count)", async () => {
    let res = await route.POST(request("POST", "desktop", body({ tasks: [task("t1")] })));
    expect(res.status).toBe(200);
    let json = await res.json();
    expect(json.peers).toEqual({ phone: { lastSeenAt: null } });
    expect(json.payload.tasks.map((t: Task) => t.id)).toEqual(["t1"]);

    const before = Date.now();
    res = await route.POST(request("POST", "android", body({})));
    json = await res.json();
    expect(json.peers.phone.lastSeenAt).toBeGreaterThanOrEqual(before);

    res = await route.GET(request("GET", "desktop"));
    json = await res.json();
    expect(json.peers.phone.lastSeenAt).toBeGreaterThanOrEqual(before);
    expect(Array.isArray(json.lanUrls)).toBe(true);
  });

  it("does not rewrite hunt-sync.json when a sync brings nothing new", async () => {
    await postTasks(task("t1"));
    await postTasks(task("t2"));
    const contentBefore = read(syncFile());
    const backupBefore = fs.existsSync(backupFile()) ? read(backupFile()) : null;

    // Same content as stored; different key order and lastSyncedAt.
    const stored = JSON.parse(contentBefore) as SyncPayload;
    const echo = {
      ...stored,
      tasks: stored.tasks.map((t) => Object.fromEntries(Object.entries(t).reverse())),
      lastSyncedAt: Date.now(),
    };
    const res = await route.POST(request("POST", "mobile-web", echo));
    expect(res.status).toBe(200);

    expect(read(syncFile())).toBe(contentBefore);
    expect(fs.existsSync(backupFile()) ? read(backupFile()) : null).toBe(backupBefore);
  });

  it("on a real change keeps the previous version as backup plus a daily snapshot", async () => {
    await postTasks(task("t1"));
    const previous = read(syncFile());
    expect(fs.existsSync(backupFile())).toBe(false);

    const res = await route.POST(
      request("POST", "desktop", body({ tasks: [task("t2", { createdAt: 2000, updatedAt: 2000 })] }))
    );
    expect(res.status).toBe(200);

    const now = JSON.parse(read(syncFile())) as SyncPayload;
    expect(now.tasks.map((t) => t.id).sort()).toEqual(["t1", "t2"]);
    expect(read(backupFile())).toBe(previous);
    const snapshot = path.join(snapshotDir(), `hunt-sync-${today()}.json`);
    expect(read(snapshot)).toBe(previous);

    // A second change the same day updates the backup but not the daily snapshot.
    const second = read(syncFile());
    await route.POST(request("POST", "desktop", body({ tasks: [task("t3")] })));
    expect(read(backupFile())).toBe(second);
    expect(read(snapshot)).toBe(previous);
  });

  it("keeps only the newest 14 daily snapshots", async () => {
    await postTasks(task("t1"));
    fs.mkdirSync(snapshotDir(), { recursive: true });
    for (let day = 1; day <= 20; day++) {
      fs.writeFileSync(
        path.join(snapshotDir(), `hunt-sync-2020-01-${String(day).padStart(2, "0")}.json`),
        "{}"
      );
    }

    await route.POST(request("POST", "desktop", body({ tasks: [task("t4")] })));

    const names = fs.readdirSync(snapshotDir()).sort();
    expect(names).toHaveLength(14);
    expect(names).toContain(`hunt-sync-${today()}.json`);
    expect(names).not.toContain("hunt-sync-2020-01-07.json");
    expect(names).toContain("hunt-sync-2020-01-08.json");
  });

  it("recovers from a corrupt main file via the backup without clobbering the backup", async () => {
    await postTasks(task("t1"));
    await postTasks(task("t2"));
    const goodBackup = read(backupFile());
    expect((JSON.parse(goodBackup) as SyncPayload).tasks.map((t) => t.id)).toEqual(["t1"]);
    fs.writeFileSync(syncFile(), "{ corrupt", "utf8");

    const res = await route.POST(request("POST", "desktop", body({ tasks: [task("t5")] })));
    expect(res.status).toBe(200);

    expect(read(backupFile())).toBe(goodBackup);
    const restored = JSON.parse(read(syncFile())) as SyncPayload;
    const backupIds = (JSON.parse(goodBackup) as SyncPayload).tasks.map((t) => t.id);
    expect(restored.tasks.map((t) => t.id)).toEqual(expect.arrayContaining([...backupIds, "t5"]));
  });

  it("keeps the corrupt main file aside and logs why it fell back before overwriting it", async () => {
    await postTasks(task("t1"));
    await postTasks(task("t2"));
    fs.writeFileSync(syncFile(), "{ corrupt", "utf8");
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await route.POST(request("POST", "desktop", body({ tasks: [task("t6")] })));
    expect(res.status).toBe(200);

    const kept = fs.readdirSync(dir).filter((n) => /^hunt-sync\.corrupt-\d+\.json$/.test(n));
    expect(kept).toHaveLength(1);
    expect(read(path.join(dir, kept[0]))).toBe("{ corrupt");

    const recovered = errors.mock.calls.find((c) => c[0] === "[hunt-sync] recovered_from_backup");
    expect(recovered).toBeDefined();
    expect(recovered?.[1]).toMatchObject({ client: "desktop", correlationId: expect.any(String) });
    const detail = JSON.stringify(recovered?.[2]);
    expect(detail).toContain("hunt-sync.json");
    expect(detail).toContain('"source":"backup"');
    expect(detail).toMatch(/JSON|parse/i);
    expect(detail).toContain(kept[0]);

    // Once recovered, the main file is valid again: the next sync neither logs nor keeps a copy.
    errors.mockClear();
    await postTasks(task("t7"));
    expect(errors.mock.calls.some((c) => c[0] === "[hunt-sync] recovered_from_backup")).toBe(false);
    expect(fs.readdirSync(dir).filter((n) => n.startsWith("hunt-sync.corrupt-"))).toHaveLength(1);
  });

  it("names every unreadable file and the reason in the 507 log", async () => {
    fs.writeFileSync(syncFile(), "{ corrupt", "utf8");
    fs.writeFileSync(backupFile(), JSON.stringify({ tasks: "not-an-array" }), "utf8");
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await route.POST(request("POST", "desktop", body({ tasks: [task("x")] })));
    expect(res.status).toBe(507);
    const call = errors.mock.calls.find((c) => c[0] === "[hunt-sync] unreadable");
    const detail = JSON.stringify(call?.[2]);
    expect(detail).toContain("hunt-sync.json");
    expect(detail).toContain("hunt-sync.backup.json");
  });

  it("refuses (507) to merge over sync files it cannot read, and leaves them untouched", async () => {
    fs.writeFileSync(syncFile(), "{ corrupt", "utf8");
    fs.writeFileSync(backupFile(), "also corrupt", "utf8");
    fs.rmSync(snapshotDir(), { recursive: true, force: true });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await route.POST(request("POST", "desktop", body({ tasks: [task("only-me")] })));
    expect(res.status).toBe(507);
    expect(read(syncFile())).toBe("{ corrupt");
    expect(read(backupFile())).toBe("also corrupt");

    const get = await route.GET(request("GET", "desktop"));
    expect(get.status).toBe(507);

    expect(errors).toHaveBeenCalledWith(
      "[hunt-sync] unreadable",
      { client: "desktop", correlationId: expect.any(String), durationMs: expect.any(Number) },
      expect.any(String)
    );
    expect(JSON.stringify(errors.mock.calls)).not.toContain(KEY);
  });

  describe("Sealed History (ADR-0012)", () => {
    const longAgo = Date.now() - 500 * 86_400_000;
    const oldDone = () => task("tsk-old-done", { status: "completed", createdAt: longAgo, updatedAt: longAgo, completedAt: longAgo });
    const archiveFile = () => path.join(dir, "archive", `hunt-archive-${new Date(longAgo).getFullYear()}.json`);

    it("moves old closed rows to the yearly archive and out of the live state", async () => {
      const res = await route.POST(request("POST", "android", body({ tasks: [oldDone(), task("tsk-open")] })));
      expect(res.status).toBe(200);
      const json = (await res.json()) as { payload: SyncPayload };
      expect(json.payload.tasks.map((t) => t.id)).toEqual(["tsk-open"]);
      expect((JSON.parse(read(syncFile())) as SyncPayload).tasks.map((t) => t.id)).toEqual(["tsk-open"]);
      const archived = JSON.parse(read(archiveFile())) as SyncPayload;
      expect(archived.tasks).toEqual([oldDone()]);
    });

    it("keeps the rows in the live state when the archive cannot be written", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
      fs.writeFileSync(path.join(dir, "archive"), "not a directory", "utf8");
      const res = await route.POST(request("POST", "android", body({ tasks: [oldDone()] })));
      expect(res.status).toBe(200);
      expect((JSON.parse(read(syncFile())) as SyncPayload).tasks.map((t) => t.id)).toEqual(["tsk-old-done"]);
      expect(JSON.stringify(errors.mock.calls)).toContain("archive_failed");
    });
  });

  it("says unchanged only when the merge added nothing to what the client sent", async () => {
    const first = await route.POST(request("POST", "desktop", body({ tasks: [task("tsk-a")] })));
    expect(((await first.json()) as { unchanged: boolean }).unchanged).toBe(true);
    // The phone has not seen tsk-a yet: the answer carries it, so it is not unchanged.
    const second = await route.POST(request("POST", "android", body({ tasks: [task("tsk-b")] })));
    expect(((await second.json()) as { unchanged: boolean }).unchanged).toBe(false);
    const third = await route.POST(request("POST", "android", body({ tasks: [task("tsk-a"), task("tsk-b")] })));
    const json = (await third.json()) as { unchanged: boolean; nearLimit: boolean };
    expect(json.unchanged).toBe(true);
    expect(json.nearLimit).toBe(false);
  });

  it("writes the stored state compactly and re-reads it after an outside change", async () => {
    await postTasks(task("tsk-a"));
    expect(read(syncFile())).not.toContain("\n");
    // Another process (or a restore) replaces the file: the next merge must see it, not a cached copy.
    fs.writeFileSync(syncFile(), JSON.stringify(body({ tasks: [task("tsk-restored")] }), null, 2), "utf8");
    const res = await route.POST(request("POST", "desktop", body({ tasks: [task("tsk-new")] })));
    const json = (await res.json()) as { payload: SyncPayload };
    expect(json.payload.tasks.map((t) => t.id).sort()).toEqual(["tsk-new", "tsk-restored"]);
  });
});
