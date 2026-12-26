import { test, expect, type Page } from "@playwright/test";
import { format, subMonths } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/year-plan.feature

// The year a session held today is about: next year from November on.
const NOW = new Date();
const YEAR = NOW.getFullYear() + (NOW.getMonth() >= 10 ? 1 : 0);
const LAST = YEAR - 1;
const LAST_MONTH = format(subMonths(NOW, 1), "MMMM yyyy");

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

const postGoal = (page: Page, me: Me, data: object) =>
  page.request.post("/api/goals", {
    headers: me.headers,
    data: { familyId: me.familyId, year: LAST, area: "Money", ...data },
  });

const goalsOf = async (page: Page, me: Me, year: number) =>
  (
    (await (
      await page.request.get(
        `/api/goals?familyId=${me.familyId}&year=${year}`,
        { headers: me.headers },
      )
    ).json()) as {
      goals: {
        title: string;
        area: string;
        status: string;
        milestones: { text: string; done: boolean }[];
      }[];
    }
  ).goals;

const postArea = (page: Page, me: Me, data: object) =>
  page.request.post("/api/areas", {
    headers: me.headers,
    data: {
      familyId: me.familyId,
      ownerId: me.memberId,
      standard: "",
      helper: "",
      coverId: null,
      coverNote: "",
      ...data,
    },
  });

const putPlan = (
  page: Page,
  me: Me,
  year: string | number,
  data: object,
  familyId = me.familyId,
) =>
  page.request.put(`/api/annual-plans/${year}`, {
    headers: me.headers,
    data: { familyId, ...data },
  });

const plansOf = async (page: Page, me: Me) =>
  (
    (await (
      await page.request.get(`/api/annual-plans?familyId=${me.familyId}`, {
        headers: me.headers,
      })
    ).json()) as { plans: { year: number; notes: string; doneAt: string }[] }
  ).plans;

const step = (page: Page, n: number) => page.getByTestId(`year-step-${n}`);
const status = (page: Page) => page.getByTestId("year-plan-status");
const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

async function openYear(page: Page) {
  await page.goto("/year");
  await expect(page.getByTestId("year-plan-year")).toHaveText(
    `Planning ${YEAR}`,
  );
  await expect(step(page, 7)).toBeVisible();
}

