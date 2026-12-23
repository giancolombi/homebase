import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard, TEST_PASSWORD } from "./helpers";

// Maps to scenarios in specs/features/capture.feature

/** yyyy-MM-dd for today plus a number of days, on the browser's clock. */
function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
  await expect(page.getByLabel("Capture anything")).toBeVisible();
}

const panel = (page: Page) => page.getByTestId("home-capture");
const waiting = (page: Page) => panel(page).getByRole("listitem");
const tomorrow = (page: Page) => page.getByTestId(`home-day-${day(1)}`);

/** Type a line into the box and save it. */
async function capture(page: Page, text: string) {
  await page.getByLabel("Capture anything").fill(text);
  const [created] = await Promise.all([
    saved(page, "/api/captures", "POST"),
    panel(page).getByRole("button", { name: "Capture" }).click(),
  ]);
  expect(created.status()).toBe(201);
  await expect(page.getByLabel("Capture anything")).toHaveValue("");
}

/** Who is signed in, for talking to the server directly. */
const session = (page: Page) =>
  page.evaluate(() => {
    const store = JSON.parse(
      localStorage.getItem("homebase-family-data")!,
    ).state;
    return {
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: store.familyId as string,
    };
  });

/** The most any part of the page sticks out sideways, in pixels. */
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => {
    const wide = (el: Element) => el.scrollWidth - el.clientWidth;
    return Math.max(
      wide(document.documentElement),
      ...Array.from(document.querySelectorAll("main, main *")).map(wide),
    );
  });

