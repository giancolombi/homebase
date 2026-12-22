import type { BankAccount, FamilyMember, Transaction } from "@/types/family";
import type { Goal } from "@/types/planning";
import { accountTypeLabel, categoryLabel, humanize, money } from "@/lib/labels";
import {
  inferGroup,
  netWorthHistory,
  resolveAccounts,
} from "@/lib/planning/accounts";
import {
  compareToBudget,
  monthlyAverage,
  payeesByCategory,
  summarize,
  upcomingCosts,
} from "@/lib/planning/cashflow";
import {
  budgetCategoryFor,
  classifyTransactions,
} from "@/lib/planning/classify";
import { getPeriods, monthsElapsed } from "@/lib/planning/dates";
import { fundingPlan, goalProgress } from "@/lib/planning/goals";
import {
  buildDashboard,
  flagKey,
  protectionRows,
  snapshotNumbers,
} from "@/lib/planning/model";

// Tests pin "today" so they are repeatable; the app always passes new Date().
const TODAY = new Date(2031, 4, 20); // 20 May 2031
const TODAY_DAY = "2031-05-20";

let nextId = 0;
function tx(
  accountId: string,
  date: string,
  amount: number,
  category: string,
  description = category,
  extra: Partial<Transaction> = {},
): Transaction {
  nextId += 1;
  return {
    id: `t${nextId}`,
    accountId,
    date,
    amount,
    category,
    description,
    ...extra,
  };
}

function account(
  id: string,
  name: string,
  balance: number,
  extra: Partial<BankAccount> = {},
): BankAccount {
  return {
    id,
    name,
    institution: "Test Bank",
    balance,
    isFeatured: false,
    monthlyBalances: [],
    ...extra,
  };
}

const checking = account("chk", "Joint Checking", 6000, {
  accountType: "depository",
  accountSubtype: "checking",
});
const card = account("card", "Rewards Card", 1200, {
  accountType: "credit",
  accountSubtype: "credit card",
});
const mortgage = account("mtg", "Home Loan", 250000, {
  accountType: "loan",
  accountSubtype: "mortgage",
});
const bizChecking = account("biz", "Studio Checking", 9000, {
  accountType: "depository",
  accountSubtype: "checking",
});
const brokerage = account("brk", "Brokerage", 40000, {
  accountType: "investment",
  accountSubtype: "brokerage",
});

describe("plain-English labels", () => {
  it("turns bank codes into words", () => {
    expect(categoryLabel("FOOD_AND_DRINK")).toBe("Food and drink");
    expect(categoryLabel("RENT_AND_UTILITIES")).toBe("Rent and utilities");
    expect(categoryLabel("GENERAL_MERCHANDISE")).toBe("Shopping");
  });

  it("gives unknown codes a readable fallback and leaves words alone", () => {
    expect(categoryLabel("PET_SUPPLIES_AND_VET")).toBe("Pet supplies and vet");
    expect(humanize("Health & Fitness")).toBe("Health & Fitness");
    expect(categoryLabel("")).toBe("Uncategorized");
  });

  it("names account types the way people do", () => {
    expect(accountTypeLabel("investment", "401k")).toBe("401(k)");
    expect(accountTypeLabel("depository", "money market")).toBe("Money market");
    expect(accountTypeLabel("loan", null)).toBe("Loan");
  });

  it("formats money in whole dollars with the sign first", () => {
    expect(money(1234.4)).toBe("$1,234");
    expect(money(-50)).toBe("-$50");
  });
});

