import { expect, test, type Page } from "@playwright/test";
import {
  LONG_QUEST_TITLE,
  LONG_TASK_TITLE,
  URL_TASK_TITLE,
  buildFixtures,
  buildMobileState,
  type GeometryFixtures,
} from "./fixtures";

/**
 * Geometry smoke test: every main view, at phone / tablet / desktop / 4K widths,
 * seeded with long unbroken text, must not scroll the page sideways, and the
 * Review scope menu must open fully on screen. jsdom cannot see any of this.
 */

const DESKTOP_VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
];

const PHONE_APP_VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 1024, height: 768 }, // tablet portrait/small landscape: day strip, not the board
  { width: 1180, height: 820 }, // narrowest width that shows the 5-column board
  { width: 1280, height: 800 },
];

/**
 * Plan-board task titles narrower than this are unreadable: the shipped bug (title sharing its row
 * with the play / options / delete buttons) left ~40px. Card actions now wrap under the title.
 */
const MIN_PLAN_TITLE_WIDTH = 100;

/** The seeded List's name (e2e/fixtures.ts). */
const LONG_LIST_TITLE = LONG_QUEST_TITLE + LONG_QUEST_TITLE;

/** The phone app's localStorage key (STORAGE_KEY in public/hunt-mobile.html). */
const MOBILE_STORAGE_KEY = "hunt-mobile-standalone-v1";

/** The desktop app's Dexie database (src/lib/db.ts). */
const DESKTOP_DB_NAME = "JourneyCommandDB";

type Viewport = { width: number; height: number };

const label = (vp: Viewport) => `${vp.width}x${vp.height}`;

/**
 * Keeps both apps off /api/sync: the test server's data is throwaway anyway, but
 * a sync answer arriving mid-test would re-render the view being measured.
 */
async function blockSync(page: Page): Promise<void> {
  await page.route("**/api/sync**", (route) => route.abort());
}

/** Waits until fonts and two frames have settled, so layout is at rest. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void document.fonts.ready.then(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      })
  );
}

interface OverflowReport {
  innerWidth: number;
  scrollWidth: number;
  offenders: string[];
}

/** Page-level horizontal overflow, plus the elements reaching furthest right when it overflows. */
async function measureOverflow(page: Page): Promise<OverflowReport> {
  return page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: string[] = [];
    if (scrollWidth > innerWidth + 1) {
      const hits: Array<{ right: number; desc: string }> = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.right <= innerWidth + 1) continue;
        // Report the deepest offenders: skip an element whose child also overflows.
        const childOverflows = Array.from(el.children).some(
          (c) => c.getBoundingClientRect().right > innerWidth + 1
        );
        if (childOverflows) continue;
        const cls = (el.getAttribute("class") || "").trim().split(/\s+/).slice(0, 3).join(".");
        const text = (el.textContent || "").trim().slice(0, 40);
        hits.push({
          right: Math.round(r.right),
          desc: `<${el.tagName.toLowerCase()}${cls ? "." + cls : ""}> right=${Math.round(
            r.right
          )} width=${Math.round(r.width)} "${text}"`,
        });
      }
      hits.sort((a, b) => b.right - a.right);
      offenders.push(...hits.slice(0, 5).map((h) => h.desc));
    }
    return { innerWidth, scrollWidth, offenders };
  });
}

async function expectNoHorizontalOverflow(
  page: Page,
  failures: string[],
  where: string
): Promise<void> {
  await settle(page);
  const r = await measureOverflow(page);
  if (r.scrollWidth > r.innerWidth + 1) {
    failures.push(
      `${where}: page scrollWidth ${r.scrollWidth}px > innerWidth ${r.innerWidth}px` +
        (r.offenders.length ? `\n    ${r.offenders.join("\n    ")}` : "")
    );
  }
}

/**
 * The Checklist editor (`[role=group][aria-label=Checklist]`) keeps every item control inside its
 * own box (a card with overflow hidden would clip, not scroll, so the page check cannot see it),
 * and each control is at least `minTarget` px square. `what` names the box in a failure (another
 * clipping card, such as an Ended Habit's, is checked the same way).
 */
