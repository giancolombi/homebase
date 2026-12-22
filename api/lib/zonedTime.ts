/** A calendar date and a clock time, as read in one time zone. */
export interface WallClock {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
}

/** True for a time zone name this server can convert to, e.g. "America/New_York". */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * The date and clock time of a moment for someone in `timeZone`.
 *
 * Synced events are stored as a day and a clock time, with no time zone.
 * Reading them off the server's own clock put a 7 PM event at midnight on
 * the next day, because the server runs on UTC.
 */
export function wallClock(instant: Date, timeZone: string): WallClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}