describe("periods are derived from today", () => {
  it("annual: this calendar year against last", () => {
    const p = getPeriods("annual", TODAY);
    expect(p.primary).toMatchObject({ start: "2031-01-01", end: "2031-12-31" });
    expect(p.comparison).toMatchObject({
      start: "2030-01-01",
      end: "2030-12-31",
    });
    expect(p.nextYear).toBe(2032);
  });

  it("quarterly: the latest finished quarter, plus the year to date", () => {
    const p = getPeriods("quarterly", TODAY);
    expect(p.primary).toMatchObject({
      start: "2031-01-01",
      end: "2031-03-31",
      label: "Q1 2031",
    });
    expect(p.comparison.label).toBe("Q1 2030");
    expect(p.ytd).toMatchObject({ start: "2031-01-01", end: TODAY_DAY });
    expect(p.ytdComparison).toMatchObject({
      start: "2030-01-01",
      end: "2030-05-20",
    });
  });

  it("quarterly in January looks back to last year's fourth quarter", () => {
    const p = getPeriods("quarterly", new Date(2031, 0, 10));
    expect(p.primary).toMatchObject({
      start: "2030-10-01",
      end: "2030-12-31",
      label: "Q4 2030",
    });
  });

  it("monthly: last month, and December when today is in January", () => {
    expect(getPeriods("monthly", TODAY).primary).toMatchObject({
      start: "2031-04-01",
      end: "2031-04-30",
      label: "April 2031",
    });
    expect(getPeriods("monthly", new Date(2031, 0, 5)).primary.label).toBe(
      "December 2030",
    );
  });

  it("scales a budget by the months that have happened", () => {
    const year = getPeriods("annual", TODAY).primary;
    // January to May: the month in progress counts in full.
    expect(monthsElapsed(year, TODAY_DAY)).toBe(5);
    expect(monthsElapsed(getPeriods("monthly", TODAY).primary, TODAY_DAY)).toBe(
      1,
    );
  });
});

describe("account groups", () => {
  it("groups by what the bank reports", () => {
    expect(inferGroup(checking)).toBe("cash");
    expect(inferGroup(card)).toBe("debt");
    expect(inferGroup(brokerage)).toBe("brokerage");
    expect(
      inferGroup({
        name: "x",
        accountType: "investment",
        accountSubtype: "401k",
      }),
    ).toBe("retirement");
    expect(
      inferGroup({
        name: "x",
        accountType: "investment",
        accountSubtype: "529",
      }),
    ).toBe("education");
    expect(
      inferGroup({
        name: "x",
        accountType: "depository",
        accountSubtype: "money market",
      }),
    ).toBe("hysa");
  });

  it("lets the family override the group and mark business accounts", () => {
    const [a] = resolveAccounts(
      [checking],
      [{ accountId: "chk", group: "hysa", scope: "business" }],
    );
    expect(a.group).toBe("hysa");
    expect(a.scope).toBe("business");
  });

  it("uses the lender's rate and payment unless we typed our own", () => {
    const reported = { ...mortgage, interestRate: 3.99, minimumPayment: 3141 };
    const [fromLender] = resolveAccounts([reported], []);
    expect(fromLender.apr).toBe(3.99);
    expect(fromLender.minPayment).toBe(3141);

    const [typed] = resolveAccounts(
      [reported],
      [{ accountId: "mtg", apr: 4.25, minPayment: 3200 }],
    );
    expect(typed.apr).toBe(4.25);
    expect(typed.minPayment).toBe(3200);

    const [unknown] = resolveAccounts([card], []);
    expect(unknown.apr).toBeUndefined();
  });
});

