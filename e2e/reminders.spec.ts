import { test, expect, type Page } from "@playwright/test";
import { format, startOfWeek } from "date-fns";
import { signUpAndOnboard, TEST_PASSWORD } from "./helpers";

// Maps to scenarios in specs/features/reminders.feature
//
// The tests run with the email provider off, so nothing leaves the machine:
// they check what the server records as sent. The email itself arriving in
// an inbox is not covered here (see the note in the feature file).

const OFF = {
  weeklySync: { on: false, weekday: 0, hour: 18 },
  moneyDate: { on: false, weekday: 6, hour: 10 },
  review: { on: false, weekday: 6, hour: 10 },
};
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

interface Mine {
  email: string;
  timeZone: string | null;
  settings: typeof OFF;
  lastSent: Record<string, string | undefined>;
}

/** Who is signed in, for talking to the server directly. */
async function session(page: Page) {
  const me = await page.evaluate(() => {
    const store = JSON.parse(
      localStorage.getItem("homebase-family-data")!,
    ).state;
    return {
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: store.familyId as string,
    };
  });
  return { ...me, headers: { Authorization: `Bearer ${me.token}` } };
}

type Me = Awaited<ReturnType<typeof session>>;

const read = (page: Page, me: Me, familyId = me.familyId) =>
  page.request.get(`/api/reminders?familyId=${familyId}`, {
    headers: me.headers,
  });

const mine = async (page: Page, me: Me) =>
  (await (await read(page, me)).json()) as Mine;

const put = (
  page: Page,
  me: Me,
  data: Record<string, unknown>,
  familyId = me.familyId,
) =>
  page.request.put("/api/reminders", {
    headers: me.headers,
    data: { familyId, timeZone: ZONE, ...data },
  });

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

const card = (page: Page) => page.getByTestId("reminders-card");
const row = (page: Page, kind: string) => page.getByTestId(`reminder-${kind}`);

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(card(page)).toBeVisible();
}

/** Flip a reminder's switch and wait for the server to keep it. */
async function flip(page: Page, title: string) {
  await Promise.all([
    saved(page, "/api/reminders", "PUT"),
    card(page).getByRole("switch", { name: title }).click(),
  ]);
}

/** Pick from one of a reminder's two pickers. */
async function pick(page: Page, picker: string, option: string) {
  await card(page).getByRole("combobox", { name: picker }).click();
  await Promise.all([
    saved(page, "/api/reminders", "PUT"),
    page.getByRole("option", { name: option, exact: true }).click(),
  ]);
}

