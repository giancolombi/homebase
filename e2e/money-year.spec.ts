import { test, expect, type Page } from "@playwright/test";
import { format } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/money-year.feature

// The year a session held today looks back on: this year in November and
// December, last year the rest of the time.
const NOW = new Date();
const YEAR = NOW.getFullYear() - (NOW.getMonth() >= 10 ? 0 : 1);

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

/** Mark a month's money date done, straight on the server. */
const markMonth = (
  page: Page,
  me: Me,
  month: string,
  numbers: Record<string, number> = {},
  notes = "",
) =>
  page.request.put(`/api/money-dates/${month}`, {
    headers: me.headers,
    data: { familyId: me.familyId, notes, numbers },
  });

const putYear = (
  page: Page,
  me: Me,
  year: string | number,
  data: object,
  familyId = me.familyId,
) =>
  page.request.put(`/api/money-years/${year}`, {
    headers: me.headers,
    data: { familyId, ...data },
  });

const yearsOf = async (page: Page, me: Me) =>
  (
    (await (
      await page.request.get(`/api/money-years?familyId=${me.familyId}`, {
        headers: me.headers,
      })
    ).json()) as { years: { year: number; notes: string; doneAt: string }[] }
  ).years;

const postGoal = (page: Page, me: Me, data: object) =>
  page.request.post("/api/goals", {
    headers: me.headers,
    data: { familyId: me.familyId, year: YEAR + 1, area: "Money", ...data },
  });

const step = (page: Page, n: number) =>
  page.getByTestId(`money-year-step-${n}`);
const status = (page: Page) => page.getByTestId("money-year-status");
const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

async function openMoneyYear(page: Page) {
  await page.goto("/money-year");
  await expect(page.getByTestId("money-year-year")).toHaveText(
    `Looking back at ${YEAR}`,
  );
  await expect(step(page, 5)).toBeVisible();
  await expect(page.getByTestId("money-year-title")).toBeVisible();
}

/** A made-up year: three money dates, and one for the December before. */
async function seedYear(page: Page, me: Me) {
  const months: [string, Record<string, number>, string][] = [
    [`${YEAR - 1}-12-01`, { netWorth: 100_000 }, ""],
    [
      `${YEAR}-01-01`,
      { saved: 1000, netWorth: 101_000, emergencyMonths: 2 },
      "",
    ],
    [
      `${YEAR}-02-01`,
      { saved: -400, netWorth: 100_500 },
      "Pause the gym until spring",
    ],
    [
      `${YEAR}-06-01`,
      {
        saved: 2000,
        netWorth: 108_000,
        emergencyMonths: 3.5,
        businessCash: 9000,
      },
      "Move 500 a month to the house fund",
    ],
  ];
  for (const [month, numbers, notes] of months)
    expect((await markMonth(page, me, month, numbers, notes)).ok()).toBe(true);
}