describe("classifying transactions", () => {
  const accounts = resolveAccounts(
    [checking, card, mortgage, bizChecking],
    [{ accountId: "biz", scope: "business" }],
  );

  it("splits groceries from dining and spots fixed bills", () => {
    expect(
      budgetCategoryFor(
        tx("chk", "2031-04-02", -80, "FOOD_AND_DRINK", "x", {
          categoryDetailed: "FOOD_AND_DRINK_GROCERIES",
        }),
      ),
    ).toBe("groceries");
    expect(
      budgetCategoryFor(
        tx("chk", "2031-04-02", -40, "FOOD_AND_DRINK", "Thai Palace"),
      ),
    ).toBe("dining");
    expect(
      budgetCategoryFor(
        tx("chk", "2031-04-02", -120, "GENERAL_SERVICES", "GEICO AUTO"),
      ),
    ).toBe("insurance");
    expect(
      budgetCategoryFor(
        tx("chk", "2031-04-02", -900, "GENERAL_SERVICES", "Bright Horizons"),
      ),
    ).toBe("childcare");
    expect(
      budgetCategoryFor(
        tx("chk", "2031-04-02", -150, "RENT_AND_UTILITIES", "City Water"),
      ),
    ).toBe("utilities");
  });

  it("does not count a credit card payment as spending or income", () => {
    const flows = classifyTransactions(
      [
        tx("card", "2031-04-03", -300, "GENERAL_MERCHANDISE", "Bookshop"),
        tx("chk", "2031-04-10", -300, "LOAN_PAYMENTS", "CARD AUTOPAY"),
        tx("card", "2031-04-11", 300, "LOAN_PAYMENTS", "PAYMENT THANK YOU"),
      ],
      accounts,
    );
    const april = summarize(
      flows,
      { start: "2031-04-01", end: "2031-04-30", label: "April" },
      "household",
    );
    expect(april.spending).toBe(300);
    expect(april.income).toBe(0);
    expect(april.byCategory.shopping).toBe(300);
  });

  it("does not count a payment to a hand-added credit card as a bill", () => {
    const flows = classifyTransactions(
      [
        tx("visa", "2031-04-03", -300, "GENERAL_MERCHANDISE", "Bookshop"),
        tx("chk", "2031-04-10", -300, "LOAN_PAYMENTS", "Visa card payment"),
        tx("visa", "2031-04-11", 300, "LOAN_PAYMENTS", "Payment thank you"),
      ],
      // No account type: the card was typed in, not linked to a bank.
      resolveAccounts([checking, account("visa", "Visa Credit Card", 500)], []),
    );
    const april = summarize(
      flows,
      { start: "2031-04-01", end: "2031-04-30", label: "April" },
      "household",
    );
    expect(april.spending).toBe(300);
    expect(april.byCategory.debt_payments ?? 0).toBe(0);
  });

  it("uses the category the family chose for a payee", () => {
    const flows = classifyTransactions(
      [
        tx("chk", "2031-03-02", -210, "INSURANCE", "FlexBenefits 0311"),
        tx("chk", "2031-04-02", -210, "INSURANCE", "FlexBenefits 0412"),
        tx("chk", "2031-04-05", -90, "INSURANCE", "Harbor Mutual"),
      ],
      accounts,
      { flexbenefits: "health" },
    );
    expect(flows.map((f) => f.category)).toEqual([
      "health",
      "health",
      "insurance",
    ]);
  });

  it("ignores a saved category that is not one of ours", () => {
    const [flow] = classifyTransactions(
      [tx("chk", "2031-04-02", -210, "INSURANCE", "FlexBenefits 0412")],
      accounts,
      { flexbenefits: "not-a-category" },
    );
    expect(flow.category).toBe("insurance");
  });

  it("lists who the money in a category went to, biggest first", () => {
    const flows = classifyTransactions(
      [
        tx("chk", "2031-04-02", -60, "ENTERTAINMENT", "Cinema 0402"),
        tx("chk", "2031-04-20", -40, "ENTERTAINMENT", "Cinema 0420"),
        tx("chk", "2031-04-09", -800, "ENTERTAINMENT", "Concert tickets"),
        tx("chk", "2031-03-09", -500, "ENTERTAINMENT", "Theme park"),
      ],
      accounts,
    );
    const april = { start: "2031-04-01", end: "2031-04-30", label: "April" };
    expect(payeesByCategory(flows, april, "household")).toEqual({
      entertainment: [
        { key: "concert tickets", name: "Concert tickets", total: 800 },
        { key: "cinema", name: "Cinema 0402", total: 100 },
      ],
    });
  });

  it("counts a mortgage payment into a linked loan as housing", () => {
    const flows = classifyTransactions(
      [
        tx("chk", "2031-04-01", -2100, "LOAN_PAYMENTS", "HOME LOAN PAYMENT"),
        tx("mtg", "2031-04-02", 2100, "LOAN_PAYMENTS", "PAYMENT RECEIVED"),
      ],
      accounts,
    );
    const spending = flows.filter((f) => f.kind === "spending");
    expect(spending).toHaveLength(1);
    expect(spending[0]).toMatchObject({ category: "housing", value: 2100 });
  });

  it("treats business-to-household transfers as pay, not as a cost", () => {
    const flows = classifyTransactions(
      [
        tx("biz", "2031-04-15", -4000, "TRANSFER_OUT", "Transfer to Joint"),
        tx("chk", "2031-04-15", 4000, "TRANSFER_IN", "Transfer from Studio"),
        tx("biz", "2031-04-05", 7000, "INCOME", "Client invoice"),
        tx("biz", "2031-04-08", -1000, "GENERAL_SERVICES", "Software"),
      ],
      accounts,
    );
    const range = { start: "2031-04-01", end: "2031-04-30", label: "April" };
    const home = summarize(flows, range, "household");
    const biz = summarize(flows, range, "business");
    expect(home.income).toBe(4000);
    expect(home.fromBusiness).toBe(4000);
    expect(biz.income).toBe(7000);
    expect(biz.spending).toBe(1000);
    expect(biz.ownerDraws).toBe(4000);
  });

  it("nets a refund against its category and ignores loose transfers", () => {
    const flows = classifyTransactions(
      [
        tx("chk", "2031-04-03", -200, "GENERAL_MERCHANDISE", "Shoe shop"),
        tx("chk", "2031-04-09", 50, "GENERAL_MERCHANDISE", "Shoe shop refund"),
        tx("chk", "2031-04-12", -500, "TRANSFER_OUT", "To outside savings"),
      ],
      accounts,
    );
    const april = summarize(
      flows,
      { start: "2031-04-01", end: "2031-04-30", label: "April" },
      "household",
    );
    expect(april.spending).toBe(150);
    expect(april.income).toBe(0);
  });
});

