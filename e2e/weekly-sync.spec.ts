import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/weekly-sync.feature

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** yyyy-MM-dd for today plus a number of days, on the browser's clock. */
function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return ymd(d);
}

/** The Monday of this week, plus a number of weeks. */
function monday(weeks = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + weeks * 7);
  return ymd(d);
}

/** "Thu, Dec 24", as the page writes days. */
const shortDay = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
}

/** From anywhere: Home, then the weekly sync. */
async function openSync(page: Page) {
  await openHome(page);
  await page.getByTestId("home-sync").click();
  await expect(
    page.getByRole("heading", { name: "Weekly sync" }),
  ).toBeVisible();
  await expect(page.getByTestId("sync-status")).toBeVisible();
}

const step = (page: Page, number: number) =>
  page.getByTestId(`sync-step-${number}`);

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

/** A one-off change to my work, saved straight to the server. */
async function addWorkChange(
  page: Page,
  me: Me,
  kind: string,
  from: [string, string],
  to: [string, string],
) {
  const r = await page.request.post("/api/work/exceptions", {
    headers: me.headers,
    data: {
      familyId: me.familyId,
      memberId: me.memberId,
      kind,
      startDate: from[0],
      startTime: from[1],
      endDate: to[0],
      endTime: to[1],
    },
  });
  expect(r.status()).toBe(201);
}

/** An area, saved straight to the server. */
async function addArea(
  page: Page,
  me: Me,
  name: string,
  ownerId: string | null,
) {
  const r = await page.request.post("/api/areas", {
    headers: me.headers,
    data: {
      familyId: me.familyId,
      name,
      ownerId,
      standard: "",
      helper: "",
      coverId: null,
      coverNote: "",
    },
  });
  expect(r.status()).toBe(201);
}

const markWeek = (page: Page, me: Me, week: string, notes: string) =>
  page.request.put(`/api/weekly-sync/${week}`, {
    headers: me.headers,
    data: { familyId: me.familyId, notes },
  });

/** In step 4: type a line, save it, and say yes to it. */
async function captureAndApprove(page: Page, text: string, button: string) {
  const box = step(page, 4).getByLabel("Capture anything");
  await box.fill(text);
  await Promise.all([saved(page, "/api/captures", "POST"), box.press("Enter")]);
  await expect(box).toHaveValue("");
  await Promise.all([
    saved(page, "/close", "POST"),
    step(page, 4).getByRole("button", { name: button }).click(),
  ]);
  await expect(step(page, 4).getByRole("listitem")).toHaveCount(0);
}

/** The most any part of the page sticks out sideways, in pixels. */
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => {
    const wide = (el: Element) => el.scrollWidth - el.clientWidth;
    return Math.max(
      wide(document.documentElement),
      ...Array.from(document.querySelectorAll("main, main *")).map(wide),
    );
  });

