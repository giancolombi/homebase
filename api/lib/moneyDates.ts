import { isDay } from "./workSchedule.js";

// Checks for what the family sends when it marks a money date done. Each
// returns the cleaned value, or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** The headline numbers kept with a money date. Each may be unknown. */
export const NUMBER_KEYS = [
  "netWorth",
  "saved",
  "savingsRate",
  "leftover",
  "emergencyMonths",
  "businessCash",
] as const;

export type MoneyNumbers = Partial<
  Record<(typeof NUMBER_KEYS)[number], number | null>
>;

/** A month is named by its first day, written YYYY-MM-01. */
export function checkMonth(input: unknown): Checked<string> {
  if (!isDay(input) || !input.endsWith("-01"))
    return { ok: false, error: "The month must be written YYYY-MM-01" };
  return { ok: true, value: input };
}

/**
 * Optional: missing counts as no numbers. Only the known numbers are kept;
 * each must be a number or unknown.
 */
export function checkNumbers(input: unknown): Checked<MoneyNumbers> {
  if (input === undefined || input === null) return { ok: true, value: {} };
  if (typeof input !== "object" || Array.isArray(input))
    return { ok: false, error: "The numbers must be a set of amounts" };
  const body = input as Record<string, unknown>;
  const numbers: MoneyNumbers = {};
  for (const key of NUMBER_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    if (
      value !== null &&
      (typeof value !== "number" || !Number.isFinite(value))
    )
      return { ok: false, error: "Each number must be an amount" };
    numbers[key] = value;
  }
  return { ok: true, value: numbers };
}
