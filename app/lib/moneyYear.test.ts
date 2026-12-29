import {
  decisions,
  missed,
  moneyGoals,
  moneyYear,
  monthsOf,
  yearNumbers,
  yearOf,
  yearTitle,
} from "@/lib/moneyYear";
import type { Goal } from "@/types/goal";
import type { MoneyDate, MoneyNumbers } from "@/types/moneyDate";

const date = (
  month: string,
  numbers: MoneyNumbers = {},
  notes = "",
): MoneyDate => ({
  month,
  notes,
  numbers,
  doneBy: null,
  doneAt: `${month}T12:00:00Z`,
});

describe("moneyYear", () => {
  it("looks back on this year in November and December", () => {
    expect(moneyYear("2026-11-01")).toBe(2026);
    expect(moneyYear("2026-12-28")).toBe(2026);
  });

  it("looks back on last year the rest of the time", () => {
    expect(moneyYear("2027-01-05")).toBe(2026);
    expect(moneyYear("2027-10-31")).toBe(2026);
  });
});

describe("monthsOf", () => {
  it("is always twelve months, with each one's money date if done", () => {
    const months = monthsOf(2026, [
      date("2026-03-01", { saved: 1200 }),
      date("2025-03-01", { saved: 99 }),
    ]);
    expect(months).toHaveLength(12);
    expect(months.map((m) => m.letter).join("")).toBe("JFMAMJJASOND");
    expect(months[2]).toMatchObject({
      month: "2026-03-01",
      name: "March",
      saved: 1200,
    });
    expect(months[0].date).toBeNull();
    expect(months[0].saved).toBeNull();
  });

  it("treats a money date with no saved number as unknown, not zero", () => {
    const months = monthsOf(2026, [date("2026-05-01", { saved: null })]);
    expect(months[4].date).not.toBeNull();
    expect(months[4].saved).toBeNull();
  });
});

describe("yearNumbers", () => {
  const dates = [
    date("2025-12-01", { netWorth: 100_000 }),
    date("2026-01-01", { saved: 1000, netWorth: 101_000, emergencyMonths: 2 }),
    date("2026-02-01", { saved: -400, netWorth: 100_500 }),
    date("2026-06-01", {
      saved: 2000,
      netWorth: 108_000,
      emergencyMonths: 3.5,
      businessCash: 9000,
    }),
    date("2026-07-01", {}),
    date("2027-01-01", { saved: 5000, netWorth: 200_000 }),
  ];

  it("adds up what was saved in the months that kept it", () => {
    const n = yearNumbers(2026, dates);
    expect(n.done).toBe(4);
    expect(n.savedMonths).toBe(3);
    expect(n.saved).toBe(2600);
  });

  it("reads net worth from the December before to the last money date", () => {
    const n = yearNumbers(2026, dates);
    expect(n.netWorthFrom).toEqual({ name: "December", value: 100_000 });
    expect(n.netWorthTo).toEqual({ name: "June", value: 108_000 });
  });

  it("starts from the first money date when there was none in December", () => {
    const n = yearNumbers(2026, dates.slice(1));
    expect(n.netWorthFrom).toEqual({ name: "January", value: 101_000 });
  });

  it("has no change to show from a single reading", () => {
    const n = yearNumbers(2026, [date("2026-04-01", { netWorth: 5 })]);
    expect(n.netWorthFrom).toBeNull();
    expect(n.netWorthTo).toEqual({ name: "April", value: 5 });
  });

  it("takes the latest known emergency months and business cash", () => {
    const n = yearNumbers(2026, dates);
    expect(n.emergencyMonths).toBe(3.5);
    expect(n.businessCash).toBe(9000);
  });

  it("knows nothing for a year with no money dates", () => {
    expect(yearNumbers(2024, dates)).toEqual({
      done: 0,
      savedMonths: 0,
      saved: null,
      netWorthFrom: null,
      netWorthTo: null,
      emergencyMonths: null,
      businessCash: null,
    });
  });
});

describe("yearTitle", () => {
  const numbers = (saved: number | null, savedMonths: number, done: number) =>
    ({ ...yearNumbers(2026, []), saved, savedMonths, done }) as ReturnType<
      typeof yearNumbers
    >;

  it("says what the year came to", () => {
    expect(yearTitle(2026, numbers(2600, 3, 4))).toBe(
      "Saved $2,600 over 3 months",
    );
    expect(yearTitle(2026, numbers(500, 1, 1))).toBe("Saved $500 over 1 month");
    expect(yearTitle(2026, numbers(-900, 2, 2))).toBe(
      "Spent $900 more than came in over 2 months",
    );
  });

  it("says so when there is nothing to add up", () => {
    expect(yearTitle(2026, numbers(null, 0, 0))).toBe(
      "No money dates were done for 2026",
    );
    expect(yearTitle(2026, numbers(null, 0, 2))).toBe(
      "2 of 12 money dates done for 2026",
    );
  });
});

describe("the rest of the agenda", () => {
  const dates = [
    date("2026-02-01", {}, "Move 500 a month to the house fund"),
    date("2026-01-01", {}, "  "),
    date("2026-09-01", {}, "Cancel the second streaming plan"),
  ];

  it("lists what was decided, oldest first, skipping empty notes", () => {
    expect(decisions(2026, dates).map((d) => `${d.name}: ${d.notes}`)).toEqual([
      "February: Move 500 a month to the house fund",
      "September: Cancel the second streaming plan",
    ]);
  });

  it("names the months with no money date", () => {
    expect(missed(2026, dates)).toEqual([
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "October",
      "November",
      "December",
    ]);
  });

  it("keeps the goals that are about money", () => {
    const goal = (area: string) => ({ area, title: area }) as Goal;
    expect(
      moneyGoals([
        goal("Health"),
        goal("Money"),
        goal("Family business"),
        goal("Family time"),
      ]).map((g) => g.area),
    ).toEqual(["Money", "Family business"]);
  });

  it("finds the year's own session", () => {
    const years = [{ year: 2026, notes: "n", doneBy: null, doneAt: "" }];
    expect(yearOf(years, 2026)?.notes).toBe("n");
    expect(yearOf(years, 2025)).toBeNull();
  });
});
