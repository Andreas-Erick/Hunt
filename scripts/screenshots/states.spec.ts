import path from "path";
import { expect, test, type Page } from "@playwright/test";
import { buildDemoData } from "./demoData";
import { NOW, desktopView, openDesktop, openPhone, shooter } from "./harness";

/**
 * One image per screen and state, for reviewing a UI change: `npm run screenshots:states`
 * rewrites docs/screenshots/states/*.png from the current build. The README images
 * (capture.spec.ts) show the app at its best; these also show the drawers, dialogs,
 * first-run and empty states, and the widths where layouts change, which is where a
 * regression usually hides. Look at the diff of this folder before merging a UI change.
 *
 * HUNT_SHOTS_LOOK=neon|dawn|journal captures that look (Ember otherwise); HUNT_SHOTS_OUT writes elsewhere.
 * A step that cannot find its control fails the run: a renamed control is a change to review.
 */

const OUT = process.env.HUNT_SHOTS_OUT ?? path.resolve(__dirname, "..", "..", "docs", "screenshots", "states");
const shoot = shooter(OUT);
const DESKTOP = { deviceScaleFactor: 1, timezoneId: "UTC", locale: "en-US" } as const;

const DESKTOP_VIEWS = ["Home", "Plan", "Quests", "Habits", "Lists", "Review", "Guide"] as const;
const file = (name: string) => name.toLowerCase();

async function desktopViews(page: Page, prefix: string, views: readonly string[]): Promise<void> {
  for (const view of views) {
    await desktopView(page, view);
    await shoot(page, `${prefix}-${file(view)}`, { fullPage: true });
  }
}

test.describe("desktop 1440", () => {
  test.use({ ...DESKTOP, viewport: { width: 1440, height: 900 } });

  test("every view with a week of data", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW));
    await expect(page.getByText("Fix offline sync for shared budgets").first()).toBeVisible();
    await desktopViews(page, "desktop", DESKTOP_VIEWS);
  });

  test("drawers, forms and dialogs", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW));

    // Home: a row's drawer (name, notes, checklist, reminder, Quest, delete), then the composer in use.
    await page.locator('[data-task-title="true"]', { hasText: "Design the onboarding screens" }).click();
    await expect(page.getByRole("textbox", { name: "Task name" })).toBeVisible();
    await shoot(page, "desktop-home-drawer");
    await page.keyboard.press("Escape");
    await page.getByRole("textbox", { name: "Add a task" }).fill("Draft the release notes");
    await shoot(page, "desktop-home-composer");
    await page.getByRole("textbox", { name: "Add a task" }).fill("");

    await page.keyboard.press("Control+k");
    await expect(page.getByRole("combobox", { name: "Search commands and tasks" })).toBeVisible();
    await shoot(page, "desktop-palette");
    await page.keyboard.press("Escape");

    await page.locator('button[aria-label^="Phone sync"]').click();
    await expect(page.getByRole("dialog", { name: "Phone & sync" })).toBeVisible();
    await shoot(page, "desktop-sync");
    await page.keyboard.press("Escape");

    await desktopView(page, "Plan");
    await page.getByRole("textbox", { name: /^Add task for / }).first().fill("Review the launch checklist");
    await shoot(page, "desktop-plan-composer");

    await desktopView(page, "Quests");
    await page.getByRole("button", { name: /^Edit quest / }).first().click();
    await shoot(page, "desktop-quest-edit", { fullPage: true });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New Quest" }).click();
    await shoot(page, "desktop-quest-new");

    await desktopView(page, "Habits");
    await page.getByRole("button", { name: "Open habit: 15 minutes of vocabulary" }).click();
    await shoot(page, "desktop-habit-detail");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Edit habit 15 minutes of vocabulary" }).click();
    await shoot(page, "desktop-habit-edit");

    // Lists: name one, press Enter, and the caret is in its item field.
    await desktopView(page, "Lists");
    await page.getByRole("textbox", { name: "New List name" }).fill("Packing for the race weekend");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "New item" })).toBeFocused();
    for (const item of ["Running shoes", "Race bib and safety pins", "Energy gels"]) {
      await page.keyboard.type(item);
      await page.keyboard.press("Enter");
    }
    await page.getByRole("checkbox").first().click();
    await shoot(page, "desktop-lists-filled");

    await desktopView(page, "Review");
    await page.getByRole("button", { name: /^Session log/ }).click();
    await shoot(page, "desktop-review-log", { fullPage: true });
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await shoot(page, "desktop-review-month");
  });

  test("focus: ready, then running", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW));
    await desktopView(page, "Focus");
    await expect(page.getByTestId("focus-idle-clock")).toBeVisible();
    await shoot(page, "desktop-focus-ready");
  });

  test("focus: a session under way", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW), "t-sync");
    await desktopView(page, "Focus");
    await expect(page.getByTestId("focus-timer")).toBeVisible();
    await shoot(page, "desktop-focus-running");
  });

  test("first run: every view of an empty Hunt", async ({ page }) => {
    await openDesktop(page, null);
    await expect(page.getByText("A clean slate")).toBeVisible();
    await desktopViews(page, "desktop-empty", ["Home", "Plan", "Quests", "Habits", "Lists", "Review"]);
  });
});

