import {
  headline,
  lastFullMonth,
  monthName,
  overBudget,
  sinceLast,
  thisAndLast,
} from "@/lib/moneyDate";
import type { BudgetRow } from "@/lib/planning/cashflow";
import type { MoneyDate } from "@/types/moneyDate";

const date = (month: string, notes = ""): MoneyDate => ({
  month,
  notes,
  numbers: {},
  doneBy: null,
  doneAt: "",
});

const row = (label: string, actual: number, budget: number): BudgetRow => ({
  id: label.toLowerCase(),
  label,
  actual,
  budget,
  difference: budget > 0 ? actual - budget : null,
  lastYear: 0,
  flag: null,
});

describe("lastFullMonth", () => {
  it("is the first day of the month before today's", () => {
    expect(lastFullMonth("2026-12-23")).toBe("2026-11-01");
    expect(lastFullMonth("2026-12-01")).toBe("2026-11-01");
    expect(lastFullMonth("2026-03-31")).toBe("2026-02-01");
  });

  it("crosses the turn of the year", () => {
    expect(lastFullMonth("2027-01-05")).toBe("2026-12-01");
  });
});

describe("monthName", () => {
  it("writes the month in words", () => {
    expect(monthName("2026-11-01")).toBe("November 2026");
  });
});

describe("thisAndLast", () => {
  it("finds this month's date and the most recent one before it", () => {
    const dates = [
      date("2026-08-01", "old"),
      date("2026-11-01", "now"),
      date("2026-10-01", "before"),
    ];
    const found = thisAndLast(dates, "2026-11-01");
    expect(found.thisMonth?.notes).toBe("now");
    expect(found.last?.notes).toBe("before");
  });

  it("skips a missed month and ignores later ones", () => {
    const dates = [date("2026-12-01", "later"), date("2026-08-01", "old")];
    const found = thisAndLast(dates, "2026-11-01");
    expect(found.thisMonth).toBeNull();
    expect(found.last?.notes).toBe("old");
  });

  it("has nothing to show the first time", () => {
    expect(thisAndLast([], "2026-11-01")).toEqual({
      thisMonth: null,
      last: null,
    });
  });
});

describe("headline", () => {
  const dashboard = {
    netWorth: { assets: 32000, debts: 1500, netWorth: 30500 },
    period: { saved: 4300, savingsRate: 0.5375 },
    leftover: 4300,
    emergency: { monthsCovered: 6.2 },
  };

  it("keeps the household numbers, and business cash apart", () => {
    expect(
      headline({
        ...dashboard,
        business: { cashOnHand: 9000 },
      } as Parameters<typeof headline>[0]),
    ).toEqual({
      netWorth: 30500,
      saved: 4300,
      savingsRate: 0.5375,
      leftover: 4300,
      emergencyMonths: 6.2,
      businessCash: 9000,
    });
  });

  it("leaves business cash unknown when there is no business", () => {
    expect(
      headline({ ...dashboard, business: null } as Parameters<
        typeof headline
      >[0]).businessCash,
    ).toBeNull();
  });
});

describe("sinceLast", () => {
  it("is the change when both numbers are known", () => {
    expect(sinceLast(30500, 29000)).toBe(1500);
    expect(sinceLast(100, 250)).toBe(-150);
  });

  it("is unknown when either number is", () => {
    expect(sinceLast(30500, null)).toBeNull();
    expect(sinceLast(undefined, 29000)).toBeNull();
  });
});

describe("overBudget", () => {
  it("names the categories over budget, the biggest overspend first", () => {
    const rows = [
      row("Groceries", 900, 500),
      row("Dining", 300, 250),
      row("Travel", 1200, 400),
      row("Rent", 2000, 2000),
      row("Fun", 800, 0),
      row("Gifts", 90, 100),
    ];
    expect(overBudget(rows)).toEqual([
      { label: "Travel", over: 800 },
      { label: "Groceries", over: 400 },
      { label: "Dining", over: 50 },
    ]);
    expect(overBudget(rows, 1)).toEqual([{ label: "Travel", over: 800 }]);
  });

  it("ignores categories with no budget, and a few cents over", () => {
    expect(overBudget([row("Fun", 800, 0), row("Rent", 2000.4, 2000)])).toEqual(
      [],
    );
  });
});