test.describe("Weekly sync", () => {
  test("Home points to the sync, and every step is filled in", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    const card = page.getByTestId("home-sync");
    await expect(card).toContainText("Weekly sync");
    await expect(card).toContainText("Not done yet this week");
    await expect(card).toContainText("Start");

    await card.click();
    await expect(page).toHaveURL(/\/sync$/);
    await expect(page.getByTestId("sync-status")).toContainText(
      "Not done yet this week.",
    );

    const titles = [
      "1. Looking back: who did what",
      "2. Work: the next two weeks",
      "3. The next 7 days",
      "4. Anything to add",
      "5. Tasks",
      "6. Dinners",
      "7. Who owns what",
      "8. Wrap up",
    ];
    for (const [i, title] of titles.entries()) {
      await expect(
        step(page, i + 1).getByRole("heading", { name: title }),
      ).toBeVisible();
    }

    const mine = step(page, 2).getByRole("group", { name: "Your work" });
    await expect(mine).toContainText("No changes in the next two weeks.");
    await expect(
      mine.getByRole("button", { name: "Confirm my next two weeks" }),
    ).toBeVisible();
    await expect(step(page, 3)).toContainText(
      "Nothing on the calendar. No clashes and no gaps in cover.",
    );
    await expect(step(page, 4).getByLabel("Capture anything")).toBeVisible();
    await expect(step(page, 5)).toContainText(
      "Nothing is late, and every task has someone.",
    );
    await expect(step(page, 6)).toContainText(
      "Dinner is planned for 0 of the next 7 days.",
    );
    await expect(step(page, 6)).toContainText("Not yet:");
    await expect(step(page, 7)).toContainText("No areas yet.");
    await expect(
      step(page, 7).getByRole("link", { name: "Set up areas" }),
    ).toBeVisible();
    await expect(
      step(page, 8).getByRole("button", { name: "Mark this week's sync done" }),
    ).toBeVisible();

    // Back goes to Home.
    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(page.getByTestId("home-today")).toBeVisible();
  });

  test("work for the next two weeks is confirmed during the sync", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openSync(page);
    const mine = step(page, 2).getByRole("group", { name: "Your work" });

    const [confirmed] = await Promise.all([
      saved(page, "/api/work/confirm", "POST"),
      mine.getByRole("button", { name: "Confirm my next two weeks" }).click(),
    ]);
    expect(confirmed.ok()).toBe(true);
    const through = `Confirmed through ${shortDay(day(13))}`;
    await expect(mine).toContainText(through);
    await expect(
      mine.getByRole("button", { name: "Confirm my next two weeks" }),
    ).toHaveCount(0);

    // The work hours page agrees.
    await step(page, 2).getByRole("link", { name: "Edit work hours" }).click();
    await expect(page.getByText(`${through}.`)).toBeVisible();
  });

  test("work changes, clashes and gaps in cover are listed", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await addWorkChange(page, me, "late", [day(1), "17:00"], [day(1), "20:00"]);
    await addWorkChange(
      page,
      me,
      "travel",
      [day(3), "06:00"],
      [day(4), "19:00"],
    );
    await addArea(page, me, "Bills", me.memberId);
    await openSync(page);

    const mine = step(page, 2).getByRole("group", { name: "Your work" });
    await expect(mine).toContainText(
      `Late · ${shortDay(day(1))} · 17:00–20:00`,
    );
    await expect(mine).toContainText(
      `Travel · ${shortDay(day(3))} 06:00 – ${shortDay(day(4))} 19:00`,
    );

    await expect(step(page, 3)).toContainText("Nothing on the calendar.");
    await captureAndApprove(page, "Swim class tomorrow 6pm", "Add to calendar");

    await expect(step(page, 3)).toContainText("1 event on the calendar.");
    const clash = step(page, 3)
      .getByRole("listitem")
      .filter({ hasText: "Swim class" });
    await expect(clash).toContainText(shortDay(day(1)));
    await expect(clash).toContainText(
      "Clashes with your work: Late 17:00–20:00",
    );
    const gaps = step(page, 3)
      .getByRole("listitem")
      .filter({ hasText: "Bills" });
    await expect(gaps).toHaveCount(2);
    await expect(gaps.first()).toContainText(shortDay(day(3)));
    await expect(gaps.first()).toContainText(
      "No one covers this. You are away.",
    );
    await expect(gaps.last()).toContainText(shortDay(day(4)));
  });

  test("late tasks and tasks with no one are listed", async ({ page }) => {
    await signUpAndOnboard(page);

    // A task that was due yesterday, added on the Tasks page.
    await page.getByRole("link", { name: "Tasks", exact: true }).click();
    await page.getByRole("button", { name: "Task", exact: true }).click();
    await page.getByPlaceholder("Task title").fill("Renew the car insurance");
    await page.locator('input[type="date"]').fill(day(-1));
    await Promise.all([
      saved(page, "/api/tasks", "POST"),
      page.getByRole("button", { name: "Add Task" }).click(),
    ]);

    await openSync(page);
    // And one with no one, added from the sync itself.
    await captureAndApprove(page, "Call the plumber", "Add to tasks");

    const late = step(page, 5).getByRole("listitem").filter({
      hasText: "Renew the car insurance",
    });
    // A late task with no one is listed once, under late.
    await expect(step(page, 5)).toContainText("Late (1)");
    await expect(late).toContainText(
      `Was due ${shortDay(day(-1))} · No one yet`,
    );
    await expect(step(page, 5)).toContainText("No one yet (1)");
    await expect(
      step(page, 5)
        .getByRole("listitem")
        .filter({ hasText: "Call the plumber" }),
    ).toContainText("No date");
    await expect(
      step(page, 5).getByRole("link", { name: "Open tasks" }),
    ).toBeVisible();
  });

  test("dinners and areas show what is missing", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await addArea(page, me, "Laundry", null);
    await openSync(page);

    await expect(step(page, 6)).toContainText(
      "Dinner is planned for 0 of the next 7 days.",
    );
    await expect(
      step(page, 6).getByRole("link", { name: "Plan meals" }),
    ).toBeVisible();

    await expect(step(page, 7)).toContainText("No owner: Laundry");
    await expect(step(page, 7)).toContainText("No written standard: Laundry");
    await expect(step(page, 7)).toContainText("No cover: Laundry");
    await step(page, 7).getByRole("link", { name: "Edit areas" }).click();
    await expect(
      page.getByRole("heading", { name: "Who owns what" }),
    ).toBeVisible();
  });

  test("the sync is marked done with a note for next time", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openSync(page);
    const notes = page.getByLabel("Anything to pick up next time (optional)");

    await notes.fill("Book the plumber");
    const [done] = await Promise.all([
      saved(page, "/api/weekly-sync/", "PUT"),
      page.getByRole("button", { name: "Mark this week's sync done" }).click(),
    ]);
    expect(done.ok()).toBe(true);
    expect(new URL(done.url()).pathname).toBe(`/api/weekly-sync/${monday()}`);
    await expect(
      page.getByText("Weekly sync done", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByTestId("sync-status")).toContainText(
      `Done this week, on ${shortDay(day())}, by you.`,
    );
    await expect(
      page.getByRole("button", { name: "Mark this week's sync done" }),
    ).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("sync-status")).toContainText(
      "Done this week",
    );
    await expect(notes).toHaveValue("Book the plumber");

    await notes.fill("Book the plumber. Ask about January.");
    const [again] = await Promise.all([
      saved(page, "/api/weekly-sync/", "PUT"),
      page.getByRole("button", { name: "Save notes" }).click(),
    ]);
    expect(again.ok()).toBe(true);
    await expect(
      page.getByText("Notes saved", { exact: true }).first(),
    ).toBeVisible();

    await page.getByRole("link", { name: "Back to Home" }).click();
    const card = page.getByTestId("home-sync");
    await expect(card).toContainText("Done this week");
    await expect(card).toContainText("Open");
  });

  test("last time's note is waiting at the next sync", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    expect(
      (await markWeek(page, me, monday(-1), "Ask Grandma about January")).ok(),
    ).toBe(true);

    await openSync(page);
    const status = page.getByTestId("sync-status");
    await expect(status).toContainText("Not done yet this week.");
    await expect(status).toContainText(
      `From last time, week of ${shortDay(monday(-1))}`,
    );
    await expect(status).toContainText("Ask Grandma about January");
    // Last week's note is not this week's.
    await expect(
      page.getByLabel("Anything to pick up next time (optional)"),
    ).toHaveValue("");
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const read = `/api/weekly-sync?familyId=${me.familyId}`;

    // A week is named by its Monday.
    const wednesday = new Date(`${monday()}T12:00:00`);
    wednesday.setDate(wednesday.getDate() + 2);
    expect((await markWeek(page, me, ymd(wednesday), "")).status()).toBe(400);
    expect((await markWeek(page, me, "next-week", "")).status()).toBe(400);
    expect(
      (await markWeek(page, me, monday(), "x".repeat(1001))).status(),
    ).toBe(400);

    expect((await page.request.get(read)).status()).toBe(401);
    expect(
      (
        await page.request.put(`/api/weekly-sync/${monday()}`, {
          data: { familyId: me.familyId, notes: "" },
        })
      ).status(),
    ).toBe(401);

    const first = await markWeek(page, me, monday(), "First note");
    expect(first.status()).toBe(200);
    const one = await first.json();
    expect(one).toMatchObject({
      weekStart: monday(),
      notes: "First note",
      doneBy: me.memberId,
    });
    expect((await markWeek(page, me, monday(-1), "Older")).status()).toBe(200);

    // Saving again changes the note, not who marked it done or when.
    const second = await (
      await markWeek(page, me, monday(), "Second note")
    ).json();
    expect(second.notes).toBe("Second note");
    expect(second.doneAt).toBe(one.doneAt);
    expect(second.doneBy).toBe(me.memberId);

    // Someone signed in to a different family.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const them = await session(other);
    expect(
      (await other.request.get(read, { headers: them.headers })).status(),
    ).toBe(403);
    expect(
      (
        await other.request.put(`/api/weekly-sync/${monday()}`, {
          headers: them.headers,
          data: { familyId: me.familyId, notes: "Not yours" },
        })
      ).status(),
    ).toBe(403);
    const theirs = await (
      await other.request.get(`/api/weekly-sync?familyId=${them.familyId}`, {
        headers: them.headers,
      })
    ).json();
    expect(theirs.syncs).toHaveLength(0);
    await context.close();

    const mine = await (
      await page.request.get(read, { headers: me.headers })
    ).json();
    expect(
      mine.syncs.map((s: { weekStart: string; notes: string }) => [
        s.weekStart,
        s.notes,
      ]),
    ).toEqual([
      [monday(), "Second note"],
      [monday(-1), "Older"],
    ]);
  });

  test("the weekly sync fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await markWeek(
      page,
      me,
      monday(-1),
      "Ask Grandma about the two months she is away next year, and who covers Mondays and the sleepover while she is gone",
    );
    await addWorkChange(page, me, "late", [day(1), "17:00"], [day(1), "20:00"]);
    await addWorkChange(
      page,
      me,
      "travel",
      [day(3), "06:00"],
      [day(5), "19:00"],
    );
    await addArea(
      page,
      me,
      "Paperwork, insurance, bills and the accountant's folder",
      me.memberId,
    );
    await addArea(page, me, "Garden, bins, gutters and the car", null);
    await openSync(page);
    await captureAndApprove(
      page,
      "Take the baby to the health visitor tomorrow 6pm with the red book",
      "Add to calendar",
    );
    await captureAndApprove(
      page,
      "Find every one of the forms the nursery asked for and send them back",
      "Add to tasks",
    );

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/sync");
      await expect(page.getByTestId("sync-status")).toContainText(
        "From last time",
      );
      await expect(step(page, 3).getByRole("listitem").first()).toBeVisible();
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      for (const button of await page.locator("main button:visible").all()) {
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });
});
