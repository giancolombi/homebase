import { test, expect, type Page } from "@playwright/test";
import { addMonths, format, startOfQuarter, subMonths } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/money-dashboard.feature.
//
// Every test seeds its own accounts and transactions for a fresh family,
// dated relative to today — the dashboard has no fixed dates, so neither do
// the tests.

const today = new Date();
const lastMonth = subMonths(today, 1);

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

async function addTransaction(
  page: Page,
  accountId: string,
  date: Date,
  amount: number,
  category: string,
  description: string,
) {
  await post(page, "/api/finance/transactions", {
    accountId,
    date: format(date, "yyyy-MM-dd"),
    amount,
    category,
    description,
  });
}

/** The 5th of each of the last three full months. */
function lastThreeMonths(): Date[] {
  return [3, 2, 1].map((back) => {
    const month = subMonths(today, back);
    return new Date(month.getFullYear(), month.getMonth(), 5);
  });
}

/**
 * A household with $8,000 take-home, $2,000 rent, $900 groceries and $800
 * entertainment in each of the last three months: leftover $4,300.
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

/** Sections start closed; open them all to check their detail. */
async function openSections(page: Page) {
  for (let n = 1; n <= 8; n++) {
    const section = page.getByTestId(`money-section-${n}`);
    if ((await section.getAttribute("data-state")) !== "open") {
      await section.locator("h3 button").click();
    }
  }
}

