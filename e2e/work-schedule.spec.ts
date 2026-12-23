import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/work-schedule.feature

/** A day counted from today on the browser's clock. */
function dayAt(offset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d;
}

/** yyyy-MM-dd for today plus a number of days. */
function day(offset = 0): string {
  const d = dayAt(offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const todayName = () =>
  dayAt().toLocaleDateString("en-US", { weekday: "long" });

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
}

async function openWorkHours(page: Page) {
  await openHome(page);
  await page.getByRole("link", { name: "Edit work hours" }).click();
  await expect(page.getByRole("heading", { name: "Work hours" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "One-off changes" }),
  ).toBeVisible();
}

/** From the calendar: add an event for today and wait for the server. */
async function addEvent(page: Page, title: string, start: string, end: string) {
  await page.getByRole("button", { name: "Event", exact: true }).click();
  await page.getByPlaceholder("Event title").fill(title);
  const inputs = page.getByRole("dialog").locator('input[type="time"]');
  await inputs.nth(0).fill(start);
  await inputs.nth(1).fill(end);
  const [created] = await Promise.all([
    saved(page, "/api/calendar/events", "POST"),
    page.getByRole("button", { name: "Add Event" }).click(),
  ]);
  expect(created.ok()).toBe(true);
}

/** Fill the open "Add a work change" dialog and save it. */
async function addChange(
  page: Page,
  change: {
    type: string;
    startTime: string;
    endTime: string;
    startDay?: string;
    endDay?: string;
    who?: string;
  },
) {
  const dialog = page.getByRole("dialog", { name: "Add a work change" });
  await expect(dialog).toBeVisible();
  if (change.who) {
    await dialog.getByLabel("Who").click();
    await page.getByRole("option", { name: change.who }).click();
  }
  await dialog.getByRole("radio", { name: change.type }).click();
  if (change.startDay)
    await dialog.getByLabel("Start day").fill(change.startDay);
  await dialog.getByLabel("Start time").fill(change.startTime);
  if (change.endDay) await dialog.getByLabel("End day").fill(change.endDay);
  await dialog.getByLabel("End time").fill(change.endTime);
  const [created] = await Promise.all([
    saved(page, "/api/work/exceptions", "POST"),
    dialog.getByRole("button", { name: "Add change" }).click(),
  ]);
  expect(created.status()).toBe(201);
  await expect(dialog).toBeHidden();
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

test.describe("Work schedule", () => {
  test("a usual week is saved, kept after a reload, and shown on Home", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openWorkHours(page);

    const mine = page.getByRole("region", { name: "Your usual week" });
    const today = todayName();
    await expect(mine.getByText("Not working")).toHaveCount(7);

    await mine.getByRole("checkbox", { name: `${today}: works` }).click();
    await mine.getByLabel(`${today} start`).fill("08:30");
    await mine.getByLabel(`${today} end`).fill("16:30");
    const [put] = await Promise.all([
      saved(page, "/api/work/hours/", "PUT"),
      mine.getByRole("button", { name: "Save hours" }).click(),
    ]);
    expect(put.ok()).toBe(true);
    await expect(
      page.getByText("Work hours saved", { exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(
      mine.getByRole("checkbox", { name: `${today}: works` }),
    ).toBeChecked();
    await expect(mine.getByLabel(`${today} start`)).toHaveValue("08:30");
    await expect(mine.getByLabel(`${today} end`)).toHaveValue("16:30");
    await expect(mine.getByText("Not working")).toHaveCount(6);

    await page.getByRole("link", { name: "Back to Home" }).click();
    const work = page
      .getByTestId("home-today")
      .getByRole("listitem")
      .filter({ hasText: "Usual hours" });
    await expect(work).toContainText("08:30–16:30");
    await expect(work).toContainText("You");
  });

  test("a day that ends before it starts cannot be saved", async ({ page }) => {
    await signUpAndOnboard(page);
    await openWorkHours(page);

    const mine = page.getByRole("region", { name: "Your usual week" });
    await mine.getByRole("checkbox", { name: "Monday: works" }).click();
    await mine.getByLabel("Monday start").fill("18:00");
    await mine.getByLabel("Monday end").fill("09:00");

    await expect(mine.getByRole("alert")).toHaveText(
      "Monday must end after it starts.",
    );
    await expect(
      mine.getByRole("button", { name: "Save hours" }),
    ).toBeDisabled();
  });

  test("a one-off change is added from Home in one step, then removed", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(page.getByTestId("home-today")).toContainText(
      "No work hours for today.",
    );

    await page.getByRole("button", { name: "Work change" }).click();
    // Only who, a type and the times: no title, notes or people to invite.
    const dialog = page.getByRole("dialog", { name: "Add a work change" });
    await expect(
      dialog.locator('input:not([type="date"]):not([type="time"])'),
    ).toHaveCount(0);
    await expect(dialog.locator("textarea")).toHaveCount(0);
    await addChange(page, {
      type: "Late",
      startTime: "17:00",
      endTime: "20:00",
    });

    const row = page
      .getByTestId("home-today")
      .getByRole("listitem")
      .filter({ hasText: "Late 17:00–20:00" });
    await expect(row).toContainText("You");

    await page.getByRole("link", { name: "Edit work hours" }).click();
    const changes = page.getByRole("region", { name: "One-off changes" });
    await expect(changes.getByRole("listitem")).toHaveCount(1);
    await expect(changes.getByRole("listitem")).toContainText("You · Late");

    await changes.getByRole("button", { name: /^Remove Late/ }).click();
    const [removed] = await Promise.all([
      saved(page, "/api/work/exceptions/", "DELETE"),
      page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Remove", exact: true })
        .click(),
    ]);
    expect(removed.ok()).toBe(true);
    await expect(changes).toContainText("Nothing coming up.");

    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(page.getByTestId("home-today")).toContainText(
      "No work hours for today.",
    );
  });

  test("a change over several days shows on each day of the week ahead", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);

    await page.getByRole("button", { name: "Work change" }).click();
    await addChange(page, {
      type: "Travel",
      startDay: day(1),
      startTime: "06:00",
      endDay: day(3),
      endTime: "19:00",
    });

    await expect(page.getByTestId(`home-day-${day(1)}`)).toContainText(
      "Travel from 06:00",
    );
    await expect(page.getByTestId(`home-day-${day(2)}`)).toContainText(
      "Travel all day",
    );
    await expect(page.getByTestId(`home-day-${day(3)}`)).toContainText(
      "Travel until 19:00",
    );
    await expect(page.getByTestId(`home-day-${day(4)}`)).not.toContainText(
      "Travel",
    );
    await expect(page.getByTestId("home-today")).not.toContainText("Travel");
  });

  test("an event that clashes with a work change is flagged, and only that one", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Daycare pickup", "17:30", "18:00");
    await addEvent(page, "Morning walk", "07:00", "07:30");
    await openHome(page);

    const today = page.getByTestId("home-today");
    const pickup = today
      .getByRole("listitem")
      .filter({ hasText: "Daycare pickup" });
    await expect(pickup).toBeVisible();
    await expect(today).not.toContainText("Clashes with work");

    await page.getByRole("button", { name: "Work change" }).click();
    await addChange(page, {
      type: "Late",
      startTime: "17:00",
      endTime: "20:00",
    });

    await expect(pickup).toContainText("Clashes with work: Late 17:00–20:00");
    await expect(
      today.getByRole("listitem").filter({ hasText: "Morning walk" }),
    ).not.toContainText("Clashes");
  });

  test("confirming the next two weeks is kept", async ({ page }) => {
    await signUpAndOnboard(page);
    await openWorkHours(page);

    const mine = page.getByRole("region", { name: "Your usual week" });
    await expect(mine).toContainText("Not confirmed yet.");

    const [confirmed] = await Promise.all([
      saved(page, "/api/work/confirm", "POST"),
      mine.getByRole("button", { name: "Confirm the next two weeks" }).click(),
    ]);
    expect(confirmed.ok()).toBe(true);

    const through = dayAt(13).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    await expect(mine).toContainText(`Confirmed through ${through}.`);

    await page.reload();
    await expect(mine).toContainText(`Confirmed through ${through}.`);
  });

  test("one adult can enter the other adult's work", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/settings");
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByPlaceholder("Enter name").fill("Alex");
    await page.getByLabel(/Adult \(invite them after adding\)/).check();
    const [added] = await Promise.all([
      saved(page, "/api/family/members", "POST"),
      page.getByRole("button", { name: "Add Member" }).last().click(),
    ]);
    expect(added.ok()).toBe(true);

    await openWorkHours(page);
    const theirs = page.getByRole("region", { name: "Alex's usual week" });
    const today = todayName();
    await theirs.getByRole("checkbox", { name: `${today}: works` }).click();
    const [put] = await Promise.all([
      saved(page, "/api/work/hours/", "PUT"),
      theirs.getByRole("button", { name: "Save hours" }).click(),
    ]);
    expect(put.ok()).toBe(true);

    await page
      .getByRole("region", { name: "One-off changes" })
      .getByRole("button", { name: "Add a change" })
      .click();
    await addChange(page, {
      who: "Alex",
      type: "On call",
      startTime: "18:00",
      endTime: "22:00",
    });

    await page.getByRole("link", { name: "Back to Home" }).click();
    const row = page
      .getByTestId("home-today")
      .getByRole("listitem")
      .filter({ hasText: "On call 18:00–22:00" });
    await expect(row).toContainText("09:00–17:00");
    await expect(row).toContainText("Alex");
    await expect(row).not.toContainText("You");
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const mine = await page.evaluate(() => {
      const store = JSON.parse(
        localStorage.getItem("homebase-family-data")!,
      ).state;
      return {
        token: localStorage.getItem("homebase-auth-token")!,
        familyId: store.familyId as string,
        memberId: store.currentUserId as string,
      };
    });
    const asMe = { Authorization: `Bearer ${mine.token}` };
    const change = {
      familyId: mine.familyId,
      memberId: mine.memberId,
      kind: "late",
      startDate: day(),
      startTime: "17:00",
      endDate: day(),
      endTime: "20:00",
    };
    const post = (data: object) =>
      page.request.post("/api/work/exceptions", { headers: asMe, data });

    expect((await post({ ...change, endTime: "16:00" })).status()).toBe(400);
    expect((await post({ ...change, kind: "meeting" })).status()).toBe(400);
    expect(
      (
        await post({
          ...change,
          memberId: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
        })
      ).status(),
    ).toBe(400);
    expect((await post(change)).status()).toBe(201);

    const read = `/api/work?familyId=${mine.familyId}`;
    expect((await page.request.get(read)).status()).toBe(401);

    // Someone signed in to a different family.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const otherToken = await other.evaluate(
      () => localStorage.getItem("homebase-auth-token")!,
    );
    const asOther = { Authorization: `Bearer ${otherToken}` };
    expect((await other.request.get(read, { headers: asOther })).status()).toBe(
      403,
    );
    expect(
      (
        await other.request.post("/api/work/exceptions", {
          headers: asOther,
          data: change,
        })
      ).status(),
    ).toBe(403);
    await context.close();

    const kept = await (await page.request.get(read, { headers: asMe })).json();
    expect(kept.exceptions).toHaveLength(1);
  });

  test("Work hours and the quick-add dialog fit a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    await openWorkHours(page);
    const mine = page.getByRole("region", { name: "Your usual week" });
    for (const name of ["Monday", "Wednesday", "Saturday"]) {
      await mine.getByRole("checkbox", { name: `${name}: works` }).click();
    }
    await page.getByRole("button", { name: "Add a change" }).click();
    await addChange(page, {
      type: "Travel",
      startDay: day(1),
      startTime: "06:00",
      endDay: day(3),
      endTime: "19:00",
    });

    // A wide font stands in for machines whose fonts run wider than ours.
    await page.addStyleTag({
      content: "*{font-family:Verdana,sans-serif !important}",
    });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(mine.getByLabel("Saturday end")).toBeVisible();
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);

      await page.getByRole("button", { name: "Add a change" }).click();
      const dialog = page.getByRole("dialog", { name: "Add a work change" });
      await expect(dialog).toBeVisible();
      // The dialog slides in: measure it once it has come to rest.
      await expect
        .poll(async () => (await dialog.boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      const box = (await dialog.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      // No field inside it is cut off either.
      for (const field of await dialog.locator("input, button").all()) {
        expect(
          await field.evaluate((el) => el.scrollWidth - el.clientWidth),
          `a clipped field in the dialog at ${width}px`,
        ).toBeLessThanOrEqual(1);
      }
      for (const radio of await dialog.getByRole("radio").all()) {
        expect((await radio.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });
});
