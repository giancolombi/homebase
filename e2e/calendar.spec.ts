import { test, expect, type Page } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/calendar.feature.

/** A request about one event: /api/calendar/events/<id>. */
const isEventRequest = (url: string) =>
  /\/api\/calendar\/events\/[^/?]+/.test(url);

/** Add an event for today and wait until the server has it. Without times
 *  it is 09:00–10:00, the dialog's default. */
async function addEvent(
  page: Page,
  title: string,
  times?: { start: string; end: string },
) {
  await page.getByRole("button", { name: "Event", exact: true }).click();
  await page.getByPlaceholder("Event title").fill(title);
  if (times) {
    const inputs = page.getByRole("dialog").locator('input[type="time"]');
    await inputs.nth(0).fill(times.start);
    await inputs.nth(1).fill(times.end);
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

/** Add a child to the family in Settings and wait until the server has it. */
async function addChild(page: Page, name: string) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Enter name").fill(name);
  await page.getByLabel(/Child \(managed account\)/).check();
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/family/members") &&
        r.request().method() === "POST" &&
        r.ok(),
    ),
    page.getByRole("button", { name: "Add Member" }).last().click(),
  ]);
}

/** Reload as a fresh device: wipe the browser's copy of the family (keep the
 *  sign-in), so only what the server has comes back. */
async function reloadFromServer(page: Page) {
  await page.evaluate(() => localStorage.removeItem("homebase-family-data"));
  await page.reload();
}

