import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard, TEST_PASSWORD } from "./helpers";

// Maps to scenarios in specs/features/who-did-what.feature

const pad = (n: number) => String(n).padStart(2, "0");

/** yyyy-MM-dd for today plus a number of days, on the browser's clock. */
function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Wed", as the look back writes today. */
const weekday = () =>
  new Date().toLocaleDateString("en-US", { weekday: "short" });

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

/** A tap on a chip reaching the server: a log, or taking one back. */
const tapSaved = (page: Page, method: "POST" | "DELETE") =>
  page.waitForResponse(
    (r) =>
      r.url().includes("/api/contributions") &&
      !r.url().includes("/trial") &&
      r.request().method() === method,
  );

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
  await expect(page.getByTestId("home-sync")).toContainText("this week");
}

async function openSync(page: Page) {
  await openHome(page);
  await page.getByTestId("home-sync").click();
  await expect(page.getByTestId("sync-status")).toBeVisible();
  await expect(
    lookBack(page).getByRole("heading", {
      name: "1. Looking back: who did what",
    }),
  ).toBeVisible();
}

const log = (page: Page) => page.getByTestId("home-log");
const lookBack = (page: Page) => page.getByTestId("sync-step-1");
const chip = (page: Page, name: string, pressed?: boolean) =>
  log(page).getByRole("button", { name, exact: true, pressed });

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

/** An area, saved straight to the server. Returns its id. */
async function addArea(page: Page, me: Me, name: string): Promise<string> {
  const r = await page.request.post("/api/areas", {
    headers: me.headers,
    data: {
      familyId: me.familyId,
      name,
      ownerId: null,
      standard: "",
      helper: "",
      coverId: null,
      coverNote: "",
    },
  });
  expect(r.status()).toBe(201);
  return (await r.json()).id;
}

/** Start, keep or stop logging, straight on the server. */
const trial = (page: Page, me: Me, action: string, on = day()) =>
  page.request.post("/api/contributions/trial", {
    headers: me.headers,
    data: { familyId: me.familyId, action, day: on },
  });

const logIt = (page: Page, me: Me, data: object) =>
  page.request.post("/api/contributions", {
    headers: me.headers,
    data: { familyId: me.familyId, day: day(), ...data },
  });

