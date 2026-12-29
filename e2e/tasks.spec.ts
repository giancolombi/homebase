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

// Who finished a task, and when.

/** Who is signed in, for talking to the server directly. */
async function session(page: Page) {
  const me = await page.evaluate(() => {
    const store = JSON.parse(
      localStorage.getItem("homebase-family-data")!,
    ).state;
    return {
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: store.familyId as string,
      memberId: store.currentUserId as string,
    };
  });
  return { ...me, headers: { Authorization: `Bearer ${me.token}` } };
}

type Me = Awaited<ReturnType<typeof session>>;

interface ServerTask {
  id: string;
  title: string;
  status: string;
  completedAt: string | null;
  completedBy: string | null;
}

const tasksOf = async (page: Page, me: Me) =>
  (await (
    await page.request.get(`/api/tasks?familyId=${me.familyId}`, {
      headers: me.headers,
    })
  ).json()) as ServerTask[];

const putTask = (page: Page, me: Me, id: string, data: object) =>
  page.request.put(`/api/tasks/${id}`, {
    headers: me.headers,
    data: { familyId: me.familyId, ...data },
  });

const postTask = (page: Page, me: Me, data: object) =>
  page.request.post("/api/tasks", {
    headers: me.headers,
    data: { familyId: me.familyId, ...data },
  });

/** Tick or untick the only task on the page and wait for the server. */
async function tick(page: Page) {
  await Promise.all([
    page.waitForResponse(
      (r) => isTaskRequest(r.url()) && r.request().method() === "PUT" && r.ok(),
    ),
    page.getByRole("checkbox").click(),
  ]);
}

test.describe("Who finished a task", () => {
  test("finishing a task records who and when", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await page.goto("/tasks");
    await addTask(page, "Book the plumber");
    const doneBy = page.getByTestId("task-done-by");
    await expect(doneBy).toHaveCount(0);

    const before = Date.now();
    await tick(page);
    await expect(doneBy).toHaveText("Done by you today");

    const [kept] = await tasksOf(page, me);
    expect(kept).toMatchObject({ status: "done", completedBy: me.memberId });
    const at = new Date(kept.completedAt!).getTime();
    expect(at).toBeGreaterThan(before - 60_000);
    expect(at).toBeLessThan(Date.now() + 60_000);

    await reloadTasks(page);
    await expect(doneBy).toHaveText("Done by you today");

    // On a narrow phone the line stays on the screen.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.addStyleTag({
      content: "*{font-family:Verdana,sans-serif !important}",
    });
    const box = (await doneBy.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Other changes keep who and when; a browser cannot set them.
    expect(
      (await putTask(page, me, kept.id, { title: "Book a plumber" })).ok(),
    ).toBe(true);
    expect((await putTask(page, me, kept.id, { status: "done" })).ok()).toBe(
      true,
    );
    expect(
      (
        await putTask(page, me, kept.id, {
          completedAt: "2020-01-01T00:00:00Z",
          completedBy: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
        })
      ).ok(),
    ).toBe(true);
    const [after] = await tasksOf(page, me);
    expect(after).toMatchObject({
      title: "Book a plumber",
      completedAt: kept.completedAt,
      completedBy: me.memberId,
    });

    await tick(page);
    await expect(doneBy).toHaveCount(0);
    const [reopened] = await tasksOf(page, me);
    expect(reopened).toMatchObject({
      status: "todo",
      completedAt: null,
      completedBy: null,
    });
  });

  test("a task added already done is stamped too", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    expect(
      (
        await postTask(page, me, { title: "Order nappies", status: "done" })
      ).status(),
    ).toBe(201);
    expect(
      (await postTask(page, me, { title: "Call the school" })).status(),
    ).toBe(201);
    const kept = await tasksOf(page, me);
    const byTitle = (title: string) => kept.find((t) => t.title === title)!;
    expect(byTitle("Order nappies").completedBy).toBe(me.memberId);
    expect(byTitle("Order nappies").completedAt).not.toBeNull();
    expect(byTitle("Call the school")).toMatchObject({
      completedAt: null,
      completedBy: null,
    });

    await page.goto("/tasks");
    await reloadTasks(page);
    await expect(page.getByTestId("task-done-by")).toHaveText([
      "Done by you today",
    ]);
  });

  test("the weekly sync lists what was finished, under who finished it", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    expect(
      (await postTask(page, me, { title: "Call the school" })).status(),
    ).toBe(201);
    await page.goto("/tasks");
    await reloadTasks(page);
    await page.goto("/sync");
    await expect(page.getByTestId("sync-step-5")).toBeVisible();
    await expect(page.getByTestId("sync-tasks-finished")).toHaveCount(0);

    for (const title of ["Pay the water bill", "Book the plumber"])
      expect(
        (await postTask(page, me, { title, status: "done" })).status(),
      ).toBe(201);
    await page.goto("/tasks");
    await reloadTasks(page);
    await page.goto("/sync");
    const finished = page.getByTestId("sync-tasks-finished");
    await expect(finished).toContainText("Finished in the last 7 days");
    await expect(finished.getByRole("listitem")).toHaveCount(1);
    await expect(finished.getByRole("listitem")).toContainText("You");
    await expect(finished).toContainText("Pay the water bill");
    await expect(finished).toContainText("Book the plumber");
    await expect(finished).not.toContainText("Call the school");
    // Titles only: nothing is counted or scored.
    await expect(finished.getByRole("listitem")).not.toContainText(/\d/);
  });
});
