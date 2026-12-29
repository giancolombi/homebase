import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { format, parseISO } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/areas.feature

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
}

async function openAreas(page: Page) {
  await openHome(page);
  await page
    .getByTestId("home-areas")
    .getByRole("link", { name: /areas$/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Who owns what" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add an area" })).toBeVisible();
}

/** Add a second adult, Alex, in Settings. */
async function addAlex(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Enter name").fill("Alex");
  await page.getByLabel(/Adult \(invite them after adding\)/).check();
  const [added] = await Promise.all([
    saved(page, "/api/family/members", "POST"),
    page.getByRole("button", { name: "Add Member" }).last().click(),
  ]);
  expect(added.ok()).toBe(true);
}

interface AreaFields {
  name?: string;
  owner?: string;
  standard?: string;
  helper?: string;
  cover?: string;
  coverNote?: string;
}

/** Fill the open area form. Fields left out are not touched. */
async function fillArea(page: Page, fields: AreaFields) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (fields.name !== undefined)
    await dialog.getByLabel("Area", { exact: true }).fill(fields.name);
  if (fields.owner) {
    await dialog.getByLabel("Owner", { exact: true }).click();
    await page.getByRole("option", { name: fields.owner, exact: true }).click();
  }
  if (fields.standard !== undefined)
    await dialog.getByLabel("Good enough looks like").fill(fields.standard);
  if (fields.helper !== undefined)
    await dialog.getByLabel("Who else helps (optional)").fill(fields.helper);
  if (fields.cover) {
    await dialog.getByLabel("Covers when the owner is away").click();
    await page.getByRole("option", { name: fields.cover, exact: true }).click();
  }
  if (fields.coverNote !== undefined)
    await dialog.getByLabel("Cover plan (optional)").fill(fields.coverNote);
}