test.describe("Calendar", () => {
  test("create a timed event and see it on the day view", async ({ page }) => {
    await signUpAndOnboard(page);

    // Open the AddEventDialog from the header.
    await page.getByRole("button", { name: /Event/ }).click();

    // Fill the dialog. Use the placeholder selector to avoid the
    // "Add Event" button (same text). Title field has placeholder "Event title".
    await page.getByPlaceholder("Event title").fill("Coffee with Alex");
    // Default date = today (preselected). Times default to 09:00 / 10:00 in
    // the dialog. Just save.
    await page.getByRole("button", { name: "Add Event" }).click();

    // Event chip renders on the day view.
    await expect(page.getByText("Coffee with Alex")).toBeVisible();
  });

  test("week view toggles 7 days", async ({ page }) => {
    await signUpAndOnboard(page);

    await page.getByRole("button", { name: "Week" }).click();

    // Week view shows date range like "Mon X – Sun Y"
    await expect(page.locator("text=/–/")).toBeVisible();
  });

  test("navigate forward by day", async ({ page }) => {
    await signUpAndOnboard(page);

    // Initial label: "Today"
    await expect(page.getByText("Today")).toBeVisible();

    await page.getByRole("button", { name: "Next day" }).click();

    // "Today" tag goes away when not viewing today.
    await expect(page.getByText("Today", { exact: true })).toHaveCount(0);
  });

  // Regression: events used to live only in this browser's localStorage —
  // invisible to other family members and lost on storage clear.
  test("created events sync to the server and survive local storage loss", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.getByRole("button", { name: /Event/ }).click();
    await page.getByPlaceholder("Event title").fill("Synced Dinner");
    const createRequest = page.waitForResponse(
      (r) =>
        r.url().includes("/api/calendar/events") &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Add Event" }).click();
    await expect(page.getByText("Synced Dinner")).toBeVisible();
    expect((await createRequest).ok()).toBeTruthy();

    // Simulate a fresh device: wipe the persisted store (keep the auth
    // token) and reload — the event must come back from the server.
    await page.evaluate(() => localStorage.removeItem("homebase-family-data"));
    await page.reload();
    await expect(page.getByText("Synced Dinner")).toBeVisible({
      timeout: 10_000,
    });
  });

  test("edit an event and keep the change after a reload", async ({ page }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Dentist");

    await page.getByRole("button", { name: /Dentist/ }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Event" });
    await expect(dialog.getByPlaceholder("Event title")).toHaveValue("Dentist");
    const times = dialog.locator('input[type="time"]');
    await expect(times.nth(0)).toHaveValue("09:00");
    await expect(times.nth(1)).toHaveValue("10:00");

    await dialog.getByPlaceholder("Event title").fill("Dentist check-up");
    await times.nth(0).fill("14:00");
    await times.nth(1).fill("15:30");
    const [saved] = await Promise.all([
      page.waitForResponse(
        (r) => isEventRequest(r.url()) && r.request().method() === "PUT",
      ),
      dialog.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    expect(saved.ok()).toBe(true);

    const showsTheEdit = async () => {
      await expect(
        page.getByText("Dentist check-up", { exact: true }),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.getByText("14:00–15:30", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Dentist", { exact: true })).toHaveCount(0);
    };
    await showsTheEdit();
    await reloadFromServer(page);
    await showsTheEdit();

    // The week view opens the same editor.
    await page.getByRole("button", { name: "Week" }).click();
    await page.getByRole("button", { name: /Dentist check-up/ }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Edit Event" })
        .getByPlaceholder("Event title"),
    ).toHaveValue("Dentist check-up");
  });

  test("move an event to another family member", async ({ page }) => {
    await signUpAndOnboard(page);
    await addChild(page, "Sam");

    await page.goto("/calendar");
    await addEvent(page, "Swim class");
    await page.getByRole("button", { name: /Swim class/ }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Event" });
    // The first select in the dialog is "Assign to".
    const assignee = dialog.getByRole("combobox").first();
    await expect(assignee).not.toHaveText("Sam");
    await assignee.click();
    await page.getByRole("option", { name: "Sam" }).click();
    const [saved] = await Promise.all([
      page.waitForResponse(
        (r) => isEventRequest(r.url()) && r.request().method() === "PUT",
      ),
      dialog.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    expect(saved.ok()).toBe(true);

    // The server refuses a person who is not in this family.
    const sent = saved.request();
    const refused = await page.request.put(saved.url(), {
      headers: { authorization: sent.headers()["authorization"] },
      data: {
        familyId: sent.postDataJSON().familyId,
        title: "Swim class",
        memberId: "00000000-0000-4000-8000-000000000000",
      },
    });
    expect(refused.status()).toBe(400);
    expect(await refused.json()).toEqual({
      error: "Member not found in family",
    });

    await reloadFromServer(page);
    await page.getByRole("button", { name: /Swim class/ }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Edit Event" })
        .getByRole("combobox")
        .first(),
    ).toHaveText("Sam");
  });

  test("delete an event only after confirming", async ({ page }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Old plan");
    // A different time: two events at the same time for one person overlap
    // in the day view.
    await addEvent(page, "Keeper", { start: "13:00", end: "14:00" });

    await page.getByRole("button", { name: /Old plan/ }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Event" });
    await dialog.getByRole("button", { name: "Delete Event" }).click();
    const confirm = page.getByRole("alertdialog", {
      name: "Delete this event?",
    });
    await expect(confirm).toContainText('"Old plan" will be removed');
    await expect(confirm).toContainText("cannot be undone");

    // Backing out keeps the event.
    await confirm.getByRole("button", { name: "Keep Event" }).click();
    await expect(confirm).toBeHidden();

    await dialog.getByRole("button", { name: "Delete Event" }).click();
    const [removed] = await Promise.all([
      page.waitForResponse(
        (r) => isEventRequest(r.url()) && r.request().method() === "DELETE",
      ),
      confirm.getByRole("button", { name: "Delete Event" }).click(),
    ]);
    expect(removed.ok()).toBe(true);
    await expect(page.getByRole("button", { name: /Old plan/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Keeper/ })).toBeVisible();

    // "Keeper" coming back proves the server's events have loaded before
    // the deleted one is checked for.
    await reloadFromServer(page);
    await expect(page.getByRole("button", { name: /Keeper/ })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("button", { name: /Old plan/ })).toHaveCount(0);
  });

  // Regression: the time column had no header row, so every label sat about
  // 50 minutes above its row and a 9:00 event looked like it started near 10.
  test("hour labels line up with each person's hours", async ({ page }) => {
    await signUpAndOnboard(page);
    await addChild(page, "Sam");
    await page.goto("/calendar");

    const label = page.getByTestId("hour-label-9");
    const linedUp = async () => {
      await expect(label).toBeVisible();
      const rows = page.getByTestId("day-slot-9");
      await expect(rows).toHaveCount(2);
      const labelBox = (await label.boundingBox())!;
      for (const row of await rows.all()) {
        const rowBox = (await row.boundingBox())!;
        expect(Math.abs(rowBox.y - labelBox.y)).toBeLessThanOrEqual(1);
      }
    };
    await linedUp();

    // An event at 9:00 starts level with the 9 o'clock label.
    await addEvent(page, "Standup");
    const standup = page.getByRole("button", { name: /Standup/ });
    await expect(standup).toBeVisible();
    const eventBox = (await standup.boundingBox())!;
    const labelBox = (await label.boundingBox())!;
    expect(Math.abs(eventBox.y - labelBox.y)).toBeLessThanOrEqual(1);

    // One person's all-day event keeps both people's rows level.
    await addEvent(page, "School closed", { start: "00:00", end: "23:59" });
    await expect(
      page.getByRole("button", { name: /School closed/ }),
    ).toBeVisible();
    await linedUp();
  });

  // Regression: two events at the same time for one person were drawn on
  // top of each other, so the one underneath could not be seen or pressed.
  test("events at the same time sit side by side", async ({ page }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Alpha");
    await addEvent(page, "Beta");

    const alpha = page.getByRole("button", { name: /Alpha/ });
    const beta = page.getByRole("button", { name: /Beta/ });
    await expect(alpha).toBeVisible();
    await expect(beta).toBeVisible();
    const a = (await alpha.boundingBox())!;
    const b = (await beta.boundingBox())!;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);

    // Both can be opened.
    for (const title of ["Alpha", "Beta"]) {
      await page.getByRole("button", { name: new RegExp(title) }).click();
      const dialog = page.getByRole("dialog", { name: "Edit Event" });
      await expect(dialog.getByPlaceholder("Event title")).toHaveValue(title);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  // Regression: a repeating event showed on its first day only.
  test("a weekly event shows on the same day every week", async ({ page }) => {
    await signUpAndOnboard(page);

    await page.getByRole("button", { name: "Event", exact: true }).click();
    await page.getByPlaceholder("Event title").fill("Cleaner");
    await page.getByLabel("Repeats").click();
    await page.getByRole("option", { name: "Every week" }).click();
    const [created] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/calendar/events") &&
          r.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Add Event" }).click(),
    ]);
    expect(created.ok()).toBe(true);

    const cleaner = page.getByRole("button", { name: /Cleaner/ });
    await expect(cleaner).toBeVisible();

    // Not tomorrow.
    const nextDay = page.getByRole("button", { name: "Next day" });
    await nextDay.click();
    await expect(page.getByText("Today", { exact: true })).toHaveCount(0);
    await expect(cleaner).toHaveCount(0);

    // A week on, same weekday: there again.
    for (let i = 0; i < 6; i++) await nextDay.click();
    await expect(cleaner).toBeVisible();

    // Opening it there edits the series, and says so.
    await cleaner.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Edit Event")).toBeVisible();
    await expect(
      dialog.getByText("Changes apply to every day it repeats."),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Delete Event" }).click();
    await expect(
      page.getByText("Every day it repeats will be removed"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Event" }).click();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // The week view lists it once in that week.
    await page.getByRole("button", { name: "Week" }).click();
    await expect(cleaner).toHaveCount(1);

    // A device loading fresh from the server still has it five weeks on,
    // in a week that starts after the event's own date.
    await reloadFromServer(page);
    await page.getByRole("button", { name: "Week" }).click();
    const nextWeek = page.getByRole("button", { name: "Next week" });
    for (let i = 0; i < 5; i++) await nextWeek.click();
    await expect(cleaner).toHaveCount(1);

    // Asked for a later week on its own, the server still returns it. An
    // event older than the app's first load window depends on this.
    const titles = await page.evaluate(async () => {
      const token = localStorage.getItem("homebase-auth-token");
      const familyId = JSON.parse(
        localStorage.getItem("homebase-family-data") ?? "{}",
      ).state?.familyId;
      const day = (daysAhead: number) =>
        new Date(Date.now() + daysAhead * 86_400_000)
          .toISOString()
          .slice(0, 10);
      const res = await fetch(
        `/api/calendar/events?familyId=${familyId}&startDate=${day(35)}&endDate=${day(41)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      return ((await res.json()) as { title: string }[]).map((e) => e.title);
    });
    expect(titles).toContain("Cleaner");
  });

  test("an event's words always fit inside its box", async ({ page }) => {
    await signUpAndOnboard(page);
    await addEvent(page, "Quick call with the plumber", {
      start: "11:00",
      end: "11:15",
    });
    await addEvent(page, "Early run", { start: "05:00", end: "07:00" });

    const short = page.getByRole("button", {
      name: /Quick call with the plumber/,
    });
    const early = page.getByRole("button", { name: /Early run/ });
    for (const box of [short, early]) {
      await expect(box).toBeVisible();
      // Nothing inside is taller than the box, so no line is cut off.
      const cutOff = await box.evaluate(
        (el) => el.scrollHeight - el.clientHeight,
      );
      expect(cutOff).toBeLessThanOrEqual(0);
    }
    // A short event keeps its times on the one line it has.
    await expect(short).toContainText("11:00–11:15");
    // An event that began before the hours shown says so.
    await expect(early).toContainText("↑ 05:00–07:00");
  });

  test("a task chip on the calendar is not an editable event", async ({
    page,
  }) => {
    const now = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

    await signUpAndOnboard(page);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "Task", exact: true }).click();
    await page.getByPlaceholder("Task title").fill("Renew passport");
    await page.locator('input[type="date"]').fill(today);
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/tasks") &&
          r.request().method() === "POST" &&
          r.ok(),
      ),
      page.getByRole("button", { name: "Add Task" }).click(),
    ]);

    await page.goto("/calendar");
    await page.getByRole("button", { name: "Week" }).click();
    const chip = page.getByText("Renew passport");
    await expect(chip).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Renew passport/ }),
    ).toHaveCount(0);
    await chip.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("clicking a time slot preselects that time in Add Event", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    // Click the 3 PM slot in the first member column.
    await page.getByTestId("day-slot-15").first().click();

    // Dialog opens with start/end preset to the clicked slot.
    await expect(
      page.getByRole("heading", { name: "Add Event" }),
    ).toBeVisible();
    await expect(page.locator('input[type="time"]').first()).toHaveValue(
      "15:00",
    );
    await expect(page.locator('input[type="time"]').nth(1)).toHaveValue(
      "16:00",
    );
  });
});
