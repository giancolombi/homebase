// Checks for what the family sends when it captures a line or closes one.
// Each returns the cleaned value, or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const TEXT_MAX = 200;

export function checkText(input: unknown): Checked<string> {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text) return { ok: false, error: "Write something to capture" };
  if (text.length > TEXT_MAX)
    return { ok: false, error: `Keep it under ${TEXT_MAX} characters` };
  return { ok: true, value: text };
}

export interface CloseInput {
  outcome: "approved" | "dismissed";
  /** What an approved capture became. null when dismissed. */
  became: "event" | "task" | null;
}

export function checkClose(input: unknown): Checked<CloseInput> {
  const body = (input ?? {}) as Record<string, unknown>;
  if (body.outcome === "dismissed")
    return { ok: true, value: { outcome: "dismissed", became: null } };
  if (body.outcome !== "approved")
    return { ok: false, error: "Say whether it is approved or dismissed" };
  if (body.became !== "event" && body.became !== "task")
    return { ok: false, error: "Say whether it became an event or a task" };
  return { ok: true, value: { outcome: "approved", became: body.became } };
}
