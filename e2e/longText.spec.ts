import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildDemoData, type DemoData } from "../scripts/screenshots/demoData";
import { NOW, desktopView, openDesktop, openPhone } from "../scripts/screenshots/harness";

/**
 * Long descriptions, with real layout: a card shows a short preview, "Show more"
 * appears only where text is cut off and opens all of it in place, and a notes
 * field is as tall as its text up to a cap. jsdom cannot see any of this.
 */
const LONG =
  "Zebra: my back hurts after long coding days and the physio said ten minutes every morning beats one long session a week.\n\n" +
  "Routine:\n- Cat-cow, 10 slow reps\n- Hip flexor stretch, 60 seconds each side\n- Dead hang, 2 x 30 seconds\n\n" +
  "Skip the bar when travelling and do a doorway stretch instead. Stop if anything pinches. https://example.com/" +
  "a-very-long-link-without-a-break".repeat(4);
const SHORT = "Zebra, short.";

/** Every other Habit, Task and Quest gets the long text; the rest get a short one. */
function data(): DemoData {
  const d = buildDemoData(NOW);
  const text = (i: number) => (i % 2 === 0 ? LONG : SHORT);
  return {
    ...d,
    habits: d.habits.map((h, i) => ({ ...h, notes: text(i) })),
    tasks: d.tasks.map((t) => (t.status === "queued" && !t.habitId ? { ...t, notes: LONG } : t)),
    quests: d.quests.map((q, i) => ({ ...q, description: text(i) })),
  };
}

const shownAndFull = (text: Locator) => text.evaluate((el) => ({ shown: el.clientHeight, full: el.scrollHeight }));

/** In the current view: short texts have no button; the first long one opens in place and closes again. */
async function checkLongText(page: Page, scope: Locator, minTarget: number, hasShort: boolean): Promise<void> {
  const more = scope.getByRole("button", { name: /^Show more/ });
  await expect(more.first()).toBeVisible();
  if (hasShort) {
    const shorts = scope.getByText(SHORT, { exact: true });
    await expect(shorts.first()).toBeVisible();
    await expect(shorts.first().locator("xpath=..").getByRole("button")).toHaveCount(0);
  }

  const button = more.first();
  const id = await button.getAttribute("aria-controls");
  const text = page.locator(`[id="${id}"]`);
  const closed = await shownAndFull(text);
  expect(closed.full).toBeGreaterThan(closed.shown * 2);
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(minTarget);

  await button.click();
  const less = page.locator(`button[aria-controls="${id}"]`);
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => { const s = await shownAndFull(text); return s.full - s.shown; }).toBeLessThanOrEqual(1);
  // The list is drawn as a list: "- Hip" starts a line of its own.
  expect(await text.evaluate((el) => (el as HTMLElement).innerText)).toContain("\n- Hip flexor");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await less.click();
  await expect.poll(async () => (await shownAndFull(text)).shown).toBe(closed.shown);
}

test.describe("desktop long descriptions", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const [name, hasShort] of [["Home", false], ["Plan", false], ["Quests", true], ["Habits", true]] as const) {
    test(`${name}: a cut-off description opens where it stands`, async ({ page }) => {
      await openDesktop(page, data());
      await desktopView(page, name);
      await checkLongText(page, page.locator("main"), 32, hasShort);
    });
  }

  test("Home: a task row previews exactly one line, and its notes field fits the text", async ({ page }) => {
    await openDesktop(page, data());
    const row = page.getByTestId("task-row").filter({ hasText: "Design the onboarding screens" });
    const preview = row.getByText(/^Zebra/);
    const { shown, line } = await preview.evaluate((el) => ({ shown: el.clientHeight, line: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(shown).toBeLessThanOrEqual(Math.ceil(line));

    await row.locator('[data-task-title="true"]').click();
    const field = page.getByRole("textbox", { name: /^Notes for Design the onboarding/ });
    await expect(field).toBeVisible();
    const f = await shownAndFull(field);
    expect(f.full - f.shown).toBeLessThanOrEqual(1);

    await field.fill("line\n".repeat(200));
    expect((await field.boundingBox())!.height).toBeLessThanOrEqual(900 * 0.4 + 1);
    await field.fill("");
    expect((await field.boundingBox())!.height).toBeGreaterThan(55); // still two lines when empty
  });
});

test.describe("desktop long descriptions on a touch tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  test("Habits: the button is a full touch target", async ({ page }) => {
    await openDesktop(page, data());
    await desktopView(page, "Habits");
    await checkLongText(page, page.locator("main"), 44, true);
  });
});

test.describe("phone long descriptions", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const [view, hasShort] of [["command", false], ["quests", true], ["habits", true]] as const) {
    test(`${view}: a cut-off description opens where it stands`, async ({ page }) => {
      await openPhone(page, data());
      await page.evaluate((v) => (window as unknown as { switchView: (v: string) => void }).switchView(v), view);
      await checkLongText(page, page.locator("#mainContainer"), 44, hasShort);
    });
  }

  test("an opened description stays open when the screen is redrawn", async ({ page }) => {
    await openPhone(page, data());
    await page.evaluate(() => (window as unknown as { switchView: (v: string) => void }).switchView("habits"));
    await page.getByRole("button", { name: /^Show more/ }).first().click();
    await page.evaluate(() => (window as unknown as { renderApp: () => void }).renderApp());
    await expect(page.getByRole("button", { name: /^Show less/ })).toHaveCount(1);
  });

  test("the Task sheet's notes field fits the text", async ({ page }) => {
    await openPhone(page, data());
    await page.locator("#mainContainer .spotlight-title").click();
    const field = page.locator("#sheetContainer").getByRole("textbox", { name: "Notes" });
    await expect(field).toBeVisible();
    const f = await shownAndFull(field);
    // Taller than its old three lines: the whole text, or the 40% cap.
    expect(f.full - f.shown <= 1 || f.shown >= 844 * 0.4 - 4).toBe(true);
  });
});