test.describe("Yearly money session", () => {
  test("the page has five steps for the year looked back on", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openMoneyYear(page);

    for (const [n, title] of [
      [1, `1. ${YEAR} in numbers`],
      [2, "2. What you decided along the way"],
      [3, "3. The full picture"],
      [4, `4. Money goals for ${YEAR + 1}`],
      [5, "5. Wrap up"],
    ] as const)
      await expect(step(page, n).getByRole("heading", { level: 2 })).toHaveText(
        title,
      );
    await expect(page.getByTestId("money-year-step-6")).toHaveCount(0);
    await expect(status(page)).toContainText(
      `Not done yet for ${YEAR}. Five steps, top to bottom.`,
    );

    // Nothing kept yet: say so, and make nothing up.
    await expect(page.getByTestId("money-year-title")).toHaveText(
      `No money dates were done for ${YEAR}`,
    );
    await expect(page.getByTestId("money-year-done")).toHaveText("0 of 12");
    await expect(page.getByTestId("money-year-saved")).toHaveText("–");
    await expect(page.getByTestId("money-year-net-worth")).toHaveText("–");
    await expect(
      page.getByTestId("money-year-chart").locator("svg"),
    ).toHaveCount(0);
    await expect(page.getByTestId("money-year-emergency")).toHaveCount(0);
    await expect(page.getByTestId("money-year-missed")).toHaveCount(0);
    await expect(page.getByTestId("money-year-decisions")).toHaveText(
      `No notes were written at the money dates for ${YEAR}.`,
    );
    await expect(page.getByTestId("money-year-goals")).toHaveText(
      `No money goals yet for ${YEAR + 1}.`,
    );

    // The year it opens on follows the calendar.
    for (const [now, year] of [
      ["2026-12-28T10:00:00", 2026],
      ["2027-01-05T10:00:00", 2026],
      ["2027-10-31T10:00:00", 2026],
      ["2027-11-01T10:00:00", 2027],
    ] as const) {
      await page.clock.setFixedTime(new Date(now));
      await page.goto("/money-year");
      await expect(page.getByTestId("money-year-year")).toHaveText(
        `Looking back at ${year}`,
      );
    }
  });

  test("the year in numbers comes from the monthly money dates", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await seedYear(page, me);
    await openMoneyYear(page);

    await expect(page.getByTestId("money-year-title")).toHaveText(
      "Saved $2,600 over 3 months",
    );
    await expect(page.getByTestId("money-year-done")).toHaveText("3 of 12");
    await expect(page.getByTestId("money-year-saved")).toHaveText("$2,600");
    await expect(page.getByTestId("money-year-net-worth")).toHaveText(
      "$108,000",
    );
    await expect(step(page, 1)).toContainText(
      "+$8,000 from the December money date to the June one",
    );
    await expect(page.getByTestId("money-year-emergency")).toHaveText(
      "3.5 months",
    );
    await expect(page.getByTestId("money-year-business")).toHaveText("$9,000");
    await expect(page.getByTestId("money-year-missed")).toHaveText(
      "No money date for: March, April, May, July, August, September, October, November, December.",
    );

    // The picture: a bar for each month that kept a number, and no others.
    const chart = page.getByTestId("money-year-chart");
    await expect(chart.locator("svg").first()).toBeVisible();
    await expect(chart.locator(".recharts-bar-rectangle path")).toHaveCount(3);
    await expect(chart).toContainText("Spent more than came in");

    // The same numbers as words.
    const row = (month: string) =>
      chart.getByRole("row", { name: new RegExp(`^${month}`) });
    await expect(row("January")).toContainText("$1,000");
    await expect(row("February")).toContainText("-$400");
    await expect(row("March")).toContainText("No money date");
    await expect(row("June")).toContainText("$2,000");

    // Another year has its own numbers.
    await page.getByRole("button", { name: "Previous year" }).click();
    await expect(page.getByTestId("money-year-year")).toHaveText(
      `Looking back at ${YEAR - 1}`,
    );
    await expect(page.getByTestId("money-year-done")).toHaveText("1 of 12");
    await expect(page.getByTestId("money-year-net-worth")).toHaveText(
      "$100,000",
    );
    await expect(step(page, 1)).toContainText("At the December money date");
  });

  test("what we decided along the way, and money goals for the year ahead", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await seedYear(page, me);
    for (const goal of [
      { title: "Fill the house fund" },
      { title: "Raise our prices", area: "Family business" },
      { title: "Run twice a week", area: "Health" },
    ])
      expect((await postGoal(page, me, goal)).ok()).toBe(true);
    await openMoneyYear(page);

    const decided = page.getByTestId("money-year-decisions").locator("li");
    await expect(decided).toHaveCount(2);
    await expect(decided.nth(0)).toContainText("February");
    await expect(decided.nth(0)).toContainText("Pause the gym until spring");
    await expect(decided.nth(1)).toContainText("June");
    await expect(decided.nth(1)).toContainText(
      "Move 500 a month to the house fund",
    );

    const goals = page.getByTestId("money-year-goals");
    await expect(goals.locator("li")).toHaveCount(2);
    await expect(goals).toContainText("Fill the house fund");
    await expect(goals).toContainText("Raise our prices");
    await expect(goals).not.toContainText("Run twice a week");

    await page
      .getByRole("link", { name: `Set money goals for ${YEAR + 1}` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/goals\\?year=${YEAR + 1}$`));
  });

  test("I mark the session done, and the notes are kept", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await openMoneyYear(page);

    const notes = page.getByLabel("What you decided (optional)");
    await notes.fill("Raise the house fund to 800 a month");
    await Promise.all([
      saved(page, "/api/money-years", "PUT"),
      page
        .getByRole("button", { name: `Mark the ${YEAR} money session done` })
        .click(),
    ]);
    await expect(status(page)).toContainText(
      `Done on ${format(new Date(), "EEE, MMM d")}, by you.`,
    );
    const first = (await yearsOf(page, me))[0];
    expect(first).toEqual(
      expect.objectContaining({
        year: YEAR,
        notes: "Raise the house fund to 800 a month",
      }),
    );

    await page.reload();
    await expect(notes).toHaveValue("Raise the house fund to 800 a month");
    await notes.fill("Raise the house fund to 900 a month");
    await Promise.all([
      saved(page, "/api/money-years", "PUT"),
      page.getByRole("button", { name: "Save notes" }).click(),
    ]);
    const again = (await yearsOf(page, me))[0];
    expect(again.notes).toBe("Raise the house fund to 900 a month");
    expect(again.doneAt).toBe(first.doneAt);

    // The next year has its own notes, and shows this year's as last time.
    await page.getByRole("button", { name: "Next year" }).click();
    await expect(page.getByTestId("money-year-year")).toHaveText(
      `Looking back at ${YEAR + 1}`,
    );
    await expect(notes).toHaveValue("");
    await expect(status(page)).toContainText(`From last time, ${YEAR}`);
    await expect(status(page)).toContainText("900 a month");
  });

  test("it is reached from yearly planning and the money date", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.clock.setFixedTime(new Date("2026-12-28T10:00:00"));
    await page.goto("/year");
    await expect(page.getByTestId("year-plan-year")).toHaveText(
      "Planning 2027",
    );
    await page
      .getByTestId("year-step-5")
      .getByRole("link", { name: "Open the yearly money session" })
      .click();
    await expect(page).toHaveURL(/\/money-year\?year=2026$/);
    await expect(page.getByTestId("money-year-year")).toHaveText(
      "Looking back at 2026",
    );

    await page.goto("/money-date");
    const row = page.getByTestId("money-date-year");
    await expect(row).toContainText("Yearly money session");
    await row.click();
    await expect(page).toHaveURL(/\/money-year$/);
    await expect(page.getByTestId("money-year-year")).toHaveText(
      "Looking back at 2026",
    );
  });

  test("other families are kept out", async ({ page, browser }) => {
    await signUpAndOnboard(page);
    const ours = await session(page);
    expect((await putYear(page, ours, YEAR, { notes: "Ours" })).status()).toBe(
      200,
    );

    // The server's own rules.
    for (const year of ["27", "1999", "2101", "next"])
      expect((await putYear(page, ours, year, { notes: "" })).status()).toBe(
        400,
      );
    expect(
      (await putYear(page, ours, YEAR, { notes: "x".repeat(1001) })).status(),
    ).toBe(400);
    expect(
      (
        await page.request.get("/api/money-years", { headers: ours.headers })
      ).status(),
    ).toBe(400);

    // One year's money dates: its own months and the December before.
    for (const month of [
      `${YEAR - 1}-11-01`,
      `${YEAR - 1}-12-01`,
      `${YEAR}-03-01`,
      `${YEAR + 1}-01-01`,
    ])
      expect((await markMonth(page, ours, month)).ok()).toBe(true);
    const yearly = `/api/money-dates?familyId=${ours.familyId}&year=`;
    const got = (await (
      await page.request.get(`${yearly}${YEAR}`, { headers: ours.headers })
    ).json()) as { dates: { month: string }[] };
    expect(got.dates.map((d) => d.month)).toEqual([
      `${YEAR}-03-01`,
      `${YEAR - 1}-12-01`,
    ]);
    expect(
      (
        await page.request.get(`${yearly}soon`, { headers: ours.headers })
      ).status(),
    ).toBe(400);

    const context = await browser.newContext();
    const other = await context.newPage();
    expect(
      (
        await other.request.get(`/api/money-years?familyId=${ours.familyId}`)
      ).status(),
    ).toBe(401);

    await signUpAndOnboard(other);
    const theirs = await session(other);
    expect(
      (
        await other.request.get(`/api/money-years?familyId=${ours.familyId}`, {
          headers: theirs.headers,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await other.request.get(`${yearly}${YEAR}`, {
          headers: theirs.headers,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await putYear(other, theirs, YEAR, { notes: "Theirs" }, ours.familyId)
      ).status(),
    ).toBe(403);
    expect(await yearsOf(other, theirs)).toEqual([]);
    expect((await yearsOf(page, ours))[0].notes).toBe("Ours");
    await context.close();
  });

  test("the page fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const long =
      "Put aside enough each month to replace the roof before the winter after next";
    const unbroken =
      "Averyveryverylongwordwithoutanyspacesatalltoseeifitwraps ".repeat(4);
    await seedYear(page, me);
    expect(
      (
        await markMonth(
          page,
          me,
          `${YEAR}-09-01`,
          { saved: 123_456_789, netWorth: 1_234_567_890 },
          unbroken,
        )
      ).ok(),
    ).toBe(true);
    expect((await postGoal(page, me, { title: long })).ok()).toBe(true);
    expect((await putYear(page, me, YEAR - 1, { notes: unbroken })).ok()).toBe(
      true,
    );

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openMoneyYear(page);
      await expect(page.getByTestId("money-year-goals")).toContainText(long);
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      const sideways = await page.evaluate(() => {
        const wide = (e: Element) => e.scrollWidth - e.clientWidth;
        const main = document.querySelector("main") ?? document.body;
        return Math.max(
          document.documentElement.scrollWidth - window.innerWidth,
          ...Array.from(
            main.querySelectorAll(
              "*:not(.sr-only, .sr-only *, .recharts-responsive-container *)",
            ),
          )
            .filter((e) => !(e instanceof SVGElement))
            .map(wide),
        );
      });
      expect(sideways, `sideways overflow at ${width}px`).toBeLessThanOrEqual(
        1,
      );

      for (const name of [
        `Mark the ${YEAR} money session done`,
        "Previous year",
        "Next year",
      ]) {
        const box = await page.getByRole("button", { name }).boundingBox();
        expect(box!.height, name).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