async function checkChecklistEditor(
  page: Page,
  editor: ReturnType<Page["locator"]>,
  minTarget: number,
  where: string,
  failures: string[],
  what = "Checklist"
): Promise<void> {
  await expect(editor).toBeVisible();
  await settle(page);
  const problems = await editor.evaluate((root, min) => {
    const box = root.getBoundingClientRect();
    const out: string[] = [];
    // A phone row keeps up/down/delete behind its "⋯" toggle: open every row's tools so they are
    // measured too (the closed rows are the one-line layout, already covered by the page check).
    const closed = Array.from(root.querySelectorAll<HTMLElement>(".checklist-row:not(.expanded)"));
    closed.forEach((row) => row.classList.add("expanded"));
    for (const el of Array.from(root.querySelectorAll<HTMLElement>("button, input"))) {
      if (el.getClientRects().length === 0) continue; // not rendered at this width (the "⋯" toggle on a wide screen)
      const r = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || el.tagName.toLowerCase();
      if (r.right > box.right + 1 || r.left < box.left - 1) {
        out.push(`"${name.slice(0, 40)}" spans x=${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(box.left)}..${Math.round(box.right)}`);
      }
      if (el.tagName === "BUTTON" && (r.width < min - 0.5 || r.height < min - 0.5)) {
        out.push(`"${name.slice(0, 40)}" is ${Math.round(r.width)}x${Math.round(r.height)}px (< ${min}px)`);
      }
    }
    closed.forEach((row) => row.classList.remove("expanded"));
    return out;
  }, minTarget);
  for (const p of problems) failures.push(`${where} ${what}: ${p}`);
}

/**
 * The Habit detail's Calendar tab (#25) with a day chosen: the screen lies inside the viewport,
 * every control inside the screen's box, and each control at least `minTarget` px tall and wide,
 * except a calendar day (CODING_STANDARDS: 7-column calendar exception): it is at least 44px tall
 * and `minDayWidth` px wide, and neighbouring days sit 8px apart, or, where seven 44px days and
 * 8px gaps do not fit in the row, as far apart as the row leaves room for.
 */
async function checkHabitDetail(
  page: Page,
  root: ReturnType<Page["locator"]>,
  sizes: { minTarget: number; minDayWidth: number },
  where: string,
  failures: string[]
): Promise<void> {
  await expect(root).toBeVisible();
  const day = root.getByRole("button", { name: /^\d+ \w+: (Met|Missed|Skipped|Open)$/ }).first();
  await day.click();
  await expect(root.getByRole("button", { name: /^(Tick|Untick) / })).toBeVisible();
  await settle(page);
  const problems = await root.evaluate((el, { minTarget, minDayWidth }) => {
    const box = el.getBoundingClientRect();
    const out: string[] = [];
    if (box.left < -1 || box.right > window.innerWidth + 1) {
      out.push(`screen spans x=${Math.round(box.left)}..${Math.round(box.right)} outside 0..${window.innerWidth}`);
    }
    // The phone sheet's shared Close button reaches 48px through its ::after hit area.
    for (const b of Array.from(el.querySelectorAll<HTMLElement>("button:not(.sheet-close)"))) {
      const r = b.getBoundingClientRect();
      const name = b.getAttribute("aria-label") || (b.textContent || "").trim();
      const isDay = /^\d+ \w+: /.test(name);
      const minWidth = isDay ? minDayWidth : minTarget;
      const minHeight = isDay ? Math.max(minTarget, 44) : minTarget;
      if (r.right > box.right + 1 || r.left < box.left - 1) {
        out.push(`"${name.slice(0, 40)}" spans x=${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(box.left)}..${Math.round(box.right)}`);
      }
      if (r.height < minHeight - 0.5 || r.width < minWidth - 0.5) {
        out.push(`"${name.slice(0, 40)}" is ${Math.round(r.width)}x${Math.round(r.height)}px`);
      }
    }
    // Neighbouring days in a row: 8px apart, or the largest gap seven 44px days leave room for.
    const days = Array.from(el.querySelectorAll<HTMLElement>("button[aria-label], span[aria-label]")).filter((d) =>
      /^\d+ \w+: /.test(d.getAttribute("aria-label") || "")
    );
    const row = days[0]?.parentElement?.getBoundingClientRect();
    const wantGap = row ? Math.max(0, Math.min(8, (row.width - 7 * 44) / 6)) : 8;
    for (let i = 1; i < days.length; i++) {
      const a = days[i - 1].getBoundingClientRect();
      const b = days[i].getBoundingClientRect();
      if (Math.abs(a.top - b.top) > 1) continue; // the next week's row
      const gap = b.left - a.right;
      if (gap < wantGap - 0.5) {
        out.push(`days "${days[i - 1].getAttribute("aria-label")}" and the next are ${gap.toFixed(1)}px apart (< ${wantGap.toFixed(1)}px)`);
      }
    }
    return out;
  }, sizes);
  for (const problem of problems) failures.push(`${where} Habit detail: ${problem}`);
}

