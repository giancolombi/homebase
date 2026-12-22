import { test, expect } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/tasks.feature.

test.describe("Tasks", () => {
  test("create a task and see it in the list", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");

    // The "Task" button (with Plus icon) opens AddTaskDialog. Use exact match
    // so we don't also match the "Add Task" submit button inside the dialog.
    await page.getByRole("button", { name: "Task", exact: true }).click();

    await page.getByPlaceholder("Task title").fill("Pay rent");
    await page.getByRole("button", { name: "Add Task" }).click();

    await expect(page.getByText("Pay rent")).toBeVisible();
  });

  // Regression: after a reload deadlines came back as timestamps, were
  // printed raw, and a task due today counted as overdue.
  test("a task due today is not overdue, before and after a reload", async ({
    page,
  }) => {
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return d;
    };
    const two = (n: number) => String(n).padStart(2, "0");
    const iso = (d: Date) =>
      `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    const label = (d: Date) =>
      d.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });

    await signUpAndOnboard(page);
    await page.goto("/tasks");
    for (const [title, due] of [
      ["Due today", day(0)],
      ["Was due yesterday", day(-1)],
    ] as const) {
      await page.getByRole("button", { name: "Task", exact: true }).click();
      await page.getByPlaceholder("Task title").fill(title);
      await page.locator('input[type="date"]').fill(iso(due));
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

    const datesReadRight = async () => {
      await expect(
        page.getByText(label(day(0)), { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(`Overdue · ${label(day(-1))}`, { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/Overdue/)).toHaveCount(1);
    };
    await datesReadRight();
    await page.reload();
    await datesReadRight();
  });

  test("default categories are seeded after onboarding", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");

    // Default categories live inside the "Add Category" Popover. Open it.
    await page.getByRole("button", { name: /Add Category/ }).click();

    for (const cat of ["Home", "School", "Work", "Health", "Errands"]) {
      await expect(page.getByText(cat, { exact: true })).toBeVisible();
    }
  });

  test("empty tasks list shows the empty state", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");
    await expect(
      page.getByText("No tasks yet. Add your first task!"),
    ).toBeVisible();
  });
});
