import { test, expect } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/shell.feature.

const TITLED_PAGES = [
  { path: "/home", title: "Home" },
  { path: "/tasks", title: "Tasks" },
  { path: "/meals", title: "Meals" },
  { path: "/finance", title: "Finance" },
  { path: "/settings", title: "Settings" },
];

test.describe("App shell", () => {
  test("the menu's header line meets every page's header line", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    for (const path of ["/calendar", ...TITLED_PAGES.map((p) => p.path)]) {
      await page.goto(path);
      const pageHeader = page.getByTestId("page-header");
      await expect(pageHeader).toBeVisible();
      const menu = (await page.getByTestId("sidebar-header").boundingBox())!;
      const header = (await pageHeader.boundingBox())!;
      expect(
        Math.abs(menu.y + menu.height - (header.y + header.height)),
        `header line on ${path}`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test("every page has one title, named as in the menu", async ({ page }) => {
    await signUpAndOnboard(page);
    for (const { path, title } of TITLED_PAGES) {
      await page.goto(path);
      const titles = page.getByRole("heading", { level: 1 });
      await expect(titles).toHaveCount(1);
      await expect(titles).toHaveText(title);
    }
    // The calendar's one title is the date it shows.
    await page.goto("/calendar");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("pressing the family's avatars opens Settings", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");

    // The test user is "Test User", so their avatar reads "TU".
    await page.locator("aside").getByText("TU", { exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(
      page.locator("aside").getByRole("link", { name: "Settings" }),
    ).toHaveClass(/text-primary/);
  });

  test("on a phone the avatars and the gear are one way into Settings", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUpAndOnboard(page);
    await page.goto("/tasks");

    const link = page.getByRole("link", { name: "Settings" });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.locator("header").getByText("TU", { exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });
});
