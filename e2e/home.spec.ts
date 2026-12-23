import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard, TEST_NAME } from "./helpers";

// Maps to scenarios in specs/features/home.feature

/** yyyy-MM-dd for today plus a number of days, on the browser's clock. */
function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const WIDE_FONT = "*{font-family:Verdana,sans-serif !important}";

const openFromMenu = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).click();

/** From the calendar: add an event for today and wait for the server. */
async function addEvent(
  page: Page,
  title: string,
  options?: { start?: string; end?: string; everyDay?: boolean },
) {
  await page.getByRole("button", { name: "Event", exact: true }).click();
  await page.getByPlaceholder("Event title").fill(title);
  if (options?.start && options?.end) {
    const inputs = page.getByRole("dialog").locator('input[type="time"]');
    await inputs.nth(0).fill(options.start);
    await inputs.nth(1).fill(options.end);
  }
  if (options?.everyDay) {
    await page.getByLabel("Repeats").click();
    await page.getByRole("option", { name: "Every day" }).click();
  }
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/calendar/events") &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Add Event" }).click(),
  ]);
  expect(created.ok()).toBe(true);
}

/** From Tasks: add a task and wait for the server. */
async function addTask(
  page: Page,
  title: string,
  deadline: string,
  assignTo?: string,
) {
  await page.getByRole("button", { name: "Task", exact: true }).click();
  await page.getByPlaceholder("Task title").fill(title);
  await page.locator('input[type="date"]').fill(deadline);
  if (assignTo) {
    await page.getByRole("dialog").getByLabel(assignTo).click();
  }
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/tasks") &&
        r.request().method() === "POST" &&
        r.ok(),
    ),
    page.getByRole("button", { name: "Add Task" }).click(),
  ]);
}

/** From Meals: save a recipe and plan it for tonight's dinner. */
async function planDinnerTonight(page: Page, recipe: string) {
  await page.getByRole("tab", { name: "Recipes" }).click();
  await page.getByRole("button", { name: "Add Recipe" }).click();
  await page.getByPlaceholder("Recipe name").fill(recipe);
  await page.getByPlaceholder("Amt").first().fill("500");
  await page.getByPlaceholder("Unit").first().fill("g");
  await page.getByPlaceholder("Ingredient").first().fill("beans");
  await page.getByRole("button", { name: "Save Recipe" }).click();
  await page.getByRole("tab", { name: "Weekly Plan" }).click();
  // The plan runs Monday to Sunday with three empty slots a day.
  const daysSinceMonday = (new Date().getDay() + 6) % 7;
  await page
    .locator("select")
    .nth(daysSinceMonday * 3 + 2)
    .selectOption({ label: recipe });
}

test.describe("Home", () => {
  test("Home is the first screen and the first entry in the menu", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.goto("/");
    await expect(page).toHaveURL(/\/home$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Home" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation").getByRole("link").first(),
    ).toHaveText("Home");
  });

  test("Today shows the event, the meal and the tasks with who has each", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Daycare pickup", { start: "17:00", end: "17:30" });
    await openFromMenu(page, "Tasks");
    await addTask(page, "Take out the bins", day(), TEST_NAME);
    await addTask(page, "Book the plumber", day());
    await openFromMenu(page, "Meals");
    await planDinnerTonight(page, "Bean tacos");

    await openFromMenu(page, "Home");
    const today = page.getByTestId("home-today");

    const event = today.getByRole("listitem").filter({
      hasText: "Daycare pickup",
    });
    await expect(event).toContainText("17:00–17:30");
    await expect(event).toContainText("You");

    await expect(
      today.getByRole("listitem").filter({ hasText: "Bean tacos" }),
    ).toContainText("Dinner");

    await expect(
      today.getByRole("listitem").filter({ hasText: "Take out the bins" }),
    ).toContainText("You");
    await expect(
      today.getByRole("listitem").filter({ hasText: "Book the plumber" }),
    ).toContainText("No one yet");
  });

  test("an overdue task stays under Today, and can be finished from Home", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openFromMenu(page, "Tasks");
    await addTask(page, "Renew passport", day(-1));

    await openFromMenu(page, "Home");
    const row = page
      .getByTestId("home-today")
      .getByRole("listitem")
      .filter({ hasText: "Renew passport" });
    await expect(row).toContainText("Overdue");

    const tick = row.getByRole("checkbox", { name: "Renew passport" });
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/tasks/") &&
          r.request().method() === "PUT" &&
          r.ok(),
      ),
      tick.click(),
    ]);
    // Crossed out and still in view, so a mistaken tick can be undone.
    await expect(tick).toBeChecked();
    await expect(row).toBeVisible();

    // The server has it: Tasks shows it finished after a fresh load.
    await page.evaluate(() => localStorage.removeItem("homebase-family-data"));
    await page.goto("/tasks");
    await expect(
      page.getByRole("checkbox", { checked: true }).first(),
    ).toBeVisible();
    await page.goto("/home");
    await expect(
      page.getByRole("heading", { level: 1, name: "Home" }),
    ).toBeVisible();
    await expect(page.getByText("Renew passport")).toHaveCount(0);
  });

  test("the week ahead lists a daily event on each of the next six days", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await openFromMenu(page, "Home");
    const week = page.getByTestId("home-week");
    await expect(week.getByText("Nothing planned")).toHaveCount(6);
    await expect(week.getByText("Tomorrow")).toBeVisible();

    await openFromMenu(page, "Calendar");
    await addEvent(page, "Morning walk", { everyDay: true });

    await openFromMenu(page, "Home");
    await expect(page.getByTestId("home-today")).toContainText("Morning walk");
    for (let offset = 1; offset <= 6; offset++) {
      await expect(page.getByTestId(`home-day-${day(offset)}`)).toContainText(
        "Morning walk",
      );
    }
    await expect(week.getByText("Nothing planned")).toHaveCount(0);
  });

  test("Home fits a phone, with five entries in the menu bar", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addEvent(
      page,
      "Take the baby to the health visitor and bring the red book and forms",
      { everyDay: true },
    );

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/home");
      await expect(page.getByTestId("home-today")).toContainText("red book");
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({ content: WIDE_FONT });

      const sideways = await page.evaluate(() => {
        const wide = (el: Element) => el.scrollWidth - el.clientWidth;
        return Math.max(
          wide(document.documentElement),
          ...Array.from(document.querySelectorAll("main, main *")).map(wide),
        );
      });
      expect(sideways, `sideways overflow at ${width}px`).toBeLessThanOrEqual(
        1,
      );

      const links = page.getByRole("navigation").getByRole("link");
      await expect(links).toHaveText([
        "Home",
        "Calendar",
        "Tasks",
        "Meals",
        "Finance",
      ]);
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });
});