async function openDashboard(page: Page, view = "Monthly money date") {
  await page.goto("/finance");
  await expect(
    page.getByRole("tab", { name: "Money dashboard" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("radio", { name: view }).click();
  await openSections(page);
}

async function choose(page: Page, label: string, option: string | RegExp) {
  await page.getByLabel(label).click();
  await page.getByRole("option", { name: option }).click();
}

test.describe("Family money dashboard", () => {
  test("opens on the dashboard with three views and eight sections", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await page.goto("/finance");

    await expect(
      page.getByRole("tab", { name: "Money dashboard" }),
    ).toHaveAttribute("aria-selected", "true");

    // Annual planning opens by default at year end, the money date otherwise.
    const defaultView =
      today.getMonth() === 11 ? "Annual planning" : "Monthly money date";
    await expect(
      page.getByRole("radio", { name: defaultView }),
    ).toHaveAttribute("aria-checked", "true");

    const headings = await page
      .getByRole("main")
      .locator("[data-section-title]")
      .allTextContents();
    expect(headings).toEqual([
      "1. Where we stand today",
      "2. How the period went",
      "3. Monthly cash flow",
      "4. Big costs coming up",
      "5. Goals tracker",
      "6. Protection checklist",
      "7. Family business, kept separate",
      "8. Year-end snapshot",
    ]);

    // The short version is on top; sections stay closed until opened.
    await expect(page.getByTestId("glance-net-worth")).toHaveText("$30,500");
    await expect(page.getByTestId("glance-leftover")).toHaveText("$4,300");
    // One picture carries the headline: what comes in, goes out, is left.
    await expect(page.getByTestId("flow-title")).toHaveText(
      "$4,300 is left over each month",
    );
    await expect(page.getByTestId("net-worth")).toHaveCount(0);
    await page.getByTestId("money-section-1").locator("h3 button").click();
    await expect(page.getByTestId("net-worth")).toHaveText("$30,500");

    // Each view works its period out from today's date.
    const period = page.getByTestId("view-period");
    await page.getByRole("radio", { name: "Monthly money date" }).click();
    await expect(period).toContainText(format(lastMonth, "MMMM yyyy"));
    await expect(period).toContainText(
      format(subMonths(lastMonth, 12), "MMMM yyyy"),
    );

    const lastQuarter = subMonths(startOfQuarter(today), 3);
    await page.getByRole("radio", { name: "Quarterly review" }).click();
    await expect(period).toContainText(format(lastQuarter, "QQQ yyyy"));

    await page.getByRole("radio", { name: "Annual planning" }).click();
    await expect(period).toContainText(`${today.getFullYear()}`);
    await expect(period).toContainText(`${today.getFullYear() - 1}`);
  });

  test("shows where we stand, the monthly leftover and things worth a talk", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    const main = page.getByRole("main");

    // Saved and invested ($12,000 + $20,000) minus the $1,500 card.
    await expect(page.getByTestId("net-worth")).toHaveText("$30,500");
    await expect(
      main.getByText("High-yield savings", { exact: true }),
    ).toBeVisible();
    // $32,000 within reach over $2,900 of essential costs a month.
    await expect(page.getByTestId("emergency-months")).toHaveText("11.0");

    // $8,000 take-home − $2,000 fixed bills − $1,700 flexible spending.
    await expect(page.getByTestId("monthly-leftover")).toHaveText("$4,300");
    await expect(page.getByTestId("savings-rate")).toHaveText("54%");

    await expect(main.getByText("Worth a talk")).toBeVisible();
    await expect(main.getByText(/of cash is sitting idle/)).toBeVisible();

    // A debt's interest rate and minimum payment are ours to fill in.
    await page
      .getByRole("button", { name: "Settings for Visa Credit Card" })
      .first()
      .click();
    await page.getByLabel("Interest rate (% a year)").fill("24.9");
    await page.getByLabel("Minimum payment a month").fill("45");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const debtRow = main.getByRole("row", { name: /Visa Credit Card/ });
    await expect(debtRow).toContainText("24.9%");
    await expect(debtRow).toContainText("$45");
    await expect(
      main.getByText("Visa Credit Card charges 24.9% interest"),
    ).toBeVisible();
  });

  test("flags overspends and underspends against a saved budget", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);

    await page.getByRole("button", { name: "Set a budget" }).click();
    await page.getByLabel(/^Groceries/).fill("700");
    await page.getByLabel(/^Entertainment/).fill("1000");
    await page.getByRole("button", { name: "Save budget" }).click();

    const groceries = page.getByTestId("budget-row-groceries");
    const entertainment = page.getByTestId("budget-row-entertainment");
    await expect(groceries).toContainText("$200 over");
    await expect(entertainment).toContainText("$200 under");

    // The budget is saved for the family, not just this visit.
    await page.reload();
    await page.getByRole("radio", { name: "Monthly money date" }).click();
    await openSections(page);
    await expect(groceries).toContainText("$200 over");
    await expect(
      page.getByRole("button", { name: "Edit budget" }),
    ).toBeVisible();
  });

  test("works out goals, warns when they don't fit, and keeps a history", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    const targetDate = format(addMonths(today, 12), "yyyy-MM-dd");

    // $120,000 in 12 months with nothing saved: $10,000 a month.
    await page.getByRole("button", { name: "Add a goal" }).click();
    await page.getByLabel("Goal", { exact: true }).fill("House deposit");
    await page.getByLabel("Target amount").fill("120000");
    await page.getByLabel("Target date").fill(targetDate);
    await page.getByRole("button", { name: "Save goal" }).click();

    const house = page.getByTestId("goal-row-House deposit");
    await expect(house).toContainText("$10,000");
    await expect(house).toContainText("Medium (1 to 5 years)");
    await expect(house).toContainText("On track");

    // An emergency fund linked to savings follows that balance.
    await page.getByRole("button", { name: "Add a goal" }).click();
    await page.getByLabel("Goal", { exact: true }).fill("Rainy day fund");
    await choose(page, "What kind of goal?", "Emergency fund");
    await page.getByLabel("Target amount").fill("26000");
    await page.getByLabel("Target date").fill(targetDate);
    await choose(page, "Linked account", /High-Yield Savings/);
    await page.getByRole("button", { name: "Save goal" }).click();

    const rainy = page.getByTestId("goal-row-Rainy day fund");
    await expect(rainy).toContainText("$20,000");
    await expect(rainy).toContainText("$500");
    await expect(rainy).toContainText("High-Yield Savings");

    // $10,500 needed against $4,300 left over.
    await expect(page.getByTestId("goals-total")).toHaveText("$10,500");
    await expect(page.getByTestId("flow-title")).toHaveText(
      "Goals need $6,200 a month more than is left over",
    );
    const warning = page.getByRole("alert").filter({ hasText: "Goals cost" });
    await expect(warning).toContainText(
      "Goals cost $6,200 a month more than the leftover.",
    );
    await expect(warning).toContainText("1. Rainy day fund");
    await expect(warning).toContainText("2. House deposit");

    // Finished goals leave the tracker and stay in the history.
    await page
      .getByRole("button", { name: "Mark House deposit as done" })
      .click();
    await expect(house).toHaveCount(0);
    await expect(warning).toHaveCount(0);
    await expect(page.getByTestId("goals-total")).toHaveText("$500");

    await page.reload();
    await openSections(page);
    await page.getByRole("button", { name: /Show goal history \(1\)/ }).click();
    await expect(page.getByText(/^Done on /)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reopen House deposit" }),
    ).toBeVisible();
  });

  // A bill spotted in last year's history is a guess. It stays out of our
  // list and the total until we add it, and a dismissed one stays gone.
  test("last year's bills are suggestions we can add or dismiss", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const { checking } = await seedHousehold(page);
    await addTransaction(
      page,
      checking,
      subMonths(today, 11),
      -1400,
      "GENERAL_SERVICES",
      "State Farm annual premium",
    );
    await addTransaction(
      page,
      checking,
      subMonths(today, 10),
      -600,
      "GOVERNMENT_AND_NON_PROFIT",
      "IRS estimated tax",
    );
    await openDashboard(page);
    const section = page.getByTestId("money-section-4");
    const suggestions = section.getByRole("button", {
      name: /from last year may come round again/,
    });
    const bills = section.getByRole("list", { name: "Bills from last year" });

    // Neither bill is in our list or the total.
    await expect(page.getByTestId("upcoming-total")).toHaveCount(0);
    await expect(suggestions).toHaveText(
      "2 bills from last year may come round again",
    );
    await suggestions.click();
    await expect(bills.getByRole("listitem")).toHaveCount(2);

    // Dismiss one.
    await section
      .getByRole("button", { name: "Dismiss State Farm annual premium" })
      .click();
    await expect(bills.getByRole("listitem")).toHaveCount(1);

    // Add the other: the form opens filled in, and the cost becomes ours.
    await section
      .getByRole("button", { name: "Add IRS estimated tax to our costs" })
      .click();
    await expect(page.getByLabel("What is it?")).toHaveValue(
      "IRS estimated tax",
    );
    await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("600");
    await page.getByRole("button", { name: "Save cost" }).click();
    await expect(page.getByTestId("upcoming-total")).toHaveText("$600");
    await expect(suggestions).toHaveCount(0);

    // Both choices are still there after a reload.
    await openDashboard(page);
    await expect(page.getByTestId("upcoming-total")).toHaveText("$600");
    await expect(suggestions).toHaveCount(0);
  });

  test("keeps our own upcoming costs and the protection checklist", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    const main = page.getByRole("main");
    const tripMonth = addMonths(today, 2);

    await page.getByRole("button", { name: "Add a cost" }).click();
    await page.getByLabel("What is it?").fill("Summer trip");
    await page.getByLabel("Amount", { exact: true }).fill("3000");
    await page
      .getByLabel("Month", { exact: true })
      .fill(format(tripMonth, "yyyy-MM"));
    await page.getByRole("button", { name: "Save cost" }).click();

    const trip = main.getByRole("row", { name: /Summer trip/ });
    await expect(trip).toContainText(format(tripMonth, "MMM yyyy"));
    await expect(trip).toContainText("$3,000");
    await expect(page.getByTestId("upcoming-total")).toHaveText("$3,000");

    // Protection items start as missing and never reviewed.
    const life = page.locator('[data-testid^="protection-life:"]').first();
    await expect(life).toContainText("Missing");
    await expect(life).toContainText("Never reviewed");

    await life.getByRole("button", { name: /^Update / }).click();
    await choose(page, "Where does this stand?", "Done");
    await page.getByLabel("Coverage amount").fill("500000");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(life).toContainText("Done");
    await expect(life).toContainText("$500,000 of cover");
    await expect(life).toContainText(
      `Last reviewed ${format(today, "MMM d, yyyy")}`,
    );

    // Both are saved for the family.
    await page.reload();
    await openSections(page);
    await expect(main.getByRole("row", { name: /Summer trip/ })).toBeVisible();
    await expect(life).toContainText("$500,000 of cover");
  });

  test("keeps family business money separate from the household", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const checking = await addAccount(page, "Joint Checking", 12000);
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
    await openDashboard(page);
    const main = page.getByRole("main");

    // Until we say otherwise, every account is household money.
    await expect(page.getByTestId("net-worth")).toHaveText("$21,000");
    await expect(main.getByText(/No business accounts yet/)).toBeVisible();

    await page
      .getByRole("button", { name: "Settings for Studio Checking" })
      .click();
    await choose(page, "Whose money is this?", "Family business");
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect(page.getByTestId("net-worth")).toHaveText("$12,000");
    await expect(page.getByTestId("business-revenue")).toHaveText("$7,000");
    const business = page.getByTestId("money-section-7");
    await expect(business.getByRole("row", { name: /Costs/ })).toContainText(
      "$1,000",
    );
    await expect(business.getByRole("row", { name: /Profit/ })).toContainText(
      "$6,000",
    );
    // The transfer is pay to the household, not a business cost.
    await expect(
      business.getByText(
        `Paid to the household, ${format(lastMonth, "MMMM yyyy")}`,
      ),
    ).toBeVisible();
    await expect(business.getByText("Business cash on hand")).toBeVisible();

    await page.getByLabel("Target for the year").fill("60000");
    await page.getByRole("button", { name: "Save target" }).click();
    // Last month is in the previous year when the test runs in January.
    const paidThisYear =
      lastMonth.getFullYear() === today.getFullYear() ? "$3,000" : "$0";
    await expect(page.getByTestId("business-progress")).toContainText(
      `${paidThisYear} of $60,000 paid so far`,
    );
  });

  test("saves a year-end snapshot to look back on", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page, "Annual planning");
    const year = today.getFullYear();

    await page.getByRole("button", { name: `Save ${year} snapshot` }).click();
    const row = page.getByTestId(`snapshot-${year}`);
    await expect(row).toContainText("$30,500");
    await expect(row).toContainText(format(today, "MMM d, yyyy"));

    await row.getByRole("button", { name: "See numbers" }).click();
    await expect(page.getByText("Where we stood")).toBeVisible();

    await page.reload();
    await openSections(page);
    await expect(page.getByTestId(`snapshot-${year}`)).toContainText("$30,500");
    await expect(
      page.getByRole("button", { name: `Update ${year} snapshot` }),
    ).toBeVisible();
  });

  test("the debts table fits a phone screen", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    await page
      .getByRole("button", { name: "Settings for Visa Credit Card" })
      .first()
      .click();
    await page.getByLabel("Interest rate (% a year)").fill("24.9");
    await page.getByLabel("Minimum payment a month").fill("45");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const debt = page
      .getByRole("main")
      .getByRole("row", { name: /Visa Credit Card/ });
    await expect(debt).toContainText("24.9%");
    const rateColumn = page.getByRole("columnheader", {
      name: "Interest rate",
    });
    const rateUnderName = debt.getByText("Rate 24.9%");

    // On a wide screen the rate and the payment have their own columns.
    await expect(rateColumn).toBeVisible();
    await expect(rateUnderName).toBeHidden();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openDashboard(page);
      // On a phone they sit under the name, and nothing scrolls sideways.
      await expect(rateUnderName).toBeVisible();
      await expect(debt.getByText("Minimum $45")).toBeVisible();
      await expect(rateColumn).toBeHidden();
      await expect
        .poll(() =>
          debt.evaluate((row) => {
            const frame = row.closest("table")!.parentElement!;
            return frame.scrollWidth - frame.clientWidth;
          }),
        )
        .toBe(0);
    }
  });

  test("the spending table fits a phone screen", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    await page.getByRole("button", { name: "Set a budget" }).click();
    await page.getByLabel(/^Groceries/).fill("700");
    await page.getByRole("button", { name: "Save budget" }).click();
    const groceries = page.getByTestId("budget-row-groceries");
    await expect(groceries).toContainText("$200 over");
    const budgetColumn = page.getByRole("columnheader", { name: "Budget" });
    const budgetUnderName = groceries.getByText("Budget $700");

    // On a wide screen the budget has its own column.
    await expect(budgetColumn).toBeVisible();
    await expect(budgetUnderName).toBeHidden();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openDashboard(page);
      // On a phone it sits under the name, and nothing scrolls sideways.
      await expect(budgetUnderName).toBeVisible();
      await expect(budgetColumn).toBeHidden();
      await expect
        .poll(() =>
          groceries.evaluate((row) => {
            const frame = row.closest("table")!.parentElement!;
            return frame.scrollWidth - frame.clientWidth;
          }),
        )
        .toBe(0);
    }
  });

  test("lets us move a payee to the right category", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    const entertainment = page.getByTestId("budget-row-entertainment");
    await expect(entertainment).toContainText("$800");
    await expect(page.getByTestId("budget-row-travel")).toHaveCount(0);

    // Opening a category shows who the money went to.
    await entertainment.getByRole("button", { name: "Entertainment" }).click();
    const paid = page.getByRole("list", { name: "Entertainment: who we paid" });
    await expect(paid.getByRole("listitem")).toHaveCount(1);
    await expect(paid.getByRole("listitem")).toContainText("Concert tickets");
    await expect(paid.getByRole("listitem")).toContainText("$800");

    await paid
      .getByRole("combobox", { name: "Category for Concert tickets" })
      .click();
    await page.getByRole("option", { name: "Travel", exact: true }).click();
    await expect(page.getByTestId("budget-row-travel")).toContainText("$800");
    await expect(entertainment).toHaveCount(0);

    // The choice is saved with the family's plan.
    await openDashboard(page);
    await expect(page.getByTestId("budget-row-travel")).toContainText("$800");
    await expect(entertainment).toHaveCount(0);
  });

  test('groups "Worth a talk" lines and lets us dismiss them', async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await addAccount(page, "Car Loan", 9000);
    await openDashboard(page);
    const main = page.getByRole("main");
    const talk = main.getByRole("list", { name: "Worth a talk" });

    // The card and the car loan have no interest rate: one line, not two.
    const rates = talk.getByText("Add the interest rate for 2 debts");
    await expect(rates).toBeVisible();
    await expect(talk.getByText(/Add the interest rate for \w+ /)).toHaveCount(
      1,
    );

    const idle = main.getByText(/of cash is sitting idle/);
    await expect(idle).toBeVisible();
    await main
      .getByRole("button", { name: /^Dismiss: About .* is sitting idle$/ })
      .click();
    await expect(idle).toHaveCount(0);

    // It stays away after a reload, until we ask for it back.
    await page.reload();
    await expect(rates).toBeVisible();
    await expect(idle).toHaveCount(0);
    await main
      .getByRole("button", { name: /1 "Worth a talk" line dismissed/ })
      .click();
    await expect(idle).toBeVisible();
  });

  test("does not count transfers or card payments as expenses", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const { checking, savings, card } = await seedHousehold(page);
    const day = lastThreeMonths()[2];
    await addTransaction(
      page,
      checking,
      day,
      -500,
      "TRANSFER_OUT",
      "Transfer to savings",
    );
    await addTransaction(
      page,
      savings,
      day,
      500,
      "TRANSFER_IN",
      "Transfer from checking",
    );
    await addTransaction(
      page,
      checking,
      day,
      -700,
      "LOAN_PAYMENTS",
      "Visa card payment",
    );
    await addTransaction(
      page,
      card,
      day,
      700,
      "LOAN_PAYMENTS",
      "Payment thank you",
    );
    await openDashboard(page);
    const main = page.getByRole("main");

    // The payment to the hand-added card is not a bill: still $4,300 left.
    await expect(page.getByTestId("monthly-leftover")).toHaveText("$4,300");

    await page.getByRole("tab", { name: "Accounts and spending" }).click();
    await expect(
      main.getByRole("button", { name: /Food and drink/ }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: /Transfers out/ }),
    ).toHaveCount(0);
    await expect(
      main.getByRole("button", { name: /Loan payments/ }),
    ).toHaveCount(0);
  });

  test("shows plain words instead of bank codes", async ({ page }) => {
    await signUpAndOnboard(page);
    await seedHousehold(page);
    await openDashboard(page);
    const main = page.getByRole("main");
    const bankCode = /\b[A-Z]{3,}(_[A-Z]+)+\b/;

    await expect(page.getByTestId("budget-row-groceries")).toContainText(
      "Groceries",
    );
    await expect(main.getByText(bankCode)).toHaveCount(0);

    await page.getByRole("tab", { name: "Accounts and spending" }).click();
    await expect(
      main.getByRole("button", { name: /Food and drink/ }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: /Rent and utilities/ }),
    ).toBeVisible();
    await expect(main.getByText(bankCode)).toHaveCount(0);
  });
});
