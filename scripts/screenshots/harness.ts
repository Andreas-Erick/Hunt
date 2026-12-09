import path from "path";
import { expect, type Page } from "@playwright/test";
import type { DemoData } from "./demoData";

/**
 * What both screenshot specs share: the frozen clock, a healthy fake sync hub,
 * and how each app is opened with demo data. `capture.spec.ts` writes the
 * README images; `states.spec.ts` writes one image per screen and state.
 */

// HUNT_SHOTS_LOOK=neon|dawn|journal captures that look (ADR-0005); Ember, the default, otherwise.
// The phone page draws Neon for Ember and Journal, which are desktop looks.
const SHOT_LOOKS = ["ember", "neon", "dawn", "journal"];
export const LOOK = SHOT_LOOKS.includes(process.env.HUNT_SHOTS_LOOK ?? "") ? process.env.HUNT_SHOTS_LOOK! : "ember";
const LOOK_KEY = "hunt-look"; // LOOK_STORAGE_KEY in src/lib/lookPreference.ts and the phone page
const DESKTOP_DB_NAME = "JourneyCommandDB"; // src/lib/db.ts
const DESKTOP_FOCUS_KEY = "journey-hud-command-store"; // zustand persist name in useCommandStore.ts
const PHONE_STATE_KEY = "hunt-mobile-standalone-v1"; // STORAGE_KEY in public/hunt-mobile.html

const today = new Date().toISOString().slice(0, 10);
/** The browser clock is frozen at 15:20 UTC today, so timelines, streaks and Review windows repeat. */
export const NOW = Date.parse(`${today}T15:20:00Z`);
export const FOCUS_STARTED = NOW - 24 * 60_000 - 13_000;

const EMPTY: DemoData = { quests: [], tasks: [], habits: [], timeLogs: [] };

/** Answers /api/sync like a healthy laptop: the posted state comes back unchanged. */
export async function fakeHealthySync(page: Page, data: DemoData | null): Promise<void> {
  await page.route("**/api/sync**", async (route) => {
    const req = route.request();
    const posted = req.method() === "POST" ? (req.postDataJSON() as Record<string, unknown>) : null;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        payload: posted ?? { ...(data ?? EMPTY), deletedQuestIds: [], deletedTaskIds: [], deletedLogIds: [], deletedHabitIds: [], activeFocus: { activeTaskId: null, isRunning: false, sessionStartedAt: null, updatedAt: 0 }, lastSyncedAt: NOW },
        lanUrls: ["http://192.168.1.20:3000"],
        peers: { phone: { lastSeenAt: NOW - 4 * 60_000 } },
      }),
    });
  });
}

export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => void document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  );
  await page.waitForTimeout(400);
}

/** A function that writes `<name>.png` into `outDir` once the page has settled. */
export function shooter(outDir: string) {
  return async (page: Page, name: string, options: { fullPage?: boolean } = {}): Promise<void> => {
    await settle(page);
    await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: options.fullPage ?? false });
  };
}

async function applyShotLook(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [LOOK_KEY, LOOK] as const);
}

/**
 * Opens the desktop app. With `data` its IndexedDB holds those rows; with null it is the
 * first run (an empty database). `focusTaskId` starts a session on that task 24 minutes ago.
 */
export async function openDesktop(page: Page, data: DemoData | null, focusTaskId?: string): Promise<void> {
  await applyShotLook(page);
  await page.clock.setFixedTime(NOW);
  await fakeHealthySync(page, data);
  await page.goto("/");
  await expect(page.locator("header nav")).toBeVisible({ timeout: 30_000 });
  if (!data) return;
  const tasks = data.tasks.map((t) => (t.id === focusTaskId ? { ...t, status: "active" as const } : t));
  await page.evaluate(
    async ({ dbName, rows, focus }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const stores = ["quests", "tasks", "habits", "timeLogs"];
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(stores, "readwrite");
        for (const name of stores) {
          const store = tx.objectStore(name);
          store.clear();
          for (const row of rows[name as keyof typeof rows]) store.put(row);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      if (focus) localStorage.setItem(focus.key, JSON.stringify({ state: focus.state, version: 0 }));
      else localStorage.removeItem("journey-hud-command-store");
    },
    {
      dbName: DESKTOP_DB_NAME,
      rows: { ...data, tasks },
      focus: focusTaskId
        ? { key: DESKTOP_FOCUS_KEY, state: { activeTaskId: focusTaskId, isRunning: true, sessionStartedAt: FOCUS_STARTED, focusUpdatedAt: FOCUS_STARTED } }
        : null,
    }
  );
  await page.reload();
  await expect(page.locator("header nav")).toBeVisible({ timeout: 30_000 });
}

/** Presses a top-bar tab ("Home", "Plan", …). Focus hides the bar: leave it with its own button. */
export async function desktopView(page: Page, name: string): Promise<void> {
  await page.locator("header nav button", { hasText: new RegExp(`^${name}$`) }).click();
}

/** Opens the phone page. With `data` it starts from that saved state; with null it is the first run. */
export async function openPhone(page: Page, data: DemoData | null): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await fakeHealthySync(page, data);
  await applyShotLook(page);
  if (data) {
    const state = {
      ...data,
      deletedQuestIds: [],
      deletedTaskIds: [],
      deletedLogIds: [],
      deletedHabitIds: [],
      activeFocus: { activeTaskId: null, isRunning: false, sessionStartedAt: null, updatedAt: 0 },
      lastSyncedAt: NOW - 60_000,
    };
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [PHONE_STATE_KEY, JSON.stringify(state)] as const);
  }
  await page.goto("/hunt-mobile.html");
  await expect(page.locator("#bottomNav")).toBeAttached();
}
