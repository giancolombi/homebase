// Date maths for the money dashboard. Nothing here names a year: every
// period is derived from the `today` passed in.

import {
  addMonths,
  endOfMonth,
  endOfQuarter,
  endOfYear,
  format,
  parseISO,
  startOfMonth,
  startOfQuarter,
  startOfYear,
  subMonths,
  subQuarters,
  subYears,
} from "date-fns";

export type ViewMode = "annual" | "quarterly" | "monthly";

export const VIEW_MODES: { id: ViewMode; label: string; hint: string }[] = [
  {
    id: "annual",
    label: "Annual planning",
    hint: "This year against last year, and the plan for next year.",
  },
  {
    id: "quarterly",
    label: "Quarterly review",
    hint: "The year so far and the latest quarter against the plan.",
  },
  {
    id: "monthly",
    label: "Monthly money date",
    hint: "Last month against the plan, plus the year so far.",
  },
];

/** Inclusive range of days, both as YYYY-MM-DD. */
export interface DateRange {
  start: string;
  end: string;
  label: string;
}

export interface Periods {
  mode: ViewMode;
  today: string;
  currentYear: number;
  previousYear: number;
  nextYear: number;
  /** The period this view is about. */
  primary: DateRange;
  /** The same period one year earlier. */
  comparison: DateRange;
  /** January 1 of this year through today. */
  ytd: DateRange;
  /** January 1 of last year through the same day last year. */
  ytdComparison: DateRange;
}

export function toDay(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function parseDay(day: string): Date {
  return parseISO(day.slice(0, 10));
}

/** Normalises an API date ("2026-12-01T00:00:00.000Z") to "2026-12-01". */
export function dayOf(value: string): string {
  return value.slice(0, 10);
}

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** "2026-11" → "Nov 2026". */
export function monthLabel(month: string): string {
  return format(parseISO(`${month}-01`), "MMM yyyy");
}

export function inRange(day: string, range: DateRange): boolean {
  return day >= range.start && day <= range.end;
}

function range(start: Date, end: Date, label: string): DateRange {
  return { start: toDay(start), end: toDay(end), label };
}

export function getPeriods(mode: ViewMode, today: Date): Periods {
  const currentYear = today.getFullYear();
  const lastYearToday = subYears(today, 1);

  let primary: DateRange;
  let comparison: DateRange;

  if (mode === "annual") {
    primary = range(startOfYear(today), endOfYear(today), `${currentYear}`);
    comparison = range(
      startOfYear(lastYearToday),
      endOfYear(lastYearToday),
      `${currentYear - 1}`,
    );
  } else if (mode === "quarterly") {
    // The latest quarter that has finished.
    const inLastQuarter = subQuarters(today, 1);
    const yearBefore = subYears(inLastQuarter, 1);
    primary = range(
      startOfQuarter(inLastQuarter),
      endOfQuarter(inLastQuarter),
      format(inLastQuarter, "QQQ yyyy"),
    );
    comparison = range(
      startOfQuarter(yearBefore),
      endOfQuarter(yearBefore),
      format(yearBefore, "QQQ yyyy"),
    );
  } else {
    // The latest month that has finished.
    const inLastMonth = subMonths(today, 1);
    const yearBefore = subYears(inLastMonth, 1);
    primary = range(
      startOfMonth(inLastMonth),
      endOfMonth(inLastMonth),
      format(inLastMonth, "MMMM yyyy"),
    );
    comparison = range(
      startOfMonth(yearBefore),
      endOfMonth(yearBefore),
      format(yearBefore, "MMMM yyyy"),
    );
  }

  return {
    mode,
    today: toDay(today),
    currentYear,
    previousYear: currentYear - 1,
    nextYear: currentYear + 1,
    primary,
    comparison,
    ytd: range(startOfYear(today), today, `${currentYear} so far`),
    ytdComparison: range(
      startOfYear(lastYearToday),
      lastYearToday,
      `${currentYear - 1} to the same date`,
    ),
  };
}

/**
 * How many calendar months of the range have started by today. The month
 * in progress counts in full, the way a monthly budget is normally read, so
 * rent paid on the 1st is not "over budget" for the rest of the month.
 */
export function monthsElapsed(period: DateRange, today: string): number {
  const end = period.end < today ? period.end : today;
  if (end < period.start) return 0;
  const from = parseDay(period.start);
  const to = parseDay(end);
  return (
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth()) +
    1
  );
}

/** The last `count` month keys ending with the month of `today`, oldest first. */
export function lastMonths(today: string, count: number): string[] {
  const end = startOfMonth(parseDay(today));
  const months: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    months.push(format(subMonths(end, i), "yyyy-MM"));
  }
  return months;
}

/** The `count` full calendar months before the month of `today`. */
export function fullMonthsBefore(today: string, count: number): DateRange {
  const thisMonth = startOfMonth(parseDay(today));
  return range(
    subMonths(thisMonth, count),
    endOfMonth(subMonths(thisMonth, 1)),
    `last ${count} months`,
  );
}

export function lastDayOfMonth(month: string): string {
  return toDay(endOfMonth(parseISO(`${month}-01`)));
}

/** Whole months from `fromDay` until `toDayValue`, at least 1 when in the future. */
export function monthsUntil(fromDay: string, toDayValue: string): number {
  const from = parseDay(fromDay);
  const to = parseDay(toDayValue);
  const months =
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth()) +
    (to.getDate() > from.getDate() ? 1 : 0);
  return months;
}

export function addMonthsToMonth(month: string, count: number): string {
  return format(addMonths(parseISO(`${month}-01`), count), "yyyy-MM");
}

/** The view to open on: annual planning at year end, otherwise the money date. */
export function defaultMode(today: Date): ViewMode {
  return today.getMonth() === 11 ? "annual" : "monthly";
}