describe("cash flow and budget", () => {
  const accounts = resolveAccounts([checking], []);
  const months = ["2031-02", "2031-03", "2031-04"];
  const history = months.flatMap((m) => [
    tx("chk", `${m}-01`, 8000, "INCOME", "Payroll"),
    tx("chk", `${m}-02`, -2000, "RENT_AND_UTILITIES", "Rent"),
    tx("chk", `${m}-05`, -300, "RENT_AND_UTILITIES", "Electric Co"),
    tx("chk", `${m}-10`, -900, "FOOD_AND_DRINK", "Whole Foods"),
    tx("chk", `${m}-15`, -800, "ENTERTAINMENT", "Concert tickets"),
  ]);
  const flows = classifyTransactions(history, accounts);

  it("averages take-home, fixed bills and flexible spending", () => {
    const avg = monthlyAverage(flows, TODAY_DAY, 3);
    expect(avg.monthsWithData).toBe(3);
    expect(avg.takeHome).toBe(8000);
    expect(avg.fixedBills).toBe(2300);
    expect(avg.flexible).toBe(1700);
    expect(avg.leftover).toBe(4000);
    expect(avg.essential).toBe(3200);
  });

  it("averages over the months that have data, not the months asked for", () => {
    const avg = monthlyAverage(flows, TODAY_DAY, 12);
    expect(avg.monthsWithData).toBe(3);
    expect(avg.takeHome).toBe(8000);
  });

  it("works out the savings rate from take-home pay", () => {
    const april = summarize(
      flows,
      { start: "2031-04-01", end: "2031-04-30", label: "April" },
      "household",
    );
    expect(april.saved).toBe(4000);
    expect(april.savingsRate).toBe(0.5);
  });

  it("flags the biggest overspends and underspends against the budget", () => {
    const period = getPeriods("monthly", TODAY);
    const actual = summarize(flows, period.primary, "household");
    const lastYear = summarize(flows, period.comparison, "household");
    const result = compareToBudget(
      actual,
      lastYear,
      [
        { category: "groceries", monthlyAmount: 700 },
        { category: "entertainment", monthlyAmount: 1000 },
        { category: "housing", monthlyAmount: 2000 },
      ],
      TODAY_DAY,
    );
    const byId = Object.fromEntries(result.rows.map((r) => [r.id, r]));
    expect(byId.groceries).toMatchObject({
      actual: 900,
      budget: 700,
      flag: "over",
    });
    expect(byId.entertainment).toMatchObject({
      difference: -200,
      flag: "under",
    });
    expect(byId.housing.flag).toBeNull();
    expect(byId.utilities.difference).toBeNull();
    expect(result.hasBudget).toBe(true);
  });
});

