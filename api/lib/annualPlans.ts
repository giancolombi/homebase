// The yearly planning session: which year a request is about.

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** A year from a URL: four digits, 2000 to 2100. */
export function checkYear(raw: unknown): Checked<number> {
  const text = typeof raw === "string" ? raw : "";
  const year = /^\d{4}$/.test(text) ? Number(text) : NaN;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, error: "year must be a year, for example 2027" };
  }
  return { ok: true, value: year };
}
