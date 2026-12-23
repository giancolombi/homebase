import { test, expect, type Page } from "@playwright/test";
import { addMonths, format, subMonths } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/money-date.feature
//
// Every test seeds its own made-up accounts and transactions for a fresh
// family, dated relative to today: the money date has no fixed dates, so
// neither do the tests.

const today = new Date();
const lastMonth = subMonths(today, 1);
const LAST = format(lastMonth, "MMMM yyyy");
const MONTH = format(lastMonth, "yyyy-MM-01");
const twoBack = subMonths(today, 2);

const STEPS = [
  "1. Last month",
  "2. Where things stand",
  "3. Coming up",
  "4. Savings goals",
  "5. Worth a talk",
  "6. Family business, kept separate",
  "7. Wrap up",
];

/** POST to our API as the signed-in user. */
async function post<T = { id: string }>(
  page: Page,
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  return page.evaluate(
    async ({ path, body }) => {
      const token = localStorage.getItem("homebase-auth-token");
      const familyId = JSON.parse(
        localStorage.getItem("homebase-family-data") ?? "{}",
      ).state?.familyId;
      const res = await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...body, familyId }),
      });
      if (!res.ok) throw new Error(`${path} → ${res.status}`);
      return res.json();
    },
    { path, body },
  );
}

async function addAccount(page: Page, name: string, balance: number) {
  const account = await post(page, "/api/finance/accounts", {
    name,
    institution: "E2E Bank",
    balance,
  });
  return account.id;
}

const addTransaction = (
  page: Page,
  accountId: string,
  date: Date,
  amount: number,
  category: string,
  description: string,
) =>
  post(page, "/api/finance/transactions", {
    accountId,
    date: format(date, "yyyy-MM-dd"),
    amount,
    category,
    description,
  });

/** A saved plan record: a budget line, a planned cost, a goal and so on. */
const planItem = (page: Page, kind: string, data: Record<string, unknown>) =>
  post(page, "/api/planning/items", { kind, data });

/** The 5th of each of the last three full months. */
function lastThreeMonths(): Date[] {
  return [3, 2, 1].map((back) => {
    const month = subMonths(today, back);
    return new Date(month.getFullYear(), month.getMonth(), 5);
  });
}

/**
 * A household with $8,000 take-home, $2,000 rent, $900 groceries and $800
 * entertainment in each of the last three months: $4,300 saved a month.
 * Net worth $30,500, of which $1,500 is card debt.
 */
async function seedHousehold(page: Page) {
  const checking = await addAccount(page, "Joint Checking", 12000);
  const savings = await addAccount(page, "High-Yield Savings", 20000);
  const card = await addAccount(page, "Visa Credit Card", 1500);
  for (const day of lastThreeMonths()) {
    await addTransaction(page, checking, day, 8000, "INCOME", "Payroll");
    await addTransaction(
      page,
      checking,
      day,
      -2000,
      "RENT_AND_UTILITIES",
      "Rent",
    );
    await addTransaction(
      page,
      checking,
      day,
      -900,
      "FOOD_AND_DRINK",
      "Whole Foods",
    );
    await addTransaction(
      page,
      checking,
      day,
      -800,
      "ENTERTAINMENT",
      "Concert tickets",
    );
  }
  return { checking, savings, card };
}

/**
 * A studio that took in $7,000 last month, spent $1,000 and paid $3,000 to
 * the household. Returns the studio's account id; it is household money
 * until it is marked as business.
 */
async function seedStudio(page: Page, checking: string) {
  const studio = await addAccount(page, "Studio Checking", 9000);
  const day = new Date(lastMonth.getFullYear(), lastMonth.getMonth(), 10);
  await addTransaction(page, studio, day, 7000, "INCOME", "Client invoice");
  await addTransaction(
    page,
    studio,
    day,
    -1000,
    "GENERAL_SERVICES",
    "Accounting software",
  );
  await addTransaction(
    page,
    studio,
    day,
    -3000,
    "TRANSFER_OUT",
    "Transfer to Joint Checking",
  );
  await addTransaction(
    page,
    checking,
    day,
    3000,
    "TRANSFER_IN",
    "Transfer from Studio Checking",
  );
  return studio;
}

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
}

const homeRow = (page: Page) => page.getByTestId("home-money-date");
const status = (page: Page) => page.getByTestId("money-date-status");
const step = (page: Page, n: number) => page.getByTestId(`money-step-${n}`);