/**
 * The Habit detail's Statistics tab (#26) of a Count Habit: the Habit Score, the month chart and
 * the yearly totals lie inside the screen's box, the chart's columns inside the chart, and each
 * control is at least `minTarget` px tall and wide.
 */
async function checkHabitStatistics(
  page: Page,
  root: ReturnType<Page["locator"]>,
  minTarget: number,
  where: string,
  failures: string[]
): Promise<void> {
  await root.getByRole("tab", { name: "Statistics" }).click();
  await expect(root.getByText("Habit Score")).toBeVisible();
  await expect(root.getByRole("table", { name: /^Totals per month/ })).toBeVisible();
  await settle(page);
  const problems = await root.evaluate((el, minTarget) => {
    const box = el.getBoundingClientRect();
    const out: string[] = [];
    const inside = (r: DOMRect, outer: DOMRect) => r.left >= outer.left - 1 && r.right <= outer.right + 1;
    const chart = el.querySelector<HTMLElement>('[aria-label^="Daily amounts,"]');
    if (!chart) out.push("no month chart");
    const chartBox = chart?.getBoundingClientRect();
    for (const bar of Array.from(chart?.querySelectorAll<HTMLElement>("li") ?? [])) {
      if (chartBox && !inside(bar.getBoundingClientRect(), chartBox)) out.push(`column "${bar.getAttribute("aria-label")}" leaves the chart`);
    }
    for (const node of Array.from(el.querySelectorAll<HTMLElement>("section, table, tr, td, th, ol"))) {
      if (!inside(node.getBoundingClientRect(), box)) out.push(`${node.tagName.toLowerCase()} "${(node.getAttribute("aria-label") || node.textContent || "").trim().slice(0, 40)}" leaves the screen`);
    }
    for (const b of Array.from(el.querySelectorAll<HTMLElement>("button:not(.sheet-close)"))) {
      const r = b.getBoundingClientRect();
      const name = b.getAttribute("aria-label") || (b.textContent || "").trim();
      if (!inside(r, box)) out.push(`"${name.slice(0, 40)}" leaves the screen`);
      if (r.height < minTarget - 0.5 || r.width < minTarget - 0.5) out.push(`"${name.slice(0, 40)}" is ${Math.round(r.width)}x${Math.round(r.height)}px`);
    }
    return out;
  }, minTarget);
  for (const problem of problems) failures.push(`${where} Habit Statistics: ${problem}`);
}

/**
 * Every phone Habit card keeps its rows (Count progress, week strip, Streak, Success Rate) inside
 * the card: the card clips, so the page-level overflow check cannot see a row that runs past it.
 */
async function checkPhoneHabitCards(page: Page, where: string, failures: string[]): Promise<void> {
  const problems = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>(".habits-grid .queue-item-card")).flatMap((card, i) => {
      const box = card.getBoundingClientRect();
      return Array.from(card.querySelectorAll<HTMLElement>(".queue-item-sub *"))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1);
        })
        .map((el) => `card ${i + 1}: ${el.tagName.toLowerCase()}.${el.className} runs past the card`);
    })
  );
  for (const problem of problems) failures.push(`${where} Habits: ${problem}`);
}