describe("net worth history", () => {
  it("rebuilds past balances by undoing later transactions", () => {
    const accounts = resolveAccounts([checking, card], []);
    const history = netWorthHistory(
      accounts,
      [
        tx("chk", "2031-03-10", 1000, "INCOME", "Payroll"),
        tx("chk", "2031-05-05", 2000, "INCOME", "Payroll"),
        tx("card", "2031-03-12", -100, "GENERAL_MERCHANDISE", "Shop"),
        tx("card", "2031-05-02", -400, "GENERAL_MERCHANDISE", "Shop"),
      ],
      TODAY_DAY,
      24,
    );
    // Today: 6000 cash − 1200 owed.
    expect(history.at(TODAY_DAY)).toBe(4800);
    // End of April: before May's +2000 pay and −400 card spend.
    expect(history.at("2031-04-30")).toBe(4000 - 800);
    expect(history.since).toBe("2031-03");
    expect(history.points).toHaveLength(24);
    expect(history.points[0].netWorth).toBeNull();
    expect(history.points[23]).toMatchObject({
      month: "2031-05",
      netWorth: 4800,
    });
  });
});

describe("goals", () => {
  const accounts = resolveAccounts(
    [
      account("sav", "Rainy Day", 6000, {
        accountType: "depository",
        accountSubtype: "savings",
      }),
    ],
    [],
  );
  const base: Goal = {
    name: "Emergency fund",
    kind: "emergency_fund",
    targetAmount: 12000,
    targetDate: "2032-05-20",
    linkedAccountId: "sav",
    state: "active",
    startAmount: 0,
    startDate: "2030-05-20",
  };

  it("pulls the amount from the linked account and divides what's left", () => {
    const g = goalProgress("g1", base, accounts, TODAY_DAY);
    expect(g.amountNow).toBe(6000);
    expect(g.monthsLeft).toBe(12);
    expect(g.monthlyNeeded).toBe(500);
    expect(g.horizon).toBe("medium");
    // Halfway through the time with half the money: on track.
    expect(g.status).toBe("on_track");
  });

  it("marks slow progress at risk or off track", () => {
    const slow = goalProgress(
      "g2",
      { ...base, targetAmount: 15000 },
      accounts,
      TODAY_DAY,
    );
    expect(slow.status).toBe("at_risk");
    const stalled = goalProgress(
      "g3",
      { ...base, targetAmount: 30000 },
      accounts,
      TODAY_DAY,
    );
    expect(stalled.status).toBe("off_track");
    const late = goalProgress(
      "g4",
      { ...base, targetDate: "2031-01-01" },
      accounts,
      TODAY_DAY,
    );
    expect(late.status).toBe("off_track");
    const done = goalProgress(
      "g5",
      { ...base, targetAmount: 5000 },
      accounts,
      TODAY_DAY,
    );
    expect(done).toMatchObject({ status: "reached", monthlyNeeded: 0 });
  });

  it("suggests a funding order when goals cost more than the leftover", () => {
    const goals = [
      goalProgress(
        "trip",
        {
          ...base,
          name: "Summer trip",
          kind: "other",
          linkedAccountId: undefined,
          manualAmount: 0,
          targetAmount: 3000,
          targetDate: "2031-11-20",
        },
        accounts,
        TODAY_DAY,
      ),
      goalProgress(
        "debt",
        {
          ...base,
          name: "Clear the card",
          kind: "debt_payoff",
          linkedAccountId: undefined,
          manualAmount: 0,
          targetAmount: 2400,
        },
        accounts,
        TODAY_DAY,
      ),
      goalProgress("ef", base, accounts, TODAY_DAY),
    ];
    const plan = fundingPlan(goals, 800);
    expect(plan.order.map((s) => s.id)).toEqual(["ef", "debt", "trip"]);
    expect(plan.totalNeeded).toBe(500 + 200 + 500);
    expect(plan.fits).toBe(false);
    expect(plan.shortfall).toBe(400);
    expect(plan.order.map((s) => s.coverage)).toEqual(["full", "full", "part"]);
    expect(fundingPlan(goals, 1500).fits).toBe(true);
  });
});

