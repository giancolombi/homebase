import { isDay } from "./workSchedule.js";

// Checks for what the family sends when it marks a weekly sync done. Each
// returns the cleaned value, or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const NOTES_MAX = 1000;

/** A week is named by its Monday, written YYYY-MM-DD. */
export function checkWeekStart(input: unknown): Checked<string> {
  if (!isDay(input))
    return { ok: false, error: "The week must be written YYYY-MM-DD" };
  if (new Date(`${input}T00:00:00Z`).getUTCDay() !== 1)
    return { ok: false, error: "A week starts on its Monday" };
  return { ok: true, value: input };
}

/** Optional: missing counts as no notes. */
export function checkNotes(input: unknown): Checked<string> {
  if (input === undefined || input === null) return { ok: true, value: "" };
  if (typeof input !== "string")
    return { ok: false, error: "The notes must be text" };
  const notes = input.trim();
  if (notes.length > NOTES_MAX)
    return {
      ok: false,
      error: `Keep the notes under ${NOTES_MAX} characters`,
    };
  return { ok: true, value: notes };
}