test.describe("laptop 1280x720", () => {
  test.use({ ...DESKTOP, viewport: { width: 1280, height: 720 } });

  test("the views whose layout changes at this width", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW));
    for (const view of ["Home", "Plan", "Review"]) {
      await desktopView(page, view);
      await shoot(page, `laptop-${file(view)}`);
    }
  });
});

test.describe("tablet 820", () => {
  test.use({ ...DESKTOP, viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("the top bar fits and the views stack", async ({ page }) => {
    await openDesktop(page, buildDemoData(NOW));
    for (const view of ["Home", "Plan", "Quests", "Habits", "Review"]) {
      await desktopView(page, view);
      await shoot(page, `tablet-${file(view)}`);
    }
  });
});

test.describe("phone 412", () => {
  test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "UTC", locale: "en-US" });

  const view = (page: Page, name: string) => expect(page.locator("body")).toHaveAttribute("data-view", name);

  test("every view with a week of data", async ({ page }) => {
    await openPhone(page, buildDemoData(NOW));
    await expect(page.getByText("Fix offline sync for shared budgets").first()).toBeVisible();
    await shoot(page, "phone-today");
    await page.getByRole("button", { name: /^Timeline/ }).click();
    await shoot(page, "phone-timeline");

    await page.locator("#nav-plan").click();
    await view(page, "plan");
    await shoot(page, "phone-plan");
    await page.locator("#nav-quests").click();
    await view(page, "quests");
    await shoot(page, "phone-quests", { fullPage: true });
    await page.locator("#nav-track").click();
    await view(page, "habits");
    await shoot(page, "phone-habits");
    await page.getByRole("button", { name: "Lists", exact: true }).click();
    await view(page, "lists");
    await shoot(page, "phone-lists");
    await page.locator("#reviewBtn").click();
    await view(page, "telemetry");
    await shoot(page, "phone-review", { fullPage: true });
  });

  test("sheets", async ({ page }) => {
    await openPhone(page, buildDemoData(NOW));
    await page.locator("#fabBtn").click();
    await shoot(page, "phone-sheet-new-task");
    await page.reload();

    await page.getByRole("button", { name: "Edit Task Design the onboarding screens" }).click();
    await shoot(page, "phone-sheet-task");
    await page.reload();

    await page.locator("#syncChipBtn").click();
    await shoot(page, "phone-sheet-sync");
  });

  test("focus", async ({ page }) => {
    await openPhone(page, buildDemoData(NOW));
    await page.getByRole("button", { name: /^Start focus on Design the onboarding screens/ }).first().click();
    await view(page, "focus");
    await shoot(page, "phone-focus");
  });

  test("first run", async ({ page }) => {
    await openPhone(page, null);
    await expect(page.getByText("A clean slate")).toBeVisible();
    await shoot(page, "phone-empty-today");
    for (const [nav, name] of [["#nav-plan", "plan"], ["#nav-quests", "quests"], ["#nav-track", "habits"], ["#reviewBtn", "telemetry"]] as const) {
      await page.locator(nav).click();
      await view(page, name);
      await shoot(page, `phone-empty-${name === "telemetry" ? "review" : name}`);
    }
  });
});