test.describe("Yearly planning", () => {
  test("the page has seven steps for the year being planned", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openYear(page);

    const titles = [
      `1. Look back at ${LAST}`,
      `2. Goals for ${YEAR}`,
      "3. Who owns what, and cover",
      "4. Work hours",
      "5. Money",
      `6. The rhythm for ${YEAR}`,
      "7. Wrap up",
    ];
    for (const [i, title] of titles.entries())
      await expect(
        step(page, i + 1).getByRole("heading", { name: title }),
      ).toBeVisible();
    await expect(page.getByTestId("year-step-8")).toHaveCount(0);
    await expect(status(page)).toContainText(`Not done yet for ${YEAR}.`);
    await expect(page.getByTestId("year-look-back")).toHaveText(
      "No goals were set.",
    );
  });

  test("I look back and carry open goals over", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const steps = [
      { text: "Get three quotes", done: true },
      { text: "", done: false },
      { text: "", done: false },
      { text: "", done: false },
    ];
    for (const goal of [
      { title: "Roof fund", status: "on_track", milestones: steps },
      { title: "Run 5k", status: "off_track", area: "Health" },
      { title: "Pay off the car", status: "done" },
      { title: "Learn piano", status: "dropped", area: "Personal growth" },
    ])
      expect((await postGoal(page, me, goal)).ok()).toBe(true);

    await openYear(page);
    await expect(page.getByTestId("year-look-back")).toHaveText(
      "4 goals: 1 done, 1 on track, 1 off track, 1 let go",
    );
    const open = page.getByTestId("year-still-open").getByRole("listitem");
    await expect(open).toHaveCount(2);
    await expect(open.nth(0)).toContainText("Roof fund");
    await expect(open.nth(1)).toContainText("Run 5k");
    await expect(page.getByTestId("year-goal-gaps")).toContainText("Money");

    await Promise.all([
      saved(page, "/api/goals", "POST"),
      page
        .getByRole("button", { name: `Carry Roof fund over to ${YEAR}` })
        .click(),
    ]);
    await expect(open.nth(0)).toContainText(`In ${YEAR}`);
    await expect(
      page.getByRole("button", { name: `Carry Roof fund over to ${YEAR}` }),
    ).toHaveCount(0);

    // The new year has it, with a fresh start; last year's is as it was.
    expect(await goalsOf(page, me, YEAR)).toEqual([
      expect.objectContaining({
        title: "Roof fund",
        area: "Money",
        status: "on_track",
        milestones: [1, 2, 3, 4].map(() => ({ text: "", done: false })),
      }),
    ]);
    const last = await goalsOf(page, me, LAST);
    expect(last).toHaveLength(4);
    expect(last.find((g) => g.title === "Roof fund")).toEqual(
      expect.objectContaining({ status: "on_track", milestones: steps }),
    );

    await page.reload();
    await expect(open.nth(0)).toContainText(`In ${YEAR}`);
    const gaps = page.getByTestId("year-goal-gaps");
    await expect(gaps).toContainText("Areas with no goal yet: Health");
    await expect(gaps).not.toContainText("Money");
    await expect(
      step(page, 2).getByRole("link", { name: `Set goals for ${YEAR}` }),
    ).toHaveAttribute("href", `/goals?year=${YEAR}`);
  });

  test("who owns what, and cover for when help is away", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    for (const area of [
      { name: "Laundry" },
      { name: "Cleaning", helper: "Cleaner, weekly" },
      {
        name: "Mondays",
        helper: "Grandma",
        coverNote: "Sam takes Mondays off",
      },
    ])
      expect((await postArea(page, me, area)).ok()).toBe(true);

    await openYear(page);
    await expect(page.getByTestId("year-areas")).toHaveText(
      "3 areas · 1 leans on help with no cover plan",
    );
    const help = page.getByTestId("year-help").getByRole("listitem");
    await expect(help).toHaveCount(2);
    await expect(help.nth(0)).toHaveText(
      "Cleaning: Cleaner, weekly. No cover plan yet.",
    );
    await expect(help.nth(1)).toHaveText(
      "Mondays: Grandma. When they are away: Sam takes Mondays off",
    );
    await expect(
      step(page, 3).getByRole("link", { name: "Open who owns what" }),
    ).toHaveAttribute("href", "/areas");
  });

  test("work hours, money and the rhythm are shown as they stand", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await openYear(page);

    await expect(page.getByTestId("year-work")).toHaveText(
      "You: not confirmed yet",
    );
    await expect(page.getByTestId("year-money")).toHaveText(
      `Money date for ${LAST_MONTH}: not done yet`,
    );
    const rhythm = page.getByTestId("year-rhythm").getByRole("listitem");
    await expect(rhythm).toHaveText([
      "Weekly sync: no reminder",
      "Money date: no reminder",
      "Quarterly review: no reminder",
    ]);

    const on = await page.request.put("/api/reminders", {
      headers: me.headers,
      data: {
        familyId: me.familyId,
        timeZone: "UTC",
        settings: {
          weeklySync: { on: true, weekday: 0, hour: 18 },
          moneyDate: { on: false, weekday: 6, hour: 10 },
          review: { on: false, weekday: 6, hour: 10 },
        },
      },
    });
    expect(on.ok()).toBe(true);
    await page.reload();
    await expect(rhythm.nth(0)).toHaveText("Weekly sync: Sundays at 6 pm");
  });

  test("I mark the year planned, and the notes are kept", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await openYear(page);

    const notes = page.getByLabel(`What you decided for ${YEAR} (optional)`);
    await notes.fill("Daycare starts in September");
    await Promise.all([
      saved(page, "/api/annual-plans", "PUT"),
      page.getByRole("button", { name: `Mark ${YEAR} planned` }).click(),
    ]);
    await expect(status(page)).toContainText(
      `Done on ${format(new Date(), "EEE, MMM d")}, by you.`,
    );
    const first = (await plansOf(page, me))[0];
    expect(first).toEqual(
      expect.objectContaining({
        year: YEAR,
        notes: "Daycare starts in September",
      }),
    );

    await page.reload();
    await expect(notes).toHaveValue("Daycare starts in September");
    await notes.fill("Daycare starts in September. Grandma away in March.");
    await Promise.all([
      saved(page, "/api/annual-plans", "PUT"),
      page.getByRole("button", { name: "Save notes" }).click(),
    ]);
    const again = (await plansOf(page, me))[0];
    expect(again.notes).toBe(
      "Daycare starts in September. Grandma away in March.",
    );
    expect(again.doneAt).toBe(first.doneAt);

    // The next year has its own notes, and shows this year's as last time.
    await page.getByRole("button", { name: "Next year" }).click();
    await expect(page.getByTestId("year-plan-year")).toHaveText(
      `Planning ${YEAR + 1}`,
    );
    await expect(
      page.getByLabel(`What you decided for ${YEAR + 1} (optional)`),
    ).toHaveValue("");
    await expect(status(page)).toContainText(`From last time, ${YEAR}`);
    await expect(status(page)).toContainText("Grandma away in March.");
  });

  test("Home offers yearly planning from November through January", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.clock.setFixedTime(new Date("2026-12-26T10:00:00"));
    await page.goto("/home");
    const row = page.getByTestId("home-year");
    await expect(row).toContainText("Yearly planning");
    await expect(row).toContainText("2027 · Not done yet");
    await row.click();
    await expect(page).toHaveURL(/\/year$/);
    await expect(page.getByTestId("year-plan-year")).toHaveText(
      "Planning 2027",
    );

    await page.clock.setFixedTime(new Date("2027-06-15T10:00:00"));
    await page.goto("/home");
    await expect(page.getByTestId("home-goals")).toBeVisible();
    await expect(page.getByTestId("home-year")).toHaveCount(0);
    await page.goto("/goals");
    await expect(page.getByTestId("goals-year-plan")).toHaveAttribute(
      "href",
      "/year",
    );
  });

  test("other families are kept out", async ({ page, browser }) => {
    await signUpAndOnboard(page);
    const ours = await session(page);
    expect((await putPlan(page, ours, YEAR, { notes: "Ours" })).status()).toBe(
      200,
    );

    // The server's own rules.
    for (const year of ["27", "1999", "2101", "next"])
      expect((await putPlan(page, ours, year, { notes: "" })).status()).toBe(
        400,
      );
    expect(
      (await putPlan(page, ours, YEAR, { notes: "x".repeat(1001) })).status(),
    ).toBe(400);
    expect(
      (
        await page.request.get("/api/annual-plans", { headers: ours.headers })
      ).status(),
    ).toBe(400);

    const context = await browser.newContext();
    const other = await context.newPage();
    expect(
      (
        await other.request.get(`/api/annual-plans?familyId=${ours.familyId}`)
      ).status(),
    ).toBe(401);

    await signUpAndOnboard(other);
    const theirs = await session(other);
    expect(
      (
        await other.request.get(`/api/annual-plans?familyId=${ours.familyId}`, {
          headers: theirs.headers,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await putPlan(other, theirs, YEAR, { notes: "Theirs" }, ours.familyId)
      ).status(),
    ).toBe(403);
    expect(await plansOf(other, theirs)).toEqual([]);
    expect((await plansOf(page, ours))[0].notes).toBe("Ours");
    await context.close();
  });

  test("the page fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const long =
      "Put aside enough each month to replace the roof before the winter after next";
    expect(
      (await postGoal(page, me, { title: long, status: "off_track" })).ok(),
    ).toBe(true);
    expect(
      (
        await postArea(page, me, {
          name: "Mondays and the sleepover",
          helper: "Grandma, most Mondays, with a sleepover the night before",
          coverNote:
            "Whoever has the lighter Monday takes the morning; swap week by week",
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await putPlan(page, me, LAST, {
          notes:
            "Averyveryverylongwordwithoutanyspacesatalltoseeifitwraps ".repeat(
              4,
            ),
        })
      ).ok(),
    ).toBe(true);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openYear(page);
      await expect(page.getByTestId("year-still-open")).toContainText(long);
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      const sideways = await page.evaluate(() => {
        const wide = (e: Element) => e.scrollWidth - e.clientWidth;
        const main = document.querySelector("main") ?? document.body;
        return Math.max(
          document.documentElement.scrollWidth - window.innerWidth,
          ...Array.from(main.querySelectorAll("*")).map(wide),
        );
      });
      expect(sideways, `sideways overflow at ${width}px`).toBeLessThanOrEqual(
        1,
      );

      for (const name of [
        `Carry ${long} over to ${YEAR}`,
        `Mark ${YEAR} planned`,
      ]) {
        const box = await page.getByRole("button", { name }).boundingBox();
        expect(box!.height, name).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