// ---------------------------------------------------------------------------
// Desktop app (/)
// ---------------------------------------------------------------------------

/** Replaces every Dexie table's rows with the fixtures, writing straight into IndexedDB. */
async function seedDesktopDb(page: Page, fixtures: GeometryFixtures): Promise<void> {
  await page.evaluate(
    async ({ dbName, data }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        // No version: open whatever schema the app's Dexie boot just created.
        const req = indexedDB.open(dbName);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const stores = ["quests", "tasks", "habits", "lists", "timeLogs"] as const;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(stores as unknown as string[], "readwrite");
        for (const name of stores) {
          const store = tx.objectStore(name);
          store.clear();
          for (const row of data[name]) store.put(row);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
    { dbName: DESKTOP_DB_NAME, data: fixtures }
  );
}

/**
 * Midday UTC on a fixed date. The browser's clock is pinned here and the fixtures are built from
 * it, so a run that crosses midnight cannot seed "today" rows that the app reads as yesterday.
 */
const FIXED_NOW = Date.UTC(2026, 4, 11, 12);

async function openSeededDesktopApp(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
  await blockSync(page);
  await page.goto("/");
  // The first boot creates the Dexie schema (and seeds its starter template).
  await expect(page.locator("header nav")).toBeVisible({ timeout: 30_000 });
  await seedDesktopDb(page, buildFixtures(FIXED_NOW));
  await page.reload();
  await expect(page.locator("header nav")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(LONG_TASK_TITLE).first()).toBeVisible();
}

const DESKTOP_VIEWS: Array<{ nav: string; marker?: (page: Page) => Promise<void> }> = [
  { nav: "Home", marker: (p) => expect(p.getByText(LONG_TASK_TITLE).first()).toBeVisible() },
  { nav: "Plan", marker: (p) => expect(p.getByText(LONG_TASK_TITLE).first()).toBeVisible() },
  { nav: "Quests", marker: (p) => expect(p.getByText(LONG_QUEST_TITLE).first()).toBeVisible() },
  { nav: "Habits", marker: (p) => expect(p.getByText(URL_TASK_TITLE).first()).toBeVisible() },
  { nav: "Lists", marker: (p) => expect(p.getByRole("region", { name: LONG_LIST_TITLE })).toBeVisible() },
  {
    nav: "Review",
    marker: (p) => expect(p.locator('button[aria-haspopup="listbox"][aria-label^="Filter review scope"]')).toBeVisible(),
  },
  { nav: "Guide" },
];

async function clickDesktopNav(page: Page, name: string): Promise<void> {
  const button = page.locator("header nav button", { hasText: new RegExp(`^${name}$`) });
  await button.click();
}

/** Opens the Review scope menu and checks its listbox lies fully inside the viewport. */
async function checkReviewScopeMenu(page: Page, vp: Viewport, failures: string[]): Promise<void> {
  const trigger = page.locator('button[aria-haspopup="listbox"][aria-label^="Filter review scope"]');
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  await settle(page);
  const box = await listbox.boundingBox();
  if (!box) {
    failures.push(`${label(vp)} Review scope menu: listbox has no bounding box`);
    return;
  }
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const edges = [
    box.x < 0 && `left edge at x=${Math.round(box.x)}px (< 0)`,
    right > vp.width + 1 && `right edge at x=${Math.round(right)}px (> ${vp.width})`,
    box.y < 0 && `top edge at y=${Math.round(box.y)}px (< 0)`,
    bottom > vp.height + 1 && `bottom edge at y=${Math.round(bottom)}px (> ${vp.height})`,
  ].filter(Boolean);
  if (edges.length) {
    failures.push(
      `${label(vp)} Review scope menu off-screen (box ${Math.round(box.x)},${Math.round(
        box.y
      )} ${Math.round(box.width)}x${Math.round(box.height)}): ${edges.join(", ")}`
    );
  }
  await page.keyboard.press("Escape");
}

// Every look (ADR-0005): Dawn's and Journal's serif titles have different widths from the
// grotesk faces. The phone page draws only Neon and Dawn.
const LOOKS = ["neon", "dawn"] as const;
const DESKTOP_LOOKS = ["ember", "neon", "dawn", "journal"] as const;

for (const look of DESKTOP_LOOKS) {
test.describe(`desktop app geometry (${look})`, () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("hunt-look", value), look);
  });
  for (const vp of DESKTOP_VIEWPORTS) {
    test(`${label(vp)}: no horizontal overflow in any view; Review menu on screen`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await openSeededDesktopApp(page);
      const failures: string[] = [];

      for (const view of DESKTOP_VIEWS) {
        await clickDesktopNav(page, view.nav);
        await expect(
          page.locator("header nav button[aria-current='page']")
        ).toHaveText(view.nav);
        await view.marker?.(page);
        await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop ${view.nav}`);
        if (view.nav === "Review") await checkReviewScopeMenu(page, vp, failures);
      }

      // The Habit detail screen, Calendar tab, with a day chosen.
      await clickDesktopNav(page, "Habits");
      await page.getByRole("button", { name: `Open habit: ${URL_TASK_TITLE}` }).click();
      const detail = page.getByRole("dialog");
      await checkHabitDetail(page, detail, { minTarget: 32, minDayWidth: 44 }, `${label(vp)} desktop`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Habit detail`);
      await page.keyboard.press("Escape");
      await expect(detail).toHaveCount(0);

      // The Count Habit's detail, Statistics tab (month chart, yearly totals), long unit and all.
      await page
        .locator("[data-testid='habit-row'][data-habit-id='habit-count']")
        .getByRole("button", { name: `Open habit: ${LONG_TASK_TITLE}` })
        .click();
      await checkHabitStatistics(page, page.getByRole("dialog"), 32, `${label(vp)} desktop`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Habit Statistics`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // The collapsed Ended section on Habits, opened: the Ended Habit's card keeps its controls.
      await clickDesktopNav(page, "Habits");
      await page.getByRole("button", { name: "Ended (1)" }).click();
      const endedCard = page.getByTestId("ended-habit-row");
      await checkChecklistEditor(page, endedCard, 32, `${label(vp)} desktop Habits`, failures, "Ended Habit card");
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Habits Ended section`);

      // The Checklist editor inside the long Task's drawer (n/m progress shows on its row).
      await clickDesktopNav(page, "Home");
      const longRow = page.locator("[data-testid='task-row'][data-task-id='task-long']");
      await expect(longRow.getByLabel("Checklist: 1 of 3 done")).toBeVisible();
      await longRow.getByTitle("Task notes & options").click();
      await checkChecklistEditor(page, longRow.getByRole("group", { name: "Checklist" }), 32, `${label(vp)} desktop Home`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Home drawer`);

      // The long Habit's edit panel: its reminder time chips and Add control.
      await clickDesktopNav(page, "Habits");
      await page.locator("[data-habit-id='habit-long']").getByRole("button", { name: /^Edit habit/ }).click();
      const reminders = page.locator("[data-habit-id='habit-long']").getByRole("group", { name: /^Reminders/ });
      await checkChecklistEditor(page, reminders, 32, `${label(vp)} desktop Habits reminders`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Habits edit`);

      // The seeded List's card: its item editor and actions stay inside the card, 32px targets.
      await clickDesktopNav(page, "Lists");
      await checkChecklistEditor(page, page.getByRole("region", { name: LONG_LIST_TITLE }), 32, `${label(vp)} desktop Lists`, failures);

      // Focus hides the header, so it goes last.
      await clickDesktopNav(page, "Focus");
      await expect(page.locator("header")).toHaveCount(0);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} desktop Focus`);

      expect(failures, failures.join("\n")).toEqual([]);
    });
  }
});
}

// ---------------------------------------------------------------------------
// Phone / tablet app (/hunt-mobile.html)
// ---------------------------------------------------------------------------

/** How each phone-app view is opened: a nav button, or switchView() where no button is always shown. */
const MOBILE_VIEWS: Array<{ name: string; bodyView: string; open: string | null }> = [
  { name: "Today", bodyView: "command", open: "#nav-command" },
  { name: "Plan", bodyView: "plan", open: "#nav-plan" },
  { name: "Quests", bodyView: "quests", open: "#nav-quests" },
  { name: "Habits", bodyView: "habits", open: "#nav-track" },
  { name: "Lists", bodyView: "lists", open: '[aria-label="Habits or Lists"] .seg-option:nth-child(2)' },
  { name: "Review", bodyView: "telemetry", open: "#reviewBtn" },
  { name: "Guide", bodyView: "guide", open: null },
  { name: "Focus", bodyView: "focus", open: null },
];

async function openSeededPhoneApp(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
  await blockSync(page);
  const state = JSON.stringify(buildMobileState(buildFixtures(FIXED_NOW)));
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [MOBILE_STORAGE_KEY, state] as const
  );
  await page.goto("/hunt-mobile.html");
  await expect(page.locator("#bottomNav")).toBeAttached();
  await expect(page.getByText(LONG_TASK_TITLE).first()).toBeVisible();
}

async function openMobileView(page: Page, view: (typeof MOBILE_VIEWS)[number]): Promise<void> {
  const button = view.open ? page.locator(view.open) : null;
  if (button && (await button.isVisible())) {
    await button.click();
  }
  // The Habits & Lists tab reopens whichever of the two was used last.
  if ((await page.locator("body").getAttribute("data-view")) !== view.bodyView) {
    await page.evaluate((v) => {
      (window as unknown as { switchView: (v: string) => void }).switchView(v);
    }, view.bodyView);
  }
  await expect(page.locator("body")).toHaveAttribute("data-view", view.bodyView);
}

async function checkTabletPlanTitles(page: Page, vp: Viewport, failures: string[]): Promise<void> {
  const titles = page.locator(".plan-board-grid .plan-col-tasks .queue-item-title");
  await expect(titles.first()).toBeVisible();
  const widths = await titles.evaluateAll((els) =>
    els.map((el) => ({
      width: Math.round(el.getBoundingClientRect().width),
      text: (el.textContent || "").trim().slice(0, 40),
    }))
  );
  for (const w of widths) {
    if (w.width < MIN_PLAN_TITLE_WIDTH) {
      failures.push(
        `${label(vp)} phone-app Plan board: task title "${w.text}" is ${w.width}px wide (< ${MIN_PLAN_TITLE_WIDTH}px)`
      );
    }
  }
}

// The view tabs docked as a side rail (desktop, by choice): every view still fits its
// narrower column, the top bar drops its tabs, and Home's day dial fits too.
const RAIL_VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
];
test.describe("desktop app geometry (tabs docked as a side rail)", () => {
  for (const vp of RAIL_VIEWPORTS) {
    test(`${label(vp)}: no horizontal overflow in any view with the rail; day dial fits`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openSeededDesktopApp(page);
      await page.evaluate(() => {
        window.localStorage.setItem("hunt-nav-placement", "rail");
        window.localStorage.setItem("hunt-home-day-view", "dial");
      });
      await page.reload();
      const rail = page.getByTestId("side-rail");
      await expect(rail).toBeVisible({ timeout: 30_000 });
      await expect(page.locator("header nav")).toHaveCount(0);
      const failures: string[] = [];

      for (const view of DESKTOP_VIEWS) {
        await rail.locator("button", { hasText: new RegExp(`^${view.nav}$`) }).click();
        await expect(rail.locator("button[aria-current='page']")).toHaveText(view.nav);
        await view.marker?.(page);
        await expectNoHorizontalOverflow(page, failures, `${label(vp)} rail ${view.nav}`);
      }

      await rail.locator("button", { hasText: /^Home$/ }).click();
      const dial = page.getByTestId("day-dial");
      await expect(dial).toBeVisible();
      const box = await dial.boundingBox();
      if (!box || box.width < 200) failures.push(`${label(vp)} day dial too small (${box?.width ?? 0}px)`);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} rail Home day dial`);

      expect(failures, failures.join("\n")).toEqual([]);
    });
  }
});