test.describe("One-step capture", () => {
  test("a line is captured in one step and nothing is added until a yes", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(panel(page)).toContainText(
      "Nothing is added until one of you says yes.",
    );

    await page.getByLabel("Capture anything").fill("Dentist tomorrow 3pm");
    await expect(panel(page)).toContainText(
      "Looks like an event: Tomorrow · 15:00–16:00",
    );
    // Enter is enough: one step.
    const [created] = await Promise.all([
      saved(page, "/api/captures", "POST"),
      page.getByLabel("Capture anything").press("Enter"),
    ]);
    expect(created.status()).toBe(201);
    await expect(page.getByLabel("Capture anything")).toHaveValue("");

    await expect(panel(page)).toContainText("Waiting for a yes");
    await expect(waiting(page)).toHaveCount(1);
    await expect(waiting(page)).toContainText("Dentist");
    await expect(waiting(page)).toContainText("Event · Tomorrow · 15:00–16:00");
    await expect(waiting(page)).toContainText(
      "You wrote: “Dentist tomorrow 3pm”",
    );
    // Not on the calendar yet.
    await expect(tomorrow(page)).toContainText("Nothing planned");
  });

  test("approving an event adds it to the calendar and clears the line", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await capture(page, "Dentist tomorrow 3pm");

    const [closed, added] = await Promise.all([
      saved(page, "/close", "POST"),
      saved(page, "/api/calendar/events", "POST"),
      waiting(page).getByRole("button", { name: "Add to calendar" }).click(),
    ]);
    expect(closed.ok()).toBe(true);
    expect(added.ok()).toBe(true);
    await expect(
      page.getByText("Added to the calendar", { exact: true }).first(),
    ).toBeVisible();

    const row = tomorrow(page)
      .getByRole("listitem")
      .filter({ hasText: "Dentist" });
    await expect(row).toContainText("15:00");
    await expect(row).toContainText("You");
    await expect(waiting(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("home-today")).toBeVisible();
    await expect(row).toHaveCount(1);
    await expect(waiting(page)).toHaveCount(0);
  });

  test("a line with no time is a task, and cannot be an event", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await page.getByLabel("Capture anything").fill("Call the plumber tomorrow");
    await expect(panel(page)).toContainText("Looks like a task: Due tomorrow");
    await capture(page, "Call the plumber tomorrow");

    await expect(waiting(page)).toContainText("Call the plumber");
    await expect(waiting(page)).toContainText("Task · Due tomorrow");
    await expect(
      waiting(page).getByRole("radio", { name: "Event" }),
    ).toBeDisabled();
    await expect(waiting(page)).toContainText(
      "With no time in the words, it can only be a task.",
    );

    const [closed, added] = await Promise.all([
      saved(page, "/close", "POST"),
      saved(page, "/api/tasks", "POST"),
      waiting(page).getByRole("button", { name: "Add to tasks" }).click(),
    ]);
    expect(closed.ok()).toBe(true);
    expect(added.ok()).toBe(true);
    await expect(
      page.getByText("Added to tasks", { exact: true }).first(),
    ).toBeVisible();

    const row = tomorrow(page)
      .getByRole("listitem")
      .filter({ hasText: "Call the plumber" });
    await expect(row).toContainText("No one yet");
    await expect(waiting(page)).toHaveCount(0);
  });

  test("what a line is can be changed before approving it", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await capture(page, "Submit the form by tomorrow 5pm");

    // "by" reads as a deadline, so a task is proposed.
    await expect(waiting(page)).toContainText("Task · Due tomorrow");
    await expect(
      waiting(page).getByRole("button", { name: "Add to tasks" }),
    ).toBeVisible();

    await waiting(page).getByRole("radio", { name: "Event" }).click();
    await expect(waiting(page)).toContainText("Event · Tomorrow · 17:00–18:00");
    const [added] = await Promise.all([
      saved(page, "/api/calendar/events", "POST"),
      waiting(page).getByRole("button", { name: "Add to calendar" }).click(),
    ]);
    expect(added.ok()).toBe(true);
    await expect(
      tomorrow(page)
        .getByRole("listitem")
        .filter({ hasText: "Submit the form" }),
    ).toContainText("17:00");
  });

  test("dismissing a line asks first, and adds nothing", async ({ page }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await capture(page, "Dentist tomorrow 3pm");

    await waiting(page)
      .getByRole("button", { name: /^Dismiss/ })
      .click();
    const ask = page.getByRole("alertdialog", { name: "Dismiss this line?" });
    await expect(ask).toContainText("Dentist tomorrow 3pm");
    await ask.getByRole("button", { name: "Keep it" }).click();
    await expect(ask).toBeHidden();
    await expect(waiting(page)).toHaveCount(1);

    await waiting(page)
      .getByRole("button", { name: /^Dismiss/ })
      .click();
    const [closed] = await Promise.all([
      saved(page, "/close", "POST"),
      ask.getByRole("button", { name: "Dismiss", exact: true }).click(),
    ]);
    expect(closed.ok()).toBe(true);
    await expect(waiting(page)).toHaveCount(0);
    await expect(tomorrow(page)).toContainText("Nothing planned");

    await page.reload();
    await expect(page.getByTestId("home-today")).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
    await expect(tomorrow(page)).toContainText("Nothing planned");
  });

  test("the other adult approves what I captured", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });

    // Add Alex with an email and take the invite link from the response.
    const email = `capture-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    await page.goto("/settings");
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByPlaceholder("Enter name").fill("Alex Rivera");
    await page.getByLabel(/Adult \(invite them after adding\)/).check();
    await page.getByPlaceholder("email@example.com").fill(email);
    await Promise.all([
      saved(page, "/api/family/members", "POST"),
      page.getByRole("button", { name: "Add Member" }).last().click(),
    ]);
    const [sent] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/invite/send")),
      page.getByRole("button", { name: "Send Invite" }).click(),
    ]);
    expect(sent.ok()).toBe(true);
    const link = new URL(
      ((await sent.json()) as { inviteUrl: string }).inviteUrl,
    );
    await page.keyboard.press("Escape");

    await openHome(page);
    await capture(page, "Nursery visit tomorrow 10am");

    // Alex joins on their own device and finds the line waiting.
    const context = await browser.newContext();
    const alex = await context.newPage();
    await alex.goto(link.pathname + link.search);
    await alex.getByLabel("Password").fill(TEST_PASSWORD);
    await alex.getByRole("button", { name: "Accept & Join Family" }).click();
    await expect(alex).toHaveURL(/\/home/, { timeout: 15_000 });
    await expect(waiting(alex)).toContainText("Nursery visit");
    await expect(waiting(alex)).toContainText(
      "Sam wrote: “Nursery visit tomorrow 10am”",
    );

    const [added] = await Promise.all([
      saved(alex, "/api/calendar/events", "POST"),
      waiting(alex).getByRole("button", { name: "Add to calendar" }).click(),
    ]);
    expect(added.ok()).toBe(true);
    await expect(waiting(alex)).toHaveCount(0);
    // It is on the calendar for the one who wrote it.
    const theirs = tomorrow(alex)
      .getByRole("listitem")
      .filter({ hasText: "Nursery visit" });
    await expect(theirs).toContainText("10:00");
    await expect(theirs).toContainText("Sam");
    await context.close();

    await page.reload();
    await expect(page.getByTestId("home-today")).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
    await expect(
      tomorrow(page).getByRole("listitem").filter({ hasText: "Nursery visit" }),
    ).toContainText("10:00");
  });

  test("a line someone else already dealt with is not added twice", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await capture(page, "Dentist tomorrow 3pm");
    await expect(waiting(page)).toHaveCount(1);

    // As if the other adult said yes on their own phone a moment ago.
    const me = await session(page);
    const asMe = { Authorization: `Bearer ${me.token}` };
    const list = await (
      await page.request.get(`/api/captures?familyId=${me.familyId}`, {
        headers: asMe,
      })
    ).json();
    const elsewhere = await page.request.post(
      `/api/captures/${list.captures[0].id}/close`,
      {
        headers: asMe,
        data: { familyId: me.familyId, outcome: "dismissed" },
      },
    );
    expect(elsewhere.ok()).toBe(true);

    const [refused] = await Promise.all([
      saved(page, "/close", "POST"),
      waiting(page).getByRole("button", { name: "Add to calendar" }).click(),
    ]);
    expect(refused.status()).toBe(404);
    await expect(
      page.getByText("Someone has already dealt with this one").first(),
    ).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
    await expect(tomorrow(page)).toContainText("Nothing planned");
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const mine = await session(page);
    const asMe = { Authorization: `Bearer ${mine.token}` };
    const post = (data: object) =>
      page.request.post("/api/captures", { headers: asMe, data });

    expect((await post({ familyId: mine.familyId, text: "  " })).status()).toBe(
      400,
    );
    expect(
      (await post({ familyId: mine.familyId, text: "x".repeat(201) })).status(),
    ).toBe(400);
    const made = await post({ familyId: mine.familyId, text: "Buy nappies" });
    expect(made.status()).toBe(201);
    const { id } = await made.json();

    const close = (who: Page, headers: Record<string, string>, data: object) =>
      who.request.post(`/api/captures/${id}/close`, { headers, data });
    expect(
      (await close(page, asMe, { familyId: mine.familyId })).status(),
    ).toBe(400);
    expect(
      (
        await close(page, asMe, {
          familyId: mine.familyId,
          outcome: "approved",
        })
      ).status(),
    ).toBe(400);

    const read = `/api/captures?familyId=${mine.familyId}`;
    expect((await page.request.get(read)).status()).toBe(401);

    // Someone signed in to a different family.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const theirs = await session(other);
    const asOther = { Authorization: `Bearer ${theirs.token}` };
    expect((await other.request.get(read, { headers: asOther })).status()).toBe(
      403,
    );
    expect(
      (
        await close(other, asOther, {
          familyId: mine.familyId,
          outcome: "dismissed",
        })
      ).status(),
    ).toBe(403);
    // With their own family they get nowhere near my line.
    expect(
      (
        await close(other, asOther, {
          familyId: theirs.familyId,
          outcome: "dismissed",
        })
      ).status(),
    ).toBe(404);
    await context.close();

    const open = await (await page.request.get(read, { headers: asMe })).json();
    expect(open.captures).toHaveLength(1);
    expect(open.captures[0]).toMatchObject({ id, text: "Buy nappies" });

    // One yes closes it; a second is refused.
    const yes = {
      familyId: mine.familyId,
      outcome: "approved",
      became: "task",
    };
    expect((await close(page, asMe, yes)).status()).toBe(200);
    expect((await close(page, asMe, yes)).status()).toBe(404);
    const after = await (
      await page.request.get(read, { headers: asMe })
    ).json();
    expect(after.captures).toHaveLength(0);
  });

  test("capture fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await capture(
      page,
      "Take the baby to the health visitor tomorrow 9.30am and bring the red book and every one of the forms",
    );
    await capture(page, "Buy nappies and wipes");

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/home");
      await expect(waiting(page)).toHaveCount(2);
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      for (const button of await panel(page).locator("button:visible").all()) {
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });
});