test.describe("Reminders", () => {
  test("reminders are off until I turn them on", async ({ page }) => {
    const email = await signUpAndOnboard(page);
    await openSettings(page);

    await expect(card(page)).toContainText(`By email to ${email}.`);
    for (const kind of ["weekly_sync", "money_date", "review"])
      await expect(row(page, kind)).toContainText("Off");
    await expect(card(page).getByRole("switch")).toHaveCount(3);
    for (const title of ["Weekly sync", "Money date", "Quarterly review"])
      await expect(
        card(page).getByRole("switch", { name: title }),
      ).not.toBeChecked();
    await expect(card(page).getByRole("combobox")).toHaveCount(0);
    await expect(card(page)).toContainText(
      "Nothing is sent until you turn one on.",
    );

    const me = await session(page);
    expect(await mine(page, me)).toEqual({
      email,
      timeZone: null,
      settings: OFF,
      lastSent: {},
    });
  });

  test("I choose when, and it is kept", async ({ page }) => {
    await signUpAndOnboard(page);
    await openSettings(page);
    const weekly = row(page, "weekly_sync");

    await flip(page, "Weekly sync");
    await expect(weekly).toContainText("Sundays at 6 pm");
    await pick(page, "Weekly sync day", "Wednesday");
    await pick(page, "Weekly sync time", "7 am");
    await expect(weekly).toContainText("Wednesdays at 7 am");

    await page.reload();
    await expect(weekly).toContainText("Wednesdays at 7 am");
    await expect(
      card(page).getByRole("switch", { name: "Weekly sync" }),
    ).toBeChecked();

    await flip(page, "Money date");
    await expect(row(page, "money_date")).toContainText(
      "First Saturday of the month at 10 am",
    );
    await flip(page, "Quarterly review");
    await expect(row(page, "review")).toContainText(
      "First Saturday of March, June, September and December at 10 am",
    );
    await expect(card(page)).toContainText(
      `Times are in ${ZONE.replace(/_/g, " ")}.`,
    );

    // Off keeps the day and time for next time.
    await flip(page, "Weekly sync");
    await expect(weekly).toContainText("Off");
    await expect(weekly.getByRole("combobox")).toHaveCount(0);
    await flip(page, "Weekly sync");
    await expect(weekly).toContainText("Wednesdays at 7 am");

    const me = await session(page);
    expect(await mine(page, me)).toMatchObject({
      timeZone: ZONE,
      settings: {
        weeklySync: { on: true, weekday: 3, hour: 7 },
        moneyDate: { on: true, weekday: 6, hour: 10 },
        review: { on: true, weekday: 6, hour: 10 },
      },
    });
  });

  test("a test email goes to me, at most once a minute", async ({ page }) => {
    const email = await signUpAndOnboard(page);
    await openSettings(page);
    const press = async () => {
      const [response] = await Promise.all([
        saved(page, "/api/reminders/test", "POST"),
        card(page)
          .getByRole("button", { name: "Send me a test email" })
          .click(),
      ]);
      return response;
    };

    const first = await press();
    expect(first.status()).toBe(200);
    const body = (await first.json()) as { sent: boolean; to: string };
    expect(body.to).toBe(email);
    // With the email provider off it says so plainly; with it on, it says
    // where the test went.
    await expect(
      page
        .getByText(
          body.sent
            ? `Test email sent to ${email}`
            : "The test email was not sent",
          { exact: true },
        )
        .first(),
    ).toBeVisible();

    // Straight away again: refused. (A press that lands in the next clock
    // minute is let through, so allow one more.)
    let again = await press();
    if (again.status() === 200) again = await press();
    expect(again.status()).toBe(429);
    await expect(
      page
        .getByText("A test was just sent. Try again in a minute.", {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    // A test never counts as a reminder that went out.
    const me = await session(page);
    expect((await mine(page, me)).lastSent).toEqual({});
  });

  test("a due reminder is sent once, and not when the thing is done", async ({
    page,
    browser,
  }) => {
    test.skip(
      !!process.env.E2E_BASE_URL,
      "Waits for the local server's own check for due reminders.",
    );
    // The server looks for due reminders every couple of seconds when the
    // tests start it, and once a minute when it was already running.
    test.setTimeout(180_000);
    const dueToday = {
      ...OFF,
      weeklySync: { on: true, weekday: new Date().getDay(), hour: 0 },
    };

    // Another family: this week's sync is done, and the same reminder is on.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const them = await session(other);
    const week = format(
      startOfWeek(new Date(), { weekStartsOn: 1 }),
      "yyyy-MM-dd",
    );
    const done = await other.request.put(`/api/weekly-sync/${week}`, {
      headers: them.headers,
      data: { familyId: them.familyId, notes: "" },
    });
    expect(done.status()).toBe(200);
    expect((await put(other, them, { settings: dueToday })).status()).toBe(200);

    // Mine: on for today from midnight, and the sync is not done.
    await signUpAndOnboard(page);
    const me = await session(page);
    expect((await put(page, me, { settings: dueToday })).status()).toBe(200);

    await expect
      .poll(async () => (await mine(page, me)).lastSent.weekly_sync, {
        timeout: 150_000,
        intervals: [1_000],
      })
      .toBeTruthy();
    const sentAt = (await mine(page, me)).lastSent.weekly_sync;
    // The other family's reminder was on before mine and is not sent.
    expect((await mine(other, them)).lastSent).toEqual({});
    await context.close();

    // Later checks do not send it again.
    await page.waitForTimeout(6_000);
    expect((await mine(page, me)).lastSent).toEqual({ weekly_sync: sentAt });

    await openSettings(page);
    await expect(row(page, "weekly_sync")).toContainText(
      `Last sent ${format(new Date(sentAt!), "EEE, MMM d")}`,
    );
  });

  test("each adult's reminders are their own", async ({ page, browser }) => {
    const samEmail = await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });

    // Add Alex with an email and take the invite link from the response.
    const alexEmail = `remind-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    await page.goto("/settings");
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByPlaceholder("Enter name").fill("Alex Rivera");
    await page.getByLabel(/Adult \(invite them after adding\)/).check();
    await page.getByPlaceholder("email@example.com").fill(alexEmail);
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

    await flip(page, "Weekly sync");
    await expect(row(page, "weekly_sync")).toContainText("Sundays at 6 pm");

    // Alex joins on their own device.
    const context = await browser.newContext();
    const alex = await context.newPage();
    await alex.goto(link.pathname + link.search);
    await alex.getByLabel("Password").fill(TEST_PASSWORD);
    await alex.getByRole("button", { name: "Accept & Join Family" }).click();
    await expect(alex).toHaveURL(/\/home/, { timeout: 15_000 });

    await openSettings(alex);
    await expect(card(alex)).toContainText(`By email to ${alexEmail}.`);
    await expect(card(alex)).not.toContainText(samEmail);
    for (const kind of ["weekly_sync", "money_date", "review"])
      await expect(row(alex, kind)).toContainText("Off");

    // Alex's own choice does not touch Sam's.
    await flip(alex, "Money date");
    const sam = await session(page);
    expect((await mine(page, sam)).settings).toEqual({
      ...OFF,
      weeklySync: { ...OFF.weeklySync, on: true },
    });
    const alexSession = await session(alex);
    expect((await mine(alex, alexSession)).settings).toEqual({
      ...OFF,
      moneyDate: { ...OFF.moneyDate, on: true },
    });
    await context.close();
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);

    // A reminder needs on or off, a day of the week and an hour.
    for (const bad of [
      { weeklySync: OFF.weeklySync, moneyDate: OFF.moneyDate },
      { ...OFF, review: { on: "yes", weekday: 1, hour: 1 } },
      { ...OFF, review: { on: true, weekday: 7, hour: 1 } },
      { ...OFF, review: { on: true, weekday: 1, hour: 24 } },
      { ...OFF, review: { on: true, weekday: 1.5, hour: 1 } },
      "on",
    ])
      expect(
        (await put(page, me, { settings: bad })).status(),
        JSON.stringify(bad).slice(0, 60),
      ).toBe(400);
    // The time zone must be one that exists.
    for (const zone of ["Mars/Olympus", "", 7])
      expect(
        (await put(page, me, { settings: OFF, timeZone: zone })).status(),
        String(zone),
      ).toBe(400);
    expect((await mine(page, me)).timeZone).toBeNull();

    // Anything else sent along is dropped.
    const good = await put(page, me, {
      settings: {
        ...OFF,
        weeklySync: { on: true, weekday: 2, hour: 9, to: "someone@else" },
      },
      email: "someone@else",
    });
    expect(good.status()).toBe(200);
    expect(((await good.json()) as Mine).settings).toEqual({
      ...OFF,
      weeklySync: { on: true, weekday: 2, hour: 9 },
    });

    // Reading, changing and testing all need a sign-in.
    const path = `/api/reminders?familyId=${me.familyId}`;
    expect((await page.request.get(path)).status()).toBe(401);
    expect(
      (
        await page.request.put("/api/reminders", {
          data: { familyId: me.familyId, timeZone: ZONE, settings: OFF },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await page.request.post("/api/reminders/test", {
          data: { familyId: me.familyId },
        })
      ).status(),
    ).toBe(401);

    // Someone signed in to a different family can do none of them in mine.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const them = await session(other);
    expect((await read(other, them, me.familyId)).status()).toBe(403);
    expect(
      (await put(other, them, { settings: OFF }, me.familyId)).status(),
    ).toBe(403);
    expect(
      (
        await other.request.post("/api/reminders/test", {
          headers: them.headers,
          data: { familyId: me.familyId },
        })
      ).status(),
    ).toBe(403);
    await context.close();

    expect((await mine(page, me)).settings.weeklySync).toEqual({
      on: true,
      weekday: 2,
      hour: 9,
    });
  });

  test("the reminders card fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const allOn = {
      weeklySync: { on: true, weekday: 3, hour: 19 },
      moneyDate: { on: true, weekday: 3, hour: 10 },
      review: { on: true, weekday: 3, hour: 10 },
    };
    expect((await put(page, me, { settings: allOn })).status()).toBe(200);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openSettings(page);
      await expect(row(page, "review")).toContainText(
        "First Wednesday of March, June, September and December at 10 am",
      );
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      const sideways = await card(page).evaluate((el) => {
        const wide = (e: Element) => e.scrollWidth - e.clientWidth;
        return Math.max(
          wide(el),
          ...Array.from(el.querySelectorAll("*")).map(wide),
        );
      });
      expect(
        sideways,
        `sideways overflow in the card at ${width}px`,
      ).toBeLessThanOrEqual(1);

      const controls = await card(page)
        .locator("label, [role='combobox'], button:not([role])")
        .all();
      expect(controls.length).toBe(10);
      for (const control of controls) {
        const box = (await control.boundingBox())!;
        const name =
          (await control.getAttribute("aria-label")) ??
          (await control.innerText()).slice(0, 30);
        expect(box.height, `${name} at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(box.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${name} at ${width}px`).toBeLessThanOrEqual(
          width,
        );
      }
    }
  });
});
