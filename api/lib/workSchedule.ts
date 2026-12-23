// Checks for what the family sends when it saves a work schedule. Each
// returns the cleaned value, or a sentence saying what is wrong.

export const EXCEPTION_KINDS = ["busy", "late", "travel", "on-call"] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];

export interface DayHours {
  weekday: number;
  startTime: string;
  endTime: string;
}

export interface ExceptionInput {
  kind: ExceptionKind;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** A real calendar day written as YYYY-MM-DD. */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

/** The usual week: up to seven days, one stretch of work each. */
export function checkWeek(input: unknown): Checked<DayHours[]> {
  if (!Array.isArray(input)) {
    return { ok: false, error: "days must be a list" };
  }
  const seen = new Set<number>();
  const value: DayHours[] = [];
  for (const raw of input) {
    const { weekday, startTime, endTime } = (raw ?? {}) as Partial<DayHours>;
    if (!Number.isInteger(weekday) || weekday! < 0 || weekday! > 6) {
      return { ok: false, error: "weekday must be 0 (Sunday) to 6 (Saturday)" };
    }
    if (seen.has(weekday!)) {
      return { ok: false, error: "each weekday can be listed once" };
    }
    if (!isTime(startTime) || !isTime(endTime)) {
      return { ok: false, error: "times must be written HH:mm" };
    }
    if (endTime <= startTime) {
      return { ok: false, error: "work must end after it starts" };
    }
    seen.add(weekday!);
    value.push({ weekday: weekday!, startTime, endTime });
  }
  return { ok: true, value };
}

/** A one-off exception: a type, a start and an end. Nothing else is kept. */
export function checkException(input: unknown): Checked<ExceptionInput> {
  const { kind, startDate, startTime, endDate, endTime } = (input ??
    {}) as Partial<ExceptionInput>;
  if (!EXCEPTION_KINDS.includes(kind as ExceptionKind)) {
    return {
      ok: false,
      error: `kind must be one of: ${EXCEPTION_KINDS.join(", ")}`,
    };
  }
  if (!isDay(startDate) || !isDay(endDate)) {
    return { ok: false, error: "dates must be written YYYY-MM-DD" };
  }
  if (!isTime(startTime) || !isTime(endTime)) {
    return { ok: false, error: "times must be written HH:mm" };
  }
  if (`${endDate}T${endTime}` <= `${startDate}T${startTime}`) {
    return { ok: false, error: "the end must be after the start" };
  }
  return {
    ok: true,
    value: {
      kind: kind as ExceptionKind,
      startDate,
      startTime,
      endDate,
      endTime,
    },
  };
}
