import { money } from "@/lib/labels";
import type { Goal } from "@/types/goal";
import type { MoneyDate } from "@/types/moneyDate";
import type { MoneyYear } from "@/types/moneyYear";

// The yearly money session, in a few numbers and words. Everything comes
// from what was kept at each monthly money date; nothing is entered again.

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * The year a session held on `today` looks back on: this year in November
 * and December, last year the rest of the time.
 */
export function moneyYear(today: string): number {
  const [year, month] = today.split("-").map(Number);
  return month >= 11 ? year : year - 1;
}

export const yearOf = (years: MoneyYear[], year: number) =>
  years.find((y) => y.year === year) ?? null;

export interface YearMonth {
  /** YYYY-MM-01 */
  month: string;
  /** "January" */
  name: string;
  /** "J", for the chart's axis. */
  letter: string;
  date: MoneyDate | null;
  /** Take-home pay minus spending that month, when it was kept. */
  saved: number | null;
}

const known = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** The twelve months of a year, each with its money date if one was done. */
export function monthsOf(year: number, dates: MoneyDate[]): YearMonth[] {
  return MONTH_NAMES.map((name, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}-01`;
    const date = dates.find((d) => d.month === month) ?? null;
    const saved = date?.numbers.saved;
    return {
      month,
      name,
      letter: name[0],
      date,
      saved: known(saved) ? saved : null,
    };
  });
}

export interface Reading {
  /** The month the money date was about. */
  name: string;
  value: number;
}

export interface YearNumbers {
  /** Money dates done for months of this year. */
  done: number;
  /** Of those, how many kept what was saved. */
  savedMonths: number;
  /** What those months add up to; null when none kept it. */
  saved: number | null;
  /** Net worth at the first money date that kept it, and at the last. */
  netWorthFrom: Reading | null;
  netWorthTo: Reading | null;
  /** The latest known, from this year's money dates. */
  emergencyMonths: number | null;
  businessCash: number | null;
}

/**
 * The year's headline numbers. Net worth starts from the money date for the
 * December before, when there is one: it was held as the year began.
 */
export function yearNumbers(year: number, dates: MoneyDate[]): YearNumbers {
  const months = monthsOf(year, dates);
  const done = months.filter((m) => m.date);
  const withSaved = months.filter((m) => m.saved !== null);

  const before = dates.find((d) => d.month === `${year - 1}-12-01`);
  const readings: Reading[] = [
    ...(before && known(before.numbers.netWorth)
      ? [{ name: "December", value: before.numbers.netWorth }]
      : []),
    ...done.flatMap((m) =>
      known(m.date!.numbers.netWorth)
        ? [{ name: m.name, value: m.date!.numbers.netWorth }]
        : [],
    ),
  ];
  const latest = (key: "emergencyMonths" | "businessCash") => {
    const found = [...done].reverse().find((m) => known(m.date!.numbers[key]));
    return found ? (found.date!.numbers[key] as number) : null;
  };

  return {
    done: done.length,
    savedMonths: withSaved.length,
    saved: withSaved.length
      ? withSaved.reduce((sum, m) => sum + (m.saved as number), 0)
      : null,
    netWorthFrom: readings.length > 1 ? readings[0] : null,
    netWorthTo: readings.length ? readings[readings.length - 1] : null,
    emergencyMonths: latest("emergencyMonths"),
    businessCash: latest("businessCash"),
  };
}

const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

/** The chart's title: what the year came to, in one sentence. */
export function yearTitle(year: number, n: YearNumbers): string {
  if (n.done === 0) return `No money dates were done for ${year}`;
  if (n.saved === null) return `${n.done} of 12 money dates done for ${year}`;
  return n.saved >= 0
    ? `Saved ${money(n.saved)} over ${months(n.savedMonths)}`
    : `Spent ${money(-n.saved)} more than came in over ${months(n.savedMonths)}`;
}

/** The months of the year with no money date, by name. */
export const missed = (year: number, dates: MoneyDate[]) =>
  monthsOf(year, dates)
    .filter((m) => !m.date)
    .map((m) => m.name);

/** What was written down at each money date, oldest first. */
export function decisions(
  year: number,
  dates: MoneyDate[],
): { month: string; name: string; notes: string }[] {
  return monthsOf(year, dates)
    .filter((m) => m.date?.notes.trim())
    .map((m) => ({ month: m.month, name: m.name, notes: m.date!.notes }));
}

/** The goals that are about money: the Money and Family business areas. */
export const moneyGoals = (goals: Goal[]) =>
  goals.filter((g) => g.area === "Money" || g.area === "Family business");