describe("big costs coming up", () => {
  const accounts = resolveAccounts([checking], []);

  it("keeps the family's own costs and rolls yearly ones forward", () => {
    const costs = upcomingCosts(
      [],
      [
        {
          id: "a",
          data: {
            label: "Summer trip",
            category: "travel",
            amount: 3000,
            month: "2031-07",
            repeatsYearly: false,
          },
        },
        {
          id: "b",
          data: {
            label: "Car registration",
            category: "car",
            amount: 250,
            month: "2029-09",
            repeatsYearly: true,
          },
        },
        {
          id: "c",
          data: {
            label: "Old roof repair",
            category: "home",
            amount: 900,
            month: "2030-02",
            repeatsYearly: false,
          },
        },
      ],
      TODAY_DAY,
    );
    expect(costs.map((c) => [c.label, c.month])).toEqual([
      ["Summer trip", "2031-07"],
      ["Car registration", "2031-09"],
    ]);
  });

  it("expects last year's occasional bills again, but not monthly ones", () => {
    const monthly = ["2030-12", "2031-01", "2031-02", "2031-03", "2031-04"].map(
      (m) => tx("chk", `${m}-03`, -2000, "RENT_AND_UTILITIES", "Rent"),
    );
    const flows = classifyTransactions(
      [
        ...monthly,
        tx(
          "chk",
          "2030-08-14",
          -1400,
          "GENERAL_SERVICES",
          "State Farm annual premium",
        ),
      ],
      accounts,
    );
    const costs = upcomingCosts(flows, [], TODAY_DAY);
    expect(costs).toHaveLength(1);
    expect(costs[0]).toMatchObject({
      month: "2031-08",
      amount: 1400,
      source: "expected",
    });
  });
});

describe("bills the family has already added or dismissed", () => {
  const accounts = resolveAccounts([checking], []);

  it("are not suggested again", () => {
    const flows = classifyTransactions(
      [
        tx(
          "chk",
          "2030-08-14",
          -1400,
          "GENERAL_SERVICES",
          "State Farm annual premium",
        ),
        tx(
          "chk",
          "2030-09-15",
          -1800,
          "GOVERNMENT_AND_NON_PROFIT",
          "IRS estimated tax",
        ),
      ],
      accounts,
    );
    const all = upcomingCosts(flows, [], TODAY_DAY);
    expect(all.map((c) => c.key)).toEqual([
      "state farm annual premium|08",
      "irs estimated tax|09",
    ]);
    const left = upcomingCosts(flows, [], TODAY_DAY, "household", [
      "state farm annual premium|08",
    ]);
    expect(left.map((c) => c.label)).toEqual(["IRS estimated tax"]);
  });
});

describe("big costs with little history", () => {
  const accounts = resolveAccounts([checking], []);

  it("does not mistake a monthly bill for a yearly one after three months", () => {
    const flows = classifyTransactions(
      ["2031-02", "2031-03", "2031-04"].map((m) =>
        tx("chk", `${m}-05`, -2000, "RENT_AND_UTILITIES", "Rent"),
      ),
      accounts,
    );
    expect(upcomingCosts(flows, [], TODAY_DAY)).toEqual([]);
  });

  it("waits before calling a brand-new bill occasional", () => {
    const flows = classifyTransactions(
      [tx("chk", "2031-05-02", -2000, "RENT_AND_UTILITIES", "Rent")],
      accounts,
    );
    expect(upcomingCosts(flows, [], TODAY_DAY)).toEqual([]);
  });

  it("expects quarterly bills each quarter", () => {
    const flows = classifyTransactions(
      ["2030-09-15", "2030-12-15", "2031-03-15"].map((day) =>
        tx("chk", day, -1800, "GOVERNMENT_AND_NON_PROFIT", "IRS estimated tax"),
      ),
      accounts,
    );
    expect(upcomingCosts(flows, [], TODAY_DAY).map((c) => c.month)).toEqual([
      "2031-09",
      "2031-12",
      "2032-03",
    ]);
  });
});

