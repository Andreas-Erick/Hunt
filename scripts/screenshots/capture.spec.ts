import path from "path";
import { expect, test } from "@playwright/test";
import { buildDemoData } from "./demoData";
import { NOW, desktopView, openDesktop, openPhone, shooter } from "./harness";

/**
 * Regenerates docs/screenshots/*.png (the README images) from the current build with
 * made-up demo data: `npm run screenshots`. The browser clock is frozen at 15:20 UTC today
 * so the timeline, streaks and Review windows look the same on every run. One image per
 * screen and state, for reviewing a UI change, comes from `npm run screenshots:states`.
 */

// HUNT_SHOTS_LOOK=neon|dawn|journal captures that look (Ember otherwise, ADR-0005); HUNT_SHOTS_OUT writes elsewhere
// (e.g. a scratch folder for review) instead of overwriting the README images.
const OUT = process.env.HUNT_SHOTS_OUT ?? path.resolve(__dirname, "..", "..", "docs", "screenshots");
const shoot = shooter(OUT);

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, timezoneId: "UTC", locale: "en-US" });

  test("home, habits, review", async ({ page }) => {
    const data = buildDemoData(NOW);
    await openDesktop(page, data);
    await expect(page.getByText("Fix offline sync for shared budgets").first()).toBeVisible();
    await shoot(page, "desktop-home");
    await desktopView(page, "Habits");
    await expect(page.getByText("15 minutes of vocabulary").first()).toBeVisible();
    await shoot(page, "desktop-habits");
    await desktopView(page, "Review");
    await expect(page.locator('button[aria-haspopup="listbox"][aria-label^="Filter review scope"]')).toBeVisible();
    await shoot(page, "desktop-review");
  });

  test("focus", async ({ page }) => {
    const data = buildDemoData(NOW);
    await openDesktop(page, data, "t-sync");
    await desktopView(page, "Focus");
    await expect(page.getByTestId("focus-timer")).toBeVisible();
    await shoot(page, "desktop-focus");
  });
});

// ---------------------------------------------------------------------------
// Phone app
// ---------------------------------------------------------------------------

test.describe("phone", () => {
  test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, timezoneId: "UTC", locale: "en-US" });

  test("today, habits, review", async ({ page }) => {
    await openPhone(page, buildDemoData(NOW));
    await expect(page.getByText("Fix offline sync for shared budgets").first()).toBeVisible();
    await shoot(page, "mobile-today");
    await page.locator("#nav-track").click();
    await expect(page.locator("body")).toHaveAttribute("data-view", "habits");
    await shoot(page, "mobile-habits");
    await page.locator("#reviewBtn").click();
    await expect(page.locator("body")).toHaveAttribute("data-view", "telemetry");
    await shoot(page, "mobile-review");
  });
});
