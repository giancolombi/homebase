import { test, expect, type Page } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/tasks.feature.

/** A request about one task: /api/tasks/<id>. */
const isTaskRequest = (url: string) => /\/api\/tasks\/[^/?]+/.test(url);

/** Add a task and wait until the server has it. */
async function addTask(page: Page, title: string, deadline?: string) {
  await page.getByRole("button", { name: "Task", exact: true }).click();
  await page.getByPlaceholder("Task title").fill(title);
  if (deadline) await page.locator('input[type="date"]').fill(deadline);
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

/** Reload and wait for the server's task list, not the browser's copy. */
async function reloadTasks(page: Page) {
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/tasks?") &&
        r.request().method() === "GET" &&
        r.ok(),
    ),
    page.reload(),
  ]);
}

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

  test("edit a task and keep the change after a reload", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");
    await addTask(page, "Pay rent", "2030-03-05");
    await expect(page.getByText("Tue, Mar 5", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Edit Pay rent" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Task" });
    await expect(dialog.getByPlaceholder("Task title")).toHaveValue("Pay rent");
    await expect(dialog.locator('input[type="date"]')).toHaveValue(
      "2030-03-05",
    );

    await dialog.getByPlaceholder("Task title").fill("Pay the rent");
    await dialog.locator('input[type="date"]').fill("");
    const [saved] = await Promise.all([
      page.waitForResponse(
        (r) => isTaskRequest(r.url()) && r.request().method() === "PUT",
      ),
      dialog.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    expect(saved.ok()).toBe(true);
    expect(await saved.json()).toMatchObject({
      title: "Pay the rent",
      deadline: null,
    });

    const showsTheEdit = async () => {
      await expect(
        page.getByText("Pay the rent", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Pay rent", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Tue, Mar 5", { exact: true })).toHaveCount(
        0,
      );
    };
    await showsTheEdit();
    await reloadTasks(page);
    await showsTheEdit();
  });

  test("delete a task only after confirming", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");
    await addTask(page, "Old chore");

    await page.getByRole("button", { name: "Edit Old chore" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Task" });
    await dialog.getByRole("button", { name: "Delete Task" }).click();
    const confirm = page.getByRole("alertdialog", {
      name: "Delete this task?",
    });
    await expect(confirm).toContainText('"Old chore" will be removed');
    await expect(confirm).toContainText("cannot be undone");

    // Backing out keeps the task.
    await confirm.getByRole("button", { name: "Keep Task" }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText("Old chore", { exact: true })).toBeVisible();

    await dialog.getByRole("button", { name: "Delete Task" }).click();
    const [removed] = await Promise.all([
      page.waitForResponse(
        (r) => isTaskRequest(r.url()) && r.request().method() === "DELETE",
      ),
      confirm.getByRole("button", { name: "Delete Task" }).click(),
    ]);
    expect(removed.ok()).toBe(true);

    const empty = page.getByText("No tasks yet. Add your first task!");
    await expect(empty).toBeVisible();
    await reloadTasks(page);
    await expect(empty).toBeVisible();
    await expect(page.getByText("Old chore", { exact: true })).toHaveCount(0);
  });

  // Regression: a failed save only wrote a console warning, so the screen
  // showed a change that was gone after a reload.
  test("a change that cannot be saved says so", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");
    await addTask(page, "Water plants");

    await page.route(
      (url) => isTaskRequest(url.toString()),
      (route) =>
        route.request().method() === "PUT" ? route.abort() : route.continue(),
    );
    await page.getByRole("checkbox").first().click();

    await expect(page.getByText("Not saved").first()).toBeVisible();
    await expect(page.getByText(/gone after a reload/).first()).toBeVisible();
  });

  test("default categories are seeded after onboarding", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/tasks");

    // Default categories live inside the "Add Category" Popover. Open it.
    await page.getByRole("button", { name: /Add Category/ }).click();

    // "Home" is also an entry in the menu, so look inside the popover.
    const popover = page.getByRole("dialog");
    for (const cat of ["Home", "School", "Work", "Health", "Errands"]) {
      await expect(popover.getByText(cat, { exact: true })).toBeVisible();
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