describe("the whole dashboard", () => {
  const members: FamilyMember[] = [
    { id: "m1", name: "Alex", role: "adult", colorIndex: 1 },
    { id: "m2", name: "Sam", role: "adult", colorIndex: 2 },
    { id: "m3", name: "Mia", role: "child", colorIndex: 3 },
  ];
  const input = {
    bankAccounts: [checking, card, mortgage, bizChecking, brokerage],
    transactions: [
      tx("chk", "2031-04-01", 8000, "INCOME", "Payroll"),
      tx("chk", "2031-04-20", -35, "BANK_FEES", "Overdraft fee"),
      tx("biz", "2031-04-05", 7000, "INCOME", "Client invoice"),
    ],
    members,
    metas: [
      { accountId: "biz", scope: "business" as const },
      { accountId: "card", apr: 24.9, minPayment: 40 },
      { accountId: "mtg", apr: 3.1, minPayment: 2100 },
    ],
    budgets: [],
    goals: [],
    plannedCosts: [],
    protection: [
      { key: "life:m1", status: "done" as const, lastReviewed: "2031-02-01" },
      { key: "will:m1", status: "done" as const, lastReviewed: "2029-02-01" },
    ],
    settings: { businessPayTarget: 60000 },
    today: TODAY,
  };

  it("keeps business money out of household net worth", () => {
    const d = buildDashboard({ ...input, mode: "monthly" });
    expect(d.netWorth).toEqual({
      assets: 46000,
      debts: 251200,
      netWorth: -205200,
    });
    expect(d.business?.cashOnHand).toBe(9000);
    expect(d.business?.period.income).toBe(7000);
    expect(d.period.income).toBe(8000);
  });

  it("lists debts with the highest interest rate first", () => {
    const d = buildDashboard({ ...input, mode: "monthly" });
    expect(d.debts.map((x) => x.name)).toEqual(["Rewards Card", "Home Loan"]);
  });

  it("flags high-interest debt and fees", () => {
    const ids = buildDashboard({ ...input, mode: "monthly" }).flags.map(
      (f) => f.id,
    );
    expect(ids).toContain("high-apr:card");
    expect(ids).toContain("fees");
    expect(ids).not.toContain("high-apr:mtg");
  });

  it("makes one line for several debts with no interest rate", () => {
    const d = buildDashboard({ ...input, metas: [], mode: "monthly" });
    const missing = d.flags.filter((f) => f.id.startsWith("apr-missing"));
    expect(missing).toHaveLength(1);
    expect(missing[0].title).toBe("Add the interest rate for 2 debts");
    expect(missing[0].detail).toContain("Rewards Card and Home Loan");
  });

  it("makes one line for several accounts that have gone quiet", () => {
    const d = buildDashboard({
      ...input,
      transactions: [
        ...input.transactions,
        tx("card", "2030-12-10", -40, "GENERAL_MERCHANDISE", "Bookshop"),
        tx("brk", "2030-11-02", -50, "TRANSFER_OUT", "Transfer out"),
      ],
      mode: "monthly",
    });
    const quiet = d.flags.filter((f) => f.id.startsWith("unused"));
    expect(quiet).toHaveLength(1);
    expect(quiet[0].title).toBe(
      "2 accounts haven't been used in over 3 months",
    );
    expect(quiet[0].detail).toContain(
      "Rewards Card (since Dec 2030) and Brokerage (since Nov 2030)",
    );
  });

  it("leaves out a line the family dismissed, for that year only", () => {
    const settings = {
      ...input.settings,
      hiddenFlags: [flagKey("fees", 2031)],
    };
    const d = buildDashboard({ ...input, settings, mode: "monthly" });
    expect(d.flags.map((f) => f.id)).not.toContain("fees");
    expect(d.dismissedFlags).toBe(1);

    const nextYear = buildDashboard({
      ...input,
      settings,
      today: new Date(2032, 0, 15),
      mode: "monthly",
    });
    expect(nextYear.flags.map((f) => f.id)).toContain("fees");
    expect(nextYear.dismissedFlags).toBe(0);
  });

  it("builds the protection checklist and flags stale reviews", () => {
    const rows = protectionRows(
      members,
      resolveAccounts(input.bankAccounts, input.metas),
      input.protection,
      TODAY_DAY,
    );
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(byKey["life:m1"]).toMatchObject({ status: "done", overdue: false });
    expect(byKey["will:m1"]).toMatchObject({ status: "done", overdue: true });
    expect(byKey["disability:m2"]).toMatchObject({
      status: "missing",
      overdue: true,
    });
    expect(byKey["guardian:m3"].label).toBe("Guardianship for Mia");
    expect(byKey["beneficiary:brk"].label).toBe("Beneficiary on Brokerage");
    expect(byKey["beneficiary:card"]).toBeUndefined();
  });

  it("freezes the headline numbers for a year-end snapshot", () => {
    const snap = snapshotNumbers(input);
    expect(snap.netWorth).toBe(-205200);
    expect(snap.year.takeHome).toBe(8000);
    expect(snap.business).toMatchObject({ revenue: 7000, payTarget: 60000 });
    expect(snap.accounts).toHaveLength(5);
  });
});
