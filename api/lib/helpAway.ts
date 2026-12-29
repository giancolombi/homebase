import { isDay } from "./workSchedule.js";

// Checks for the days an area's usual help is away. Returns the cleaned
// value, or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export interface AwayInput {
  /** The first day away, YYYY-MM-DD. */
  startsOn: string;
  /** The last day away, YYYY-MM-DD. */
  endsOn: string;
}

/** The longest one stretch away can be. */
export const MAX_DAYS = 366;
/** How many stretches one area keeps. */
export const MAX_PER_AREA = 24;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function checkAway(input: unknown): Checked<AwayInput> {
  const body = (input ?? {}) as Record<string, unknown>;
  const { startsOn, endsOn } = body;
  if (!isDay(startsOn) || !isDay(endsOn))
    return { ok: false, error: "Choose the first and the last day away" };
  if (endsOn < startsOn)
    return {
      ok: false,
      error: "The last day away cannot be before the first",
    };
  if (dayNumber(endsOn) - dayNumber(startsOn) >= MAX_DAYS)
    return { ok: false, error: "Time away can be at most a year at a time" };
  return { ok: true, value: { startsOn, endsOn } };
}