/** Tap a chip on Home and wait until it shows as done today. */
async function tap(page: Page, name: string) {
  await Promise.all([tapSaved(page, "POST"), chip(page, name).click()]);
  await expect(chip(page, name, true)).toBeVisible();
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

test.describe("Who did what", () => {
  test("nothing is logged until the family starts a trial", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(log(page)).toHaveCount(0);

    await openSync(page);
    await expect(lookBack(page)).toContainText(
      "No points and no scores. Try it for 4 weeks, then decide together.",
    );
    await expect(
      lookBack(page).getByRole("button", { name: "Start a 4-week trial" }),
    ).toBeVisible();
  });

  test("starting a trial puts the one-tap log on Home", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await addArea(page, me, "Meals");
    await addArea(page, me, "Laundry");
    await openSync(page);

    const [started] = await Promise.all([
      saved(page, "/api/contributions/trial", "POST"),
      lookBack(page)
        .getByRole("button", { name: "Start a 4-week trial" })
        .click(),
    ]);
    expect(started.ok()).toBe(true);
    await expect(
      page.getByText("Trial started", { exact: true }).first(),
    ).toBeVisible();
    await expect(lookBack(page)).toContainText(
      "The last 7 days. Week 1 of 4 of your trial.",
    );
    await expect(
      lookBack(page).getByRole("group", { name: "What you did" }),
    ).toContainText("Nothing logged.");

    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(log(page)).toContainText("What did you do today?");
    await expect(log(page).getByRole("button")).toHaveText([
      "Laundry",
      "Meals",
      "Planning",
    ]);
    // Nothing is marked, and nothing is counted.
    await expect(log(page).getByRole("button", { pressed: true })).toHaveCount(
      0,
    );
  });

  test("one tap logs it, a second tap takes it back", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await addArea(page, me, "Meals");
    expect((await trial(page, me, "start")).ok()).toBe(true);
    await openHome(page);

    const [made] = await Promise.all([
      tapSaved(page, "POST"),
      chip(page, "Meals").click(),
    ]);
    expect(made.status()).toBe(201);
    await expect(chip(page, "Meals", true)).toBeVisible();
    await expect(chip(page, "Planning", false)).toBeVisible();

    await page.reload();
    await expect(chip(page, "Meals", true)).toBeVisible();

    const [gone] = await Promise.all([
      tapSaved(page, "DELETE"),
      chip(page, "Meals").click(),
    ]);
    expect(gone.ok()).toBe(true);
    await expect(chip(page, "Meals", false)).toBeVisible();

    await page.reload();
    await expect(chip(page, "Meals", false)).toBeVisible();
  });

  test("planning counts as work", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    expect((await trial(page, me, "start")).ok()).toBe(true);
    await openHome(page);

    // No areas yet: planning is still there.
    await expect(log(page).getByRole("button")).toHaveText(["Planning"]);
    await expect(log(page)).toContainText("Planning counts too.");
    await tap(page, "Planning");

    await openSync(page);
    await expect(
      lookBack(page).getByRole("group", { name: "What you did" }),
    ).toContainText(`Planning · ${weekday()}`);
  });

  test("the look back shows the other adult first", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });
    const me = await session(page);
    for (const name of ["Meals", "Laundry"]) await addArea(page, me, name);
    expect((await trial(page, me, "start")).ok()).toBe(true);

    // Add Alex with an email and take the invite link from the response.
    const email = `who-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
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
    await tap(page, "Laundry");

    // Alex joins on their own device and logs their own day.
    const context = await browser.newContext();
    const alex = await context.newPage();
    await alex.goto(link.pathname + link.search);
    await alex.getByLabel("Password").fill(TEST_PASSWORD);
    await alex.getByRole("button", { name: "Accept & Join Family" }).click();
    await expect(alex).toHaveURL(/\/home/, { timeout: 15_000 });
    // Sam's tap is Sam's: nothing is marked for Alex.
    await expect(chip(alex, "Laundry", false)).toBeVisible();
    await tap(alex, "Meals");
    await tap(alex, "Planning");

    await openSync(page);
    const groups = lookBack(page).getByRole("group");
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toHaveAccessibleName("What Alex did");
    await expect(groups.nth(1)).toHaveAccessibleName("What you did");
    await expect(groups.nth(0).getByRole("listitem")).toHaveText([
      `Meals · ${weekday()}`,
      `Planning · ${weekday()}`,
    ]);
    await expect(groups.nth(1).getByRole("listitem")).toHaveText([
      `Laundry · ${weekday()}`,
    ]);
    // Words and weekdays only: no totals, points or percentages.
    await expect(lookBack(page)).not.toContainText(/points|total|score:|%/i);

    // Alex reads Sam's work first.
    await alex.getByTestId("home-sync").click();
    const theirs = alex.getByTestId("sync-step-1").getByRole("group");
    await expect(theirs.nth(0)).toHaveAccessibleName("What Sam did");
    await expect(theirs.nth(0)).toContainText(`Laundry · ${weekday()}`);
    await expect(theirs.nth(1)).toHaveAccessibleName("What you did");
    await context.close();
  });

  test("after four weeks the family decides, and can keep it", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    expect((await trial(page, me, "start", day(-28))).ok()).toBe(true);
    await openHome(page);
    // Logging goes on until they decide.
    await tap(page, "Planning");

    await openSync(page);
    await expect(lookBack(page)).toContainText(
      "The 4 weeks are up. Keep it, or stop?",
    );
    await expect(lookBack(page)).not.toContainText("of your trial");
    const [kept] = await Promise.all([
      saved(page, "/api/contributions/trial", "POST"),
      lookBack(page).getByRole("button", { name: "Keep it" }).click(),
    ]);
    expect(kept.ok()).toBe(true);
    await expect(lookBack(page)).not.toContainText("The 4 weeks are up");
    await expect(
      lookBack(page).getByRole("button", { name: "Keep it" }),
    ).toHaveCount(0);
    await expect(lookBack(page)).toContainText(`Planning · ${weekday()}`);

    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(chip(page, "Planning", true)).toBeVisible();
  });

  test("stopping deletes nothing, and logging can start again", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await addArea(page, me, "Meals");
    expect((await trial(page, me, "start")).ok()).toBe(true);
    await openHome(page);
    await tap(page, "Meals");

    await openSync(page);
    const [stopped] = await Promise.all([
      saved(page, "/api/contributions/trial", "POST"),
      lookBack(page).getByRole("button", { name: "Stop logging" }).click(),
    ]);
    expect(stopped.ok()).toBe(true);
    await expect(
      page.getByText("Logging stopped", { exact: true }).first(),
    ).toBeVisible();
    await expect(lookBack(page)).toContainText(
      "Logging is off. Nothing was deleted.",
    );

    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(page.getByTestId("home-today")).toBeVisible();
    await expect(log(page)).toHaveCount(0);

    await page.getByTestId("home-sync").click();
    await Promise.all([
      saved(page, "/api/contributions/trial", "POST"),
      lookBack(page)
        .getByRole("button", { name: "Start a new 4-week trial" })
        .click(),
    ]);
    await expect(lookBack(page)).toContainText("Week 1 of 4 of your trial.");
    // What was logged before the stop is still there.
    await expect(lookBack(page)).toContainText(`Meals · ${weekday()}`);
    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(chip(page, "Meals", true)).toBeVisible();
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const meals = await addArea(page, me, "Meals");
    const read = `/api/contributions?familyId=${me.familyId}&from=${day(-6)}`;
    const mine = async () =>
      (await (
        await page.request.get(read, { headers: me.headers })
      ).json()) as {
        trial: { startedOn: string; status: string } | null;
        contributions: { id: string; label: string; memberId: string }[];
      };

    // Before a trial: nothing to keep or stop, and nothing can be logged.
    expect((await mine()).trial).toBeNull();
    expect((await logIt(page, me, { label: "Meals" })).status()).toBe(409);
    expect((await trial(page, me, "keep")).status()).toBe(409);
    expect((await trial(page, me, "pause")).status()).toBe(400);
    expect((await trial(page, me, "start")).status()).toBe(200);
    expect((await trial(page, me, "start")).status()).toBe(409);
    expect((await mine()).trial).toEqual({ startedOn: day(), status: "trial" });

    expect((await logIt(page, me, { label: "  " })).status()).toBe(400);
    expect((await logIt(page, me, { label: "x".repeat(61) })).status()).toBe(
      400,
    );
    expect(
      (await logIt(page, me, { label: "Meals", day: day(-10) })).status(),
    ).toBe(400);
    expect(
      (
        await logIt(page, me, {
          label: "Meals",
          areaId: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
        })
      ).status(),
    ).toBe(400);

    // One tap makes one row; a second tap the same day adds nothing.
    const first = await logIt(page, me, { label: "Meals", areaId: meals });
    expect(first.status()).toBe(201);
    const row = await first.json();
    expect(row).toMatchObject({
      memberId: me.memberId,
      day: day(),
      label: "Meals",
      areaId: meals,
    });
    const again = await logIt(page, me, { label: "meals", areaId: meals });
    expect(again.status()).toBe(200);
    expect((await again.json()).id).toBe(row.id);
    expect((await mine()).contributions).toHaveLength(1);

    expect((await page.request.get(read)).status()).toBe(401);
    expect(
      (
        await page.request.post("/api/contributions", {
          data: { familyId: me.familyId, day: day(), label: "Meals" },
        })
      ).status(),
    ).toBe(401);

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
        await other.request.post("/api/contributions", {
          headers: them.headers,
          data: { familyId: me.familyId, day: day(), label: "Meals" },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await other.request.post("/api/contributions/trial", {
          headers: them.headers,
          data: { familyId: me.familyId, action: "stop", day: day() },
        })
      ).status(),
    ).toBe(403);
    const takeBack = (familyId: string) =>
      other.request.delete(
        `/api/contributions/${row.id}?familyId=${familyId}`,
        { headers: them.headers },
      );
    expect((await takeBack(me.familyId)).status()).toBe(403);
    // With their own family they get nowhere near my row.
    expect((await takeBack(them.familyId)).status()).toBe(404);
    // Nor can they log against my area from their own family.
    expect((await trial(other, them, "start")).status()).toBe(200);
    expect(
      (await logIt(other, them, { label: "Meals", areaId: meals })).status(),
    ).toBe(400);
    await context.close();

    // Mine is untouched, and only I can take it back.
    expect((await mine()).contributions.map((c) => c.id)).toEqual([row.id]);
    const gone = await page.request.delete(
      `/api/contributions/${row.id}?familyId=${me.familyId}`,
      { headers: me.headers },
    );
    expect(gone.status()).toBe(200);
    expect((await mine()).contributions).toHaveLength(0);

    // Stopping keeps the trial's start day and turns logging off.
    expect((await trial(page, me, "stop")).status()).toBe(200);
    expect((await mine()).trial).toEqual({
      startedOn: day(),
      status: "stopped",
    });
    expect((await logIt(page, me, { label: "Meals" })).status()).toBe(409);
  });

  test("who did what fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const names = [
      "Paperwork, insurance, bills and the accountant's folder",
      "Garden, bins, gutters and the car",
      "Meals",
      "Laundry",
      "Health appointments",
    ];
    for (const name of names) await addArea(page, me, name);
    expect((await trial(page, me, "start", day(-28))).ok()).toBe(true);
    await openHome(page);
    for (const name of [names[0], names[1], "Planning"]) await tap(page, name);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/home", "/sync"]) {
        await page.goto(path);
        await expect(
          path === "/home"
            ? chip(page, "Planning", true)
            : lookBack(page).getByRole("button", { name: "Keep it" }),
        ).toBeVisible();
        // A wide font stands in for machines whose fonts run wider than ours.
        await page.addStyleTag({
          content: "*{font-family:Verdana,sans-serif !important}",
        });
        expect(
          await sidewaysOverflow(page),
          `sideways overflow on ${path} at ${width}px`,
        ).toBeLessThanOrEqual(1);
        const area = path === "/home" ? log(page) : lookBack(page);
        for (const button of await area.locator("button:visible").all()) {
          const box = (await button.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
        }
      }
    }
  });
});