/** Open the blank form, fill it and save. */
async function addArea(page: Page, fields: AreaFields) {
  await page.getByRole("button", { name: "Add an area" }).click();
  await fillArea(page, fields);
  const [created] = await Promise.all([
    saved(page, "/api/areas", "POST"),
    page.getByRole("dialog").getByRole("button", { name: "Add area" }).click(),
  ]);
  expect(created.status()).toBe(201);
  await expect(page.getByRole("dialog")).toBeHidden();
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
      memberId: store.currentUserId as string,
      members: store.members as { id: string; name: string }[],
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

test.describe("Who owns what", () => {
  test("an area is added from an idea, kept after a reload, and shown on Home", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(page.getByTestId("home-areas")).toContainText("No areas yet");
    await openAreas(page);

    const ideas = page.getByRole("region", { name: "Ideas" });
    await expect(ideas).toContainText("Start with one");
    await ideas.getByRole("button", { name: "Laundry" }).click();
    const dialog = page.getByRole("dialog", { name: "Add an area" });
    await expect(dialog.getByLabel("Area", { exact: true })).toHaveValue(
      "Laundry",
    );
    await fillArea(page, {
      owner: "You",
      standard: "Clean clothes put away by Sunday night",
    });
    const [created] = await Promise.all([
      saved(page, "/api/areas", "POST"),
      dialog.getByRole("button", { name: "Add area" }).click(),
    ]);
    expect(created.status()).toBe(201);

    const mine = page.getByRole("region", { name: "Your areas" });
    await expect(mine).toContainText("Laundry");
    await expect(mine).toContainText(
      "Good enough: Clean clothes put away by Sunday night",
    );
    await expect(mine).toContainText("Cover: no one yet");
    await expect(mine).toContainText("1 area");
    await expect(ideas.getByRole("button", { name: "Laundry" })).toHaveCount(0);

    await page.reload();
    await expect(mine).toContainText("Laundry");

    await page.getByRole("link", { name: "Back to Home" }).click();
    const card = page.getByTestId("home-areas");
    await expect(card.getByRole("listitem")).toHaveText(["YouLaundry"]);
    await expect(card.getByRole("link", { name: "Edit areas" })).toBeVisible();
  });

  test("an area nobody owns sits under No one yet until it is given an owner", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openAreas(page);
    await addArea(page, { name: "Garden" });

    const nobody = page.getByRole("region", { name: "Areas with no owner" });
    await expect(nobody).toContainText("No one yet");
    await expect(nobody).toContainText("Garden");
    await expect(nobody).toContainText("No standard written yet");
    const mine = page.getByRole("region", { name: "Your areas" });
    await expect(mine).toContainText("Nothing yet");

    await page.getByRole("button", { name: "Change Garden" }).click();
    await expect(
      page.getByRole("dialog", { name: "Change this area" }),
    ).toBeVisible();
    await fillArea(page, { owner: "You", helper: "Gardener, once a month" });
    const [changed] = await Promise.all([
      saved(page, "/api/areas/", "PUT"),
      page.getByRole("button", { name: "Save area" }).click(),
    ]);
    expect(changed.ok()).toBe(true);

    await expect(mine).toContainText("Garden");
    await expect(mine).toContainText("Help: Gardener, once a month");
    await expect(nobody).toHaveCount(0);
  });

  test("the other adult owns an area, I cover, and nobody covers for themselves", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addAlex(page);
    await openAreas(page);

    await page.getByRole("button", { name: "Add an area" }).click();
    await fillArea(page, { name: "Meals", owner: "Alex" });
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Covers when the owner is away").click();
    await expect(page.getByRole("option", { name: "Alex" })).toHaveCount(0);
    await page.getByRole("option", { name: "You", exact: true }).click();
    await fillArea(page, { coverNote: "Order in if both of us are late" });
    const [created] = await Promise.all([
      saved(page, "/api/areas", "POST"),
      dialog.getByRole("button", { name: "Add area" }).click(),
    ]);
    expect(created.status()).toBe(201);

    const theirs = page.getByRole("region", { name: "Alex's areas" });
    await expect(theirs).toContainText("Meals");
    await expect(theirs).toContainText(
      "Cover: You · Order in if both of us are late",
    );
    await expect(
      page.getByRole("region", { name: "Your areas" }),
    ).toContainText("Nothing yet");

    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(
      page.getByTestId("home-areas").getByRole("listitem"),
    ).toHaveText(["YouNothing yet", "AlexMeals"]);
  });

  test("deleting an area asks first", async ({ page }) => {
    await signUpAndOnboard(page);
    await openAreas(page);
    await addArea(page, { name: "Garden", owner: "You" });
    const mine = page.getByRole("region", { name: "Your areas" });

    await page.getByRole("button", { name: "Change Garden" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const ask = page.getByRole("alertdialog", { name: "Delete this area?" });
    await expect(ask).toContainText("Garden");
    await ask.getByRole("button", { name: "Keep it" }).click();
    await expect(ask).toBeHidden();
    await expect(mine).toContainText("Garden");

    await page.getByRole("button", { name: "Change Garden" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const [removed] = await Promise.all([
      saved(page, "/api/areas/", "DELETE"),
      ask.getByRole("button", { name: "Delete", exact: true }).click(),
    ]);
    expect(removed.ok()).toBe(true);
    // It was the only area, so the lists go with it.
    await expect(
      page.getByRole("button", { name: "Change Garden" }),
    ).toHaveCount(0);
    await expect(mine).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("button", { name: "Add an area" }),
    ).toBeVisible();
    await expect(page.getByText("Garden")).toHaveCount(0);
  });

  test("a second area of the same name is refused and nothing typed is lost", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openAreas(page);
    await addArea(page, { name: "Bills", owner: "You" });

    await page.getByRole("button", { name: "Add an area" }).click();
    await fillArea(page, {
      name: "bills",
      standard: "Paid before they are due",
    });
    const dialog = page.getByRole("dialog", { name: "Add an area" });
    const [refused] = await Promise.all([
      saved(page, "/api/areas", "POST"),
      dialog.getByRole("button", { name: "Add area" }).click(),
    ]);
    expect(refused.status()).toBe(409);
    await expect(
      page.getByText("There is already an area called bills").first(),
    ).toBeVisible();
    await expect(dialog.getByLabel("Good enough looks like")).toHaveValue(
      "Paid before they are due",
    );
  });

  test("Home shows who covers while the owner travels for work", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addAlex(page);
    await openAreas(page);
    await addArea(page, { name: "Meals", owner: "You", cover: "Alex" });
    await addArea(page, { name: "Bills", owner: "You" });

    await page.getByRole("link", { name: "Back to Home" }).click();
    await page.getByRole("button", { name: "Work change" }).click();
    const change = page.getByRole("dialog", { name: "Add a work change" });
    await change.getByRole("radio", { name: "Travel" }).click();
    await change.getByLabel("Start day").fill(day(1));
    await change.getByLabel("Start time").fill("06:00");
    await change.getByLabel("End day").fill(day(2));
    await change.getByLabel("End time").fill("19:00");
    const [created] = await Promise.all([
      saved(page, "/api/work/exceptions", "POST"),
      change.getByRole("button", { name: "Add change" }).click(),
    ]);
    expect(created.status()).toBe(201);

    for (const offset of [1, 2]) {
      const card = page.getByTestId(`home-day-${day(offset)}`);
      const covered = card
        .getByRole("listitem")
        .filter({ hasText: "Alex covers Meals" });
      await expect(covered).toContainText("You are away");
      await expect(covered).not.toContainText("No one covers this");
      const open = card.getByRole("listitem").filter({ hasText: "Bills" });
      await expect(open).toContainText("No one covers this");
    }
    await expect(page.getByTestId("home-today")).not.toContainText("covers");
    await expect(page.getByTestId(`home-day-${day(3)}`)).not.toContainText(
      "covers",
    );
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const mine = await session(page);
    const asMe = { Authorization: `Bearer ${mine.token}` };
    const area = {
      familyId: mine.familyId,
      name: "Laundry",
      ownerId: mine.memberId,
      standard: "Clean clothes put away by Sunday night",
    };
    const post = (data: object) =>
      page.request.post("/api/areas", { headers: asMe, data });

    expect((await post({ ...area, name: "  " })).status()).toBe(400);
    expect((await post({ ...area, coverId: mine.memberId })).status()).toBe(
      400,
    );
    expect(
      (
        await post({ ...area, ownerId: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b" })
      ).status(),
    ).toBe(400);
    const made = await post(area);
    expect(made.status()).toBe(201);
    const { id } = await made.json();
    expect((await post({ ...area, name: "LAUNDRY" })).status()).toBe(409);

    const read = `/api/areas?familyId=${mine.familyId}`;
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
        await other.request.post("/api/areas", { headers: asOther, data: area })
      ).status(),
    ).toBe(403);
    // With their own family they get nowhere near my area.
    expect(
      (
        await other.request.put(`/api/areas/${id}`, {
          headers: asOther,
          data: { familyId: theirs.familyId, name: "Taken over" },
        })
      ).status(),
    ).toBe(404);
    await other.request.delete(`/api/areas/${id}?familyId=${theirs.familyId}`, {
      headers: asOther,
    });
    await context.close();

    const kept = await (await page.request.get(read, { headers: asMe })).json();
    expect(kept.areas).toHaveLength(1);
    expect(kept.areas[0]).toMatchObject({
      id,
      name: "Laundry",
      ownerId: mine.memberId,
      coverId: null,
    });
  });

  test("Who owns what and its form fit a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    await openAreas(page);
    await addArea(page, {
      name: "Health appointments and the baby's vaccinations",
      owner: "You",
      standard:
        "Every appointment is on the calendar a week ahead, with the red book and any forms packed the night before",
      helper: "Grandma, most Mondays, and she sleeps over",
      coverNote:
        "When Grandma is away for a month or two, one of us works from home on Mondays",
    });
    await addArea(page, { name: "Home repairs" });

    // A wide font stands in for machines whose fonts run wider than ours.
    const wideFont = "*{font-family:Verdana,sans-serif !important}";
    await page.addStyleTag({ content: wideFont });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole("region", { name: "Ideas" })).toBeVisible();
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      for (const button of await page
        .getByRole("main")
        .getByRole("button")
        .all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await page
        .getByRole("button", {
          name: "Change Health appointments and the baby's vaccinations",
        })
        .click();
      const dialog = page.getByRole("dialog", { name: "Change this area" });
      await expect(dialog).toBeVisible();
      // The form slides in: measure it once it has come to rest.
      await expect
        .poll(async () => (await dialog.boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      const box = (await dialog.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(800);
      // A long name scrolls inside its own text box; the pickers and
      // buttons must show all of their words.
      for (const field of await dialog.locator("button").all()) {
        expect(
          await field.evaluate((el) => el.scrollWidth - el.clientWidth),
          `a clipped button in the form at ${width}px`,
        ).toBeLessThanOrEqual(1);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }

    // Home carries the same list without running off the side.
    await page.goto("/home");
    await expect(page.getByTestId("home-areas")).toContainText("Home repairs");
    await page.addStyleTag({ content: wideFont });
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(1);
  });
});

// Time away for the usual help.

const THIS_YEAR = day(0).slice(0, 4);
const shortDay = (d: string) => format(parseISO(d), "MMM d");
const longDay = (d: string) => format(parseISO(d), "MMM d, yyyy");
/** The last day, with its year when that is not this year. */
const untilDay = (d: string) =>
  d.slice(0, 4) === THIS_YEAR ? shortDay(d) : longDay(d);
/** A first and a last day the way the app says them. */
function daysText(first: string, last: string) {
  if (first.slice(0, 4) !== last.slice(0, 4))
    return `${longDay(first)} – ${longDay(last)}`;
  return first === last
    ? untilDay(last)
    : `${shortDay(first)} – ${untilDay(last)}`;
}

type Me = Awaited<ReturnType<typeof session>>;
const asMe = (me: Me) => ({ Authorization: `Bearer ${me.token}` });

/** Add an area straight on the server; gives back its id. */
async function postArea(page: Page, me: Me, data: object) {
  const made = await page.request.post("/api/areas", {
    headers: asMe(me),
    data: { familyId: me.familyId, ownerId: me.memberId, ...data },
  });
  expect(made.status()).toBe(201);
  return ((await made.json()) as { id: string }).id;
}

const postAway = (
  page: Page,
  me: Me,
  areaId: string,
  data: object,
  familyId = me.familyId,
) =>
  page.request.post(`/api/areas/${areaId}/away`, {
    headers: asMe(me),
    data: { familyId, ...data },
  });

const areasOf = async (page: Page, me: Me) =>
  (
    (await (
      await page.request.get(`/api/areas?familyId=${me.familyId}`, {
        headers: asMe(me),
      })
    ).json()) as {
      areas: {
        id: string;
        name: string;
        away: { id: string; startsOn: string; endsOn: string }[];
      }[];
    }
  ).areas;

const HELP = "Grandma, most Mondays";

test.describe("Time away for the usual help", () => {
  test("I add when the help is away, and it is kept", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const childcare = await postArea(page, me, {
      name: "Childcare",
      helper: HELP,
    });
    await postArea(page, me, { name: "Bills" });
    // Time away that ended last week is kept by the server, not listed.
    expect(
      (
        await postAway(page, me, childcare, {
          startsOn: day(-12),
          endsOn: day(-7),
        })
      ).status(),
    ).toBe(201);
    await openAreas(page);

    const row = page.getByRole("listitem").filter({ hasText: "Childcare" });
    const awayList = row.getByTestId("area-away");
    await expect(awayList.getByRole("listitem")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Add time away for Bills" }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "Add time away for Childcare" })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "When is the help away?",
    });
    await expect(dialog).toContainText(`Childcare: ${HELP}`);
    await dialog.getByLabel("First day away").fill(day(20));
    await dialog.getByLabel("Last day away").fill(day(75));
    const [made] = await Promise.all([
      saved(page, "/away", "POST"),
      dialog.getByRole("button", { name: "Save time away" }).click(),
    ]);
    expect(made.status()).toBe(201);
    await expect(dialog).toBeHidden();
    await expect(awayList.getByRole("listitem")).toHaveText([
      `Help: Away ${daysText(day(20), day(75))}`,
    ]);

    // One that is happening now comes first and says so.
    await page
      .getByRole("button", { name: "Add time away for Childcare" })
      .click();
    await dialog.getByLabel("First day away").fill(day(-1));
    await dialog.getByLabel("Last day away").fill(day(2));
    await Promise.all([
      saved(page, "/away", "POST"),
      dialog.getByRole("button", { name: "Save time away" }).click(),
    ]);
    await expect(dialog).toBeHidden();
    const expected = [
      `Help: Away now, until ${untilDay(day(2))}`,
      `Help: Away ${daysText(day(20), day(75))}`,
    ];
    await expect(awayList.getByRole("listitem")).toHaveText(expected);

    await page.reload();
    await expect(awayList.getByRole("listitem")).toHaveText(expected);
    const kept = (await areasOf(page, me)).find((a) => a.id === childcare)!;
    expect(kept.away.map((a) => [a.startsOn, a.endsOn])).toEqual([
      [day(-12), day(-7)],
      [day(-1), day(2)],
      [day(20), day(75)],
    ]);
  });

  test("the form will not save a last day before the first", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await postArea(page, me, { name: "Childcare", helper: HELP });
    await openAreas(page);
    await page
      .getByRole("button", { name: "Add time away for Childcare" })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "When is the help away?",
    });
    const first = dialog.getByLabel("First day away");
    const last = dialog.getByLabel("Last day away");
    await expect(first).toHaveValue(day(0));
    await expect(last).toHaveValue(day(0));

    // Moving the first day past the last takes the last day with it.
    await first.fill(day(10));
    await expect(last).toHaveValue(day(10));
    await last.fill(day(4));
    await expect(dialog.getByRole("alert")).toHaveText(
      "The last day away cannot be before the first.",
    );
    await expect(
      dialog.getByRole("button", { name: "Save time away" }),
    ).toBeDisabled();
    expect((await areasOf(page, me))[0].away).toEqual([]);
  });

  test("removing time away asks first", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const childcare = await postArea(page, me, {
      name: "Childcare",
      helper: HELP,
      coverNote: "Split the Mondays",
    });
    await postAway(page, me, childcare, { startsOn: day(5), endsOn: day(9) });
    await openAreas(page);

    const days = daysText(day(5), day(9));
    const awayList = page.getByTestId("area-away");
    const remove = page.getByRole("button", {
      name: `Remove time away ${days} from Childcare`,
    });
    await remove.click();
    const ask = page.getByRole("alertdialog", {
      name: "Remove this time away?",
    });
    await expect(ask).toContainText(`Childcare: ${days}.`);
    await ask.getByRole("button", { name: "Keep it" }).click();
    await expect(ask).toBeHidden();
    await expect(awayList.getByRole("listitem")).toHaveCount(1);

    await remove.click();
    await Promise.all([
      saved(page, "/away/", "DELETE"),
      ask.getByRole("button", { name: "Remove" }).click(),
    ]);
    await expect(awayList.getByRole("listitem")).toHaveCount(0);
    await expect(page.getByRole("main")).toContainText("Split the Mondays");
    const kept = await areasOf(page, me);
    expect(kept).toHaveLength(1);
    expect(kept[0].away).toEqual([]);
  });

  test("the weekly sync and yearly planning show help that is away", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const childcare = await postArea(page, me, {
      name: "Childcare",
      helper: HELP,
    });
    const cleaning = await postArea(page, me, {
      name: "Cleaning",
      helper: "A cleaner, weekly",
      coverNote: "We clean the kitchen and bathroom ourselves",
    });
    await postAway(page, me, childcare, { startsOn: day(2), endsOn: day(20) });
    await postAway(page, me, cleaning, { startsOn: day(30), endsOn: day(31) });

    await page.goto("/sync");
    const inSync = page.getByTestId("sync-help-away");
    await expect(inSync).toContainText("Help away in the next two weeks");
    await expect(inSync.getByRole("listitem")).toHaveCount(1);
    await expect(inSync).toContainText(`Childcare: ${HELP}`);
    await expect(inSync).toContainText(`Away ${daysText(day(2), day(20))}`);
    await expect(inSync).toContainText("No cover plan yet");
    await expect(inSync).not.toContainText("Cleaning");

    await page.goto("/year");
    const inYear = page.getByTestId("year-help-away").getByRole("listitem");
    await expect(inYear).toHaveText([
      `Childcare: help away ${daysText(day(2), day(20))} · no cover plan yet`,
      `Cleaning: help away ${daysText(day(30), day(31))}`,
    ]);
  });

  test("the server keeps the rules for time away, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const childcare = await postArea(page, me, {
      name: "Childcare",
      helper: HELP,
    });

    for (const body of [
      {},
      { startsOn: day(1) },
      { startsOn: "2027-02-30", endsOn: "2027-03-02" },
      { startsOn: day(5), endsOn: day(4) },
      { startsOn: "2027-01-01", endsOn: "2028-01-02" },
    ])
      expect((await postAway(page, me, childcare, body)).status()).toBe(400);
    expect(
      (
        await postAway(page, me, "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b", {
          startsOn: day(1),
          endsOn: day(2),
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post(`/api/areas/${childcare}/away`, {
          data: { familyId: me.familyId, startsOn: day(1), endsOn: day(2) },
        })
      ).status(),
    ).toBe(401);

    const made = await postAway(page, me, childcare, {
      startsOn: day(1),
      endsOn: day(2),
    });
    expect(made.status()).toBe(201);
    const away = (await made.json()) as { id: string };

    // Someone signed in to a different family.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const them = await session(other);
    const days = { startsOn: day(3), endsOn: day(4) };
    expect((await postAway(other, them, childcare, days)).status()).toBe(404);
    expect(
      (await postAway(other, them, childcare, days, me.familyId)).status(),
    ).toBe(403);
    await other.request.delete(
      `/api/areas/${childcare}/away/${away.id}?familyId=${them.familyId}`,
      { headers: asMe(them) },
    );
    expect(
      (
        await other.request.delete(
          `/api/areas/${childcare}/away/${away.id}?familyId=${me.familyId}`,
          { headers: asMe(them) },
        )
      ).status(),
    ).toBe(403);
    await context.close();

    expect((await areasOf(page, me))[0].away).toEqual([
      { id: away.id, startsOn: day(1), endsOn: day(2) },
    ]);

    // The time away goes with its area.
    await page.request.delete(
      `/api/areas/${childcare}?familyId=${me.familyId}`,
      { headers: asMe(me) },
    );
    const again = await postArea(page, me, { name: "Childcare", helper: HELP });
    expect((await areasOf(page, me)).find((a) => a.id === again)!.away).toEqual(
      [],
    );
  });

  test("time away fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const name = "Mondays, the sleepover and the school run after it";
    const id = await postArea(page, me, {
      name,
      helper: "Grandma, most Mondays, and she sleeps over the night before",
    });
    await postAway(page, me, id, { startsOn: day(40), endsOn: day(400) });
    await postAway(page, me, id, { startsOn: day(-1), endsOn: day(300) });
    await openAreas(page);

    const wideFont = "*{font-family:Verdana,sans-serif !important}";
    await page.addStyleTag({ content: wideFont });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(
        page.getByTestId("area-away").getByRole("listitem"),
      ).toHaveCount(2);
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      for (const button of await page
        .getByRole("main")
        .getByRole("button")
        .all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await page
        .getByRole("button", { name: `Add time away for ${name}` })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "When is the help away?",
      });
      await expect(dialog).toBeVisible();
      // The form slides in: measure it once it has come to rest.
      await expect
        .poll(async () => (await dialog.boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      const box = (await dialog.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(800);
      expect(
        await dialog.evaluate((el) =>
          Math.max(
            ...Array.from(el.querySelectorAll("*:not(.sr-only)")).map(
              (e) => e.scrollWidth - e.clientWidth,
            ),
          ),
        ),
        `the form's own overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      const save = dialog.getByRole("button", { name: "Save time away" });
      expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });
});
