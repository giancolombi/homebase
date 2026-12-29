import { test, expect } from "@playwright/test";
import { labelsOutsideTheirControl, signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/meals.feature.

test.describe("Meals", () => {
  // Regression: "Weekly Plan" spilled out of its tab on a 320px phone.
  test("tab labels stay inside their tabs on a small phone", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/meals");
      await expect(
        page.getByRole("tab", { name: "Weekly Plan" }),
      ).toBeVisible();
      expect(
        await labelsOutsideTheirControl(page.getByRole("tab")),
        `tabs at ${width}px`,
      ).toEqual([]);
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(fits, `no sideways scroll at ${width}px`).toBe(true);
    }
  });

  test("add a recipe and see it in the Recipes tab", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");

    await page.getByRole("tab", { name: "Recipes" }).click();
    await page.getByRole("button", { name: "Add Recipe" }).click();

    await page.getByPlaceholder("Recipe name").fill("Pasta Bolognese");
    // Add an ingredient — the dialog auto-renders one empty row.
    await page.getByPlaceholder("Amt").first().fill("200");
    await page.getByPlaceholder("Unit").first().fill("g");
    await page.getByPlaceholder("Ingredient").first().fill("spaghetti");

    await page.getByRole("button", { name: "Save Recipe" }).click();

    await expect(page.getByText("Pasta Bolognese")).toBeVisible();
  });

  test("place a recipe on the weekly plan and generate the shopping list", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");

    // Add a recipe first.
    await page.getByRole("tab", { name: "Recipes" }).click();
    await page.getByRole("button", { name: "Add Recipe" }).click();
    await page.getByPlaceholder("Recipe name").fill("Tacos");
    await page.getByPlaceholder("Amt").first().fill("500");
    await page.getByPlaceholder("Unit").first().fill("g");
    await page.getByPlaceholder("Ingredient").first().fill("ground beef");
    await page.getByRole("button", { name: "Save Recipe" }).click();

    // Back to weekly plan; assign the recipe to the first available slot.
    await page.getByRole("tab", { name: "Weekly Plan" }).click();

    // The first "+ Add recipe" <select> in the day grid.
    const firstSlot = page.locator("select").first();
    await firstSlot.selectOption({ label: "Tacos" });

    // The selected recipe title now renders in that slot. The same string
    // also appears as an <option> in every other meal slot's <select>, so
    // anchor on the <span> that displays the assigned recipe.
    await expect(page.locator("span", { hasText: "Tacos" })).toBeVisible();

    // Generate shopping list — "List" button on the Weekly Plan toolbar.
    await page.getByRole("button", { name: /List/ }).first().click();

    await page.getByRole("tab", { name: "Shopping" }).click();
    await expect(page.getByText("ground beef")).toBeVisible();
  });

  // Regression: the server sent plan dates as timestamps, so after a reload
  // no planned meal matched its day: the week looked empty, and generating
  // the shopping list replaced it with nothing.
  test("the weekly plan and the shopping list survive a reload", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");

    await page.getByRole("tab", { name: "Recipes" }).click();
    await page.getByRole("button", { name: "Add Recipe" }).click();
    await page.getByPlaceholder("Recipe name").fill("Tacos");
    await page.getByPlaceholder("Amt").first().fill("500");
    await page.getByPlaceholder("Unit").first().fill("g");
    await page.getByPlaceholder("Ingredient").first().fill("ground beef");
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/meals/recipes") &&
          r.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Save Recipe" }).click(),
    ]);

    await page.getByRole("tab", { name: "Weekly Plan" }).click();
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/meals/plan") &&
          r.request().method() === "POST" &&
          r.ok(),
      ),
      page.locator("select").first().selectOption({ label: "Tacos" }),
    ]);

    await page.reload();
    await expect(page.locator("span", { hasText: "Tacos" })).toBeVisible();

    await page.getByRole("button", { name: /List/ }).first().click();
    await page.getByRole("tab", { name: "Shopping" }).click();
    await expect(page.getByText("ground beef")).toBeVisible();

    // A week with no meals does not wipe the list.
    await page.getByRole("tab", { name: "Weekly Plan" }).click();
    await page.getByRole("button", { name: "Next Week" }).click();
    await page.getByRole("button", { name: /List/ }).first().click();
    await expect(page.getByText("Nothing to add").first()).toBeVisible();
    await page.getByRole("tab", { name: "Shopping" }).click();
    await expect(page.getByText("ground beef")).toBeVisible();
  });

  // Regression: making the list again unticked everything already bought.
  test("making the list again keeps what is already ticked", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");

    const saved = (path: string, method: string) =>
      page.waitForResponse(
        (r) =>
          r.url().includes(path) && r.request().method() === method && r.ok(),
      );
    const makeList = async () => {
      await page.getByRole("tab", { name: "Weekly Plan" }).click();
      await Promise.all([
        saved("/api/meals/shopping", "PUT"),
        page.getByRole("button", { name: /List/ }).first().click(),
      ]);
      await page.getByRole("tab", { name: "Shopping" }).click();
    };

    await page.getByRole("tab", { name: "Recipes" }).click();
    await page.getByRole("button", { name: "Add Recipe" }).click();
    await page.getByPlaceholder("Recipe name").fill("Tacos");
    await page.getByPlaceholder("Amt").first().fill("500");
    await page.getByPlaceholder("Unit").first().fill("g");
    await page.getByPlaceholder("Ingredient").first().fill("ground beef");
    await Promise.all([
      saved("/api/meals/recipes", "POST"),
      page.getByRole("button", { name: "Save Recipe" }).click(),
    ]);
    await page.getByRole("tab", { name: "Weekly Plan" }).click();
    await Promise.all([
      saved("/api/meals/plan", "POST"),
      page.locator("select").first().selectOption({ label: "Tacos" }),
    ]);

    await makeList();
    await expect(page.getByText("ground beef")).toBeVisible();
    const tick = page.getByRole("checkbox");
    await expect(tick).not.toBeChecked();
    await Promise.all([saved("/api/meals/shopping/", "PATCH"), tick.click()]);
    await expect(tick).toBeChecked();

    await makeList();
    await expect(page.getByText("ground beef")).toBeVisible();
    await expect(tick).toBeChecked();

    // The server has it too, not only this browser.
    await Promise.all([saved("/api/meals/shopping?", "GET"), page.reload()]);
    await page.getByRole("tab", { name: "Shopping" }).click();
    await expect(page.getByText("ground beef")).toBeVisible();
    await expect(tick).toBeChecked();
  });

  test("empty Recipes tab shows the empty state", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");
    await page.getByRole("tab", { name: "Recipes" }).click();
    await expect(
      page.getByText("No recipes yet. Add your first recipe!"),
    ).toBeVisible();
  });
});
