/**
 * A DATE column as "YYYY-MM-DD".
 *
 * node-postgres turns a DATE into a JS Date at local midnight. Sent as JSON
 * that becomes a timestamp ("2026-05-04T00:00:00.000Z"), which no longer
 * equals the day the client saved and compares against. The local getters
 * give the stored day back whatever time zone the server runs in.
 */
export function dateOnly(
  value: Date | string | null | undefined,
): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}
