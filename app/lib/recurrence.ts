import type { Recurrence } from "@/types/family";

/** Whole days from one "YYYY-MM-DD" day to another. */
function daysBetween(from: string, to: string): number {
  const utc = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

function daysInMonth(day: string): number {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * True when an event that first happens on `startDay` falls on `day`.
 * Both are "YYYY-MM-DD". A repeating event has no end.
 *
 * A monthly event set on the 29th, 30th or 31st falls on the last day of a
 * shorter month, so it never skips a month.
 */
export function occursOn(
  startDay: string,
  recurrence: Recurrence,
  day: string,
): boolean {
  if (day === startDay) return true;
  if (day < startDay) return false;

  switch (recurrence) {
    case "daily":
      return true;
    case "weekly":
      return daysBetween(startDay, day) % 7 === 0;
    case "monthly": {
      const startDayOfMonth = Number(startDay.slice(8, 10));
      const dayOfMonth = Number(day.slice(8, 10));
      return dayOfMonth === Math.min(startDayOfMonth, daysInMonth(day));
    }
    default:
      return false;
  }
}