for (const look of LOOKS) {
test.describe(`phone app geometry (${look})`, () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("hunt-look", value), look);
  });
  for (const vp of PHONE_APP_VIEWPORTS) {
    test(`${label(vp)}: no horizontal overflow in any view`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openSeededPhoneApp(page);
      const failures: string[] = [];
      const isTablet = vp.width >= 1180; // PLAN_BOARD_QUERY in hunt-mobile.html

      for (const view of MOBILE_VIEWS) {
        await openMobileView(page, view);
        await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app ${view.name}`);
        if (view.bodyView === "plan" && isTablet) {
          await expect(page.locator(".plan-board-grid")).toBeVisible();
          await checkTabletPlanTitles(page, vp, failures);
        }
      }

      // The Habits screen's Ended section, opened: the Ended Habit's card (48px Android targets).
      await openMobileView(page, MOBILE_VIEWS.find((v) => v.bodyView === "habits")!);
      await page.getByLabel("Ended habits (1)").click();
      const endedCard = page.locator("[data-ended-habit]");
      await checkChecklistEditor(page, endedCard, 48, `${label(vp)} phone-app Habits`, failures, "Ended Habit card");
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app Habits Ended section`);

      // The seeded List's card: item editor and actions inside the card, 48px Android targets.
      await openMobileView(page, MOBILE_VIEWS.find((v) => v.bodyView === "lists")!);
      await checkChecklistEditor(page, page.locator("#mainContainer section.list-card").first(), 48, `${label(vp)} phone-app Lists`, failures);

      // The Edit Task sheet of the long Task: its Checklist editor (48px Android targets).
      await openMobileView(page, MOBILE_VIEWS[0]);
      await expect(page.getByLabel("Checklist: 1 of 3 done").first()).toBeVisible();
      await page.evaluate(() => {
        (window as unknown as { openTaskInspectorSheet: (id: string) => void }).openTaskInspectorSheet("task-long");
      });
      const sheetEditor = page.locator("#sheetContainer").getByRole("group", { name: "Checklist" });
      await checkChecklistEditor(page, sheetEditor, 48, `${label(vp)} phone-app Edit Task sheet`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app Edit Task sheet`);
      await page.evaluate(() => (window as unknown as { closeSheet: () => void }).closeSheet());

      // The Habit detail sheet, Calendar tab, with a day chosen (48px Android targets; a day shares
      // its row with six others, so it needs 44px).
      await openMobileView(page, MOBILE_VIEWS[3]);
      await checkPhoneHabitCards(page, `${label(vp)} phone-app`, failures);
      await page.locator(".habits-grid .queue-item-body").first().click();
      const habitPanel = page.locator("#sheetContainer [role=dialog]");
      await checkHabitDetail(page, habitPanel, { minTarget: 48, minDayWidth: 44 }, `${label(vp)} phone-app`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app Habit detail`);
      await page.evaluate(() => (window as unknown as { closeSheet: () => void }).closeSheet());

      // The Count Habit's detail sheet, Statistics tab.
      await page.locator(".habits-grid .queue-item-body[onclick*='habit-count']").click();
      await checkHabitStatistics(page, habitPanel, 48, `${label(vp)} phone-app`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app Habit Statistics`);

      // The long Habit's sheet: its reminder time chips and Add control (48px Android targets).
      await page.evaluate(() => {
        (window as unknown as { openHabitEditorSheet: (id: string) => void }).openHabitEditorSheet("habit-long");
      });
      const habitReminders = page.locator("#sheetContainer").getByRole("group", { name: "Habit reminders" });
      await checkChecklistEditor(page, habitReminders, 48, `${label(vp)} phone-app Habit reminders`, failures);
      await expectNoHorizontalOverflow(page, failures, `${label(vp)} phone-app Habit sheet`);

      expect(failures, failures.join("\n")).toEqual([]);
    });
  }
});
}

// The top bar's view tabs on a desktop window. Where the eight tabs have the room (a
// 1280px browser window; the desktop launcher, whose Minimize / Fullscreen / Exit buttons
// take header room, from 1440px) every tab fits: an overflowing strip slides its last tab
// (Guide) under the fade beside Search. Where the strip must scroll (a narrower launcher
// window) the active tab stays in view, also after the tabs were docked as a side rail
// and moved back, which rebuilds the strip scrolled to its start.
const HEADER_FIT_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
test.describe("desktop top bar: tabs fit, and the active tab survives a rail round trip", () => {
  for (const launcher of [false, true]) {
    for (const vp of HEADER_FIT_VIEWPORTS) {
      const mustFit = !launcher || vp.width >= 1440;
      test(`${label(vp)}${launcher ? " in the launcher" : ""}: ${mustFit ? "every tab fits" : "Guide stays in view"}, before and after a rail round trip`, async ({ page }) => {
        // The launcher hands the page its pairing key, which shows the window controls.
        if (launcher) await page.addInitScript(() => window.localStorage.setItem("hunt-sync-token-v1", "k".repeat(43)));
        await page.setViewportSize(vp);
        await openSeededDesktopApp(page);
        if (launcher) await expect(page.locator("header").getByRole("button", { name: "Exit Hunt" })).toBeVisible();

        const check = async (when: string) => {
          await settle(page); // measured in the webfont, never a wider fallback
          const m = await page.evaluate(() => {
            const nav = document.querySelector("header nav") as HTMLElement;
            const guide = Array.from(nav.querySelectorAll("button")).find((b) => b.textContent === "Guide")!;
            const search = document.querySelector("[data-testid='command-palette-trigger']")!;
            const n = nav.getBoundingClientRect();
            const g = guide.getBoundingClientRect();
            return {
              overflow: nav.scrollWidth - nav.clientWidth,
              guideLeft: g.left,
              guideRight: g.right,
              navLeft: n.left,
              navRight: n.right,
              searchLeft: search.getBoundingClientRect().left,
            };
          });
          if (mustFit) expect(m.overflow, `${when}: tab strip overflows by ${m.overflow}px`).toBeLessThanOrEqual(0);
          expect(m.guideLeft, `${when}: Guide starts before the tab strip`).toBeGreaterThanOrEqual(m.navLeft - 1);
          expect(m.guideRight, `${when}: Guide ends past the tab strip`).toBeLessThanOrEqual(m.navRight + 1);
          expect(m.guideRight, `${when}: Guide runs under Search`).toBeLessThan(m.searchLeft);
        };

        // Guide is the last tab: as the active one it must be in view wherever the strip scrolls.
        await clickDesktopNav(page, "Guide");
        await check("on Guide");
        await page.getByTestId("nav-grip").click();
        await expect(page.getByTestId("side-rail")).toBeVisible();
        await page.getByTestId("rail-to-top").click();
        await expect(page.locator("header nav")).toBeVisible();
        await check("after docking and undocking");
      });
    }
  }
});

// Home's day dial: the four hour labels (00:00, 06:00, 12:00, 18:00) never overlap the
// hour ticks. At the sides a label is wider than it is tall, so it needs more room there.
test.describe("desktop Home day dial", () => {
  for (const vp of [{ width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 2560, height: 1440 }]) {
    test(`${label(vp)}: hour labels clear the ticks`, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("hunt-home-day-view", "dial"));
      await page.setViewportSize(vp);
      await openSeededDesktopApp(page);
      const dial = page.getByTestId("day-dial");
      await expect(dial).toBeVisible();
      const overlaps = await dial.evaluate((root) => {
        const hit = (a: DOMRect, b: DOMRect) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const ticks = Array.from(root.querySelectorAll("svg line")).map((l) => l.getBoundingClientRect());
        return Array.from(root.querySelectorAll("svg text")).flatMap((t) => {
          const r = t.getBoundingClientRect();
          return ticks.filter((k) => hit(r, k)).map(() => t.textContent ?? "");
        });
      });
      expect(overlaps, `labels overlapping a tick: ${overlaps.join(", ")}`).toEqual([]);
    });
  }
});