/** Open the page afresh, so it reads what was just seeded. */
async function openMoneyDate(page: Page) {
  await page.goto("/money-date");
  await expect(
    page.getByRole("heading", { name: "Money date", exact: true }),
  ).toBeVisible();
  await expect(status(page)).toContainText(`Looking at ${LAST}.`);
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
      memberId: store.currentUserId as string,
    };
  });
  return { ...me, headers: { Authorization: `Bearer ${me.token}` } };
}

type Me = Awaited<ReturnType<typeof session>>;

/** Mark a month's money date done, straight on the server. */
const mark = (
  page: Page,
  me: Me,
  month: string,
  data: Record<string, unknown> = {},
  familyId = me.familyId,
) =>
  page.request.put(`/api/money-dates/${month}`, {
    headers: me.headers,
    data: { familyId, ...data },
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

test.describe("Monthly money date", () => {
  test("the money date is offered on Home and has a fixed agenda", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(homeRow(page)).toContainText("Money date");
    await expect(homeRow(page)).toContainText(`${LAST} · Not done yet`);
    await expect(homeRow(page)).toContainText("Start");

    await homeRow(page).click();
    await expect(
      page.getByRole("heading", { name: "Money date", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("page-header")).toContainText(
      "About 45 minutes",
    );
    await expect(status(page)).toContainText(
      `Looking at ${LAST}. Not done yet.`,
    );
    const titles = await page
      .getByRole("main")
      .locator("section[data-testid^='money-step-'] h2")
      .allTextContents();
    expect(titles).toEqual(STEPS);
    await expect(
      page.getByRole("button", { name: "Mark this money date done" }),
    ).toBeVisible();
  });

  test("last month and where things stand are filled in from Finance", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openMoneyDate(page);

    await expect(step(page, 1)).toContainText(LAST);
    await expect(page.getByTestId("money-date-income")).toHaveText("$8,000");
    await expect(page.getByTestId("money-date-spending")).toHaveText("$3,700");
    await expect(page.getByTestId("money-date-saved")).toHaveText("$4,300");
    await expect(step(page, 1)).toContainText("54% of take-home pay");
    // No budget was set, so nothing is said about one.
    await expect(page.getByTestId("money-date-budget")).toHaveCount(0);

    await expect(page.getByTestId("money-date-net-worth")).toHaveText(
      "$30,500",
    );
    await expect(page.getByTestId("money-date-debt")).toHaveText("$1,500");
    await expect(step(page, 2)).toContainText("within quick reach");
  });

  test("with nothing in Finance yet it says so plainly", async ({ page }) => {
    await signUpAndOnboard(page);
    await openMoneyDate(page);

    await expect(step(page, 1)).toContainText(
      `No transactions for ${LAST}. Connect or refresh your accounts in Finance.`,
    );
    await expect(page.getByTestId("money-date-income")).toHaveCount(0);
    await expect(page.getByTestId("money-date-net-worth")).toHaveText("$0");
    await expect(step(page, 3)).toContainText(
      "No big costs planned or expected.",
    );
    await expect(step(page, 4)).toContainText(
      "No savings goals yet. Add one in Finance.",
    );
    await expect(step(page, 6)).toContainText(
      "No account is marked as family business.",
    );
    for (let n = 1; n <= 7; n++) await expect(step(page, n)).toBeVisible();
  });

  test("overspending against the budget is named", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await planItem(page, "budget", {
      category: "groceries",
      monthlyAmount: 500,
    });
    await planItem(page, "budget", {
      category: "entertainment",
      monthlyAmount: 1000,
    });
    await openMoneyDate(page);

    await expect(page.getByTestId("money-date-budget")).toHaveText(
      "Over budget: Groceries by $400.",
    );
  });

  test("coming up and savings goals come from the saved plan", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const { savings } = await seedHousehold(page);
    await planItem(page, "planned_cost", {
      label: "Car insurance",
      category: "car",
      amount: 1200,
      month: format(addMonths(today, 1), "yyyy-MM"),
      repeatsYearly: false,
    });
    await planItem(page, "goal", {
      name: "House deposit",
      kind: "other",
      targetAmount: 40000,
      targetDate: format(addMonths(today, 24), "yyyy-MM-dd"),
      linkedAccountId: savings,
      state: "active",
      startAmount: 20000,
      startDate: format(today, "yyyy-MM-dd"),
    });
    await openMoneyDate(page);

    const costs = step(page, 3).getByRole("listitem");
    await expect(costs.filter({ hasText: "Car insurance" })).toContainText(
      "$1,200",
    );
    await expect(costs.filter({ hasText: "Car insurance" })).toContainText(
      format(addMonths(today, 1), "MMM yyyy"),
    );

    const goal = step(page, 4)
      .getByRole("listitem")
      .filter({ hasText: "House deposit" });
    await expect(goal).toContainText("$20,000 of $40,000");
    await expect(goal.getByRole("progressbar")).toBeVisible();
    await expect(page.getByTestId("money-date-funding")).toContainText(
      "The monthly leftover covers it.",
    );
  });

  test("family business money is kept separate", async ({ page }) => {
    await signUpAndOnboard(page);
    const checking = await addAccount(page, "Joint Checking", 12000);
    const studio = await seedStudio(page, checking);
    await openMoneyDate(page);

    // Until an account is marked as business, everything is household money.
    await expect(page.getByTestId("money-date-net-worth")).toHaveText(
      "$21,000",
    );
    await expect(step(page, 6)).toContainText(
      "No account is marked as family business. Mark one in Finance to see it here.",
    );
    await expect(page.getByTestId("money-date-business-profit")).toHaveCount(0);

    await planItem(page, "account_meta", {
      accountId: studio,
      scope: "business",
    });
    await openMoneyDate(page);
    await expect(step(page, 6)).toContainText(
      "Not counted in the household numbers above",
    );
    await expect(page.getByTestId("money-date-business-profit")).toHaveText(
      "$6,000",
    );
    await expect(page.getByTestId("money-date-business-paid")).toHaveText(
      "$3,000",
    );
    await expect(page.getByTestId("money-date-business-cash")).toHaveText(
      "$9,000",
    );
    await expect(page.getByTestId("money-date-net-worth")).toHaveText(
      "$12,000",
    );
  });

  test("marking the money date done keeps the note", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openMoneyDate(page);
    await expect(page.getByTestId("money-date-net-worth")).toHaveText(
      "$30,500",
    );

    const notes = page.getByLabel("What you decided (optional)");
    const note = "Move 500 a month to the house fund";
    await notes.fill(note);
    const [done] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/money-dates/") &&
          r.request().method() === "PUT",
      ),
      page.getByRole("button", { name: "Mark this money date done" }).click(),
    ]);
    expect(done.ok()).toBe(true);
    await expect(
      page.getByText("Money date marked done", { exact: true }).first(),
    ).toBeVisible();

    const check = async () => {
      await expect(status(page)).toContainText(`Looking at ${LAST}. Done on`);
      await expect(status(page)).toContainText("by you.");
      await expect(notes).toHaveValue(note);
      await expect(
        page.getByRole("button", { name: "Save notes" }),
      ).toBeVisible();
    };
    await check();
    await page.reload();
    await check();

    // The numbers as they stood are kept with it.
    const me = await session(page);
    const kept = await page.request.get(
      `/api/money-dates?familyId=${me.familyId}`,
      { headers: me.headers },
    );
    expect((await kept.json()).dates).toEqual([
      expect.objectContaining({
        month: MONTH,
        notes: note,
        doneBy: me.memberId,
        numbers: expect.objectContaining({
          netWorth: 30500,
          saved: 4300,
          leftover: 4300,
          businessCash: null,
        }),
      }),
    ]);

    await openHome(page);
    await expect(homeRow(page)).toContainText(`${LAST} · Done`);
    await expect(homeRow(page)).toContainText("Open");
  });

  test("next time shows last time's note and what changed", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    const me = await session(page);
    const before = format(twoBack, "yyyy-MM-01");
    const marked = await mark(page, me, before, {
      notes: "Card to zero before the holiday.",
      numbers: { netWorth: 29000 },
    });
    expect(marked.status()).toBe(200);
    await openMoneyDate(page);

    const was = format(twoBack, "MMMM yyyy");
    await expect(status(page)).toContainText("Not done yet.");
    await expect(status(page)).toContainText(`From last time, ${was}`);
    await expect(status(page)).toContainText(
      "Card to zero before the holiday.",
    );
    await expect(step(page, 2)).toContainText(
      `+$1,500 since the money date for ${was}`,
    );
    // This month's own note starts empty.
    await expect(page.getByLabel("What you decided (optional)")).toHaveValue(
      "",
    );
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const read = `/api/money-dates?familyId=${me.familyId}`;
    const mine = async () =>
      (
        (await (
          await page.request.get(read, { headers: me.headers })
        ).json()) as {
          dates: {
            month: string;
            notes: string;
            numbers: Record<string, number | null>;
            doneBy: string | null;
            doneAt: string;
          }[];
        }
      ).dates;
    expect(await mine()).toEqual([]);

    // A money date is named by the first day of its month.
    for (const bad of ["2026-11-02", "2026-11", "2026-13-01", "soon"])
      expect((await mark(page, me, bad)).status(), bad).toBe(400);
    // Its numbers must be amounts, and its note has a limit.
    for (const bad of [
      { numbers: { netWorth: "30500" } },
      { numbers: [1, 2] },
      { numbers: "lots" },
      { notes: "x".repeat(1001) },
      { notes: 7 },
    ])
      expect(
        (await mark(page, me, MONTH, bad)).status(),
        JSON.stringify(bad).slice(0, 40),
      ).toBe(400);
    expect(await mine()).toEqual([]);

    // Marking it done twice changes the note only.
    const first = await mark(page, me, MONTH, {
      notes: " First note ",
      numbers: { netWorth: 30500, saved: null, password: "x" },
    });
    expect(first.status()).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toEqual({
      month: MONTH,
      notes: "First note",
      numbers: { netWorth: 30500, saved: null },
      doneBy: me.memberId,
      doneAt: firstBody.doneAt,
    });
    const second = await mark(page, me, MONTH, {
      notes: "Second note",
      numbers: { netWorth: 1 },
    });
    expect(await second.json()).toEqual({
      ...firstBody,
      notes: "Second note",
    });
    expect(await mine()).toHaveLength(1);

    // Reading and marking both need a sign-in.
    expect((await page.request.get(read)).status()).toBe(401);
    expect(
      (
        await page.request.put(`/api/money-dates/${MONTH}`, {
          data: { familyId: me.familyId, notes: "x" },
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
        await mark(other, them, MONTH, { notes: "Theirs" }, me.familyId)
      ).status(),
    ).toBe(403);
    // Their own money date for the same month is a different row.
    expect((await mark(other, them, MONTH, { notes: "Theirs" })).status()).toBe(
      200,
    );
    await context.close();

    expect((await mine()).map((d) => d.notes)).toEqual(["Second note"]);
  });

  test("the money date fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const { checking, savings } = await seedHousehold(page);
    await addAccount(page, "Home Mortgage", 1250000);
    const studio = await seedStudio(page, checking);
    await planItem(page, "account_meta", {
      accountId: studio,
      scope: "business",
    });
    await planItem(page, "budget", {
      category: "groceries",
      monthlyAmount: 500,
    });
    await planItem(page, "budget", {
      category: "entertainment",
      monthlyAmount: 300,
    });
    await planItem(page, "planned_cost", {
      label: "New roof, gutters and the chimney repair the surveyor asked for",
      category: "home",
      amount: 18500,
      month: format(addMonths(today, 2), "yyyy-MM"),
      repeatsYearly: false,
    });
    await planItem(page, "goal", {
      name: "Six months of costs in the high-yield savings account",
      kind: "emergency_fund",
      targetAmount: 1250000,
      targetDate: format(addMonths(today, 6), "yyyy-MM-dd"),
      linkedAccountId: savings,
      state: "active",
      startAmount: 20000,
      startDate: format(today, "yyyy-MM-dd"),
    });
    const me = await session(page);
    await mark(page, me, format(twoBack, "yyyy-MM-01"), {
      notes:
        "Pay the card to zero before the holiday, then move the same amount to savings every month.",
      numbers: { netWorth: -1300000 },
    });

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openMoneyDate(page);
      await expect(page.getByTestId("money-date-business-cash")).toHaveText(
        "$9,000",
      );
      await expect(page.getByTestId("money-date-budget")).toContainText(
        "Over budget",
      );
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      expect(
        await sidewaysOverflow(page),
        `sideways overflow at ${width}px`,
      ).toBeLessThanOrEqual(1);
      const controls = await page
        .locator("main button:visible, [data-testid='page-header'] a:visible")
        .all();
      expect(controls.length).toBeGreaterThanOrEqual(3);
      for (const control of controls) {
        const box = (await control.boundingBox())!;
        const name =
          (await control.getAttribute("aria-label")) ??
          (await control.innerText());
        expect(box.height, `${name} at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(box.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${name} at ${width}px`).toBeLessThanOrEqual(
          width,
        );
      }
    }
  });
});
