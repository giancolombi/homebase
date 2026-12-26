// The email an adult is invited at. It can be set or changed only until
// they join: after that it is their sign-in address.

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An email as typed: trimmed, one address, no longer than 254 characters. */
export function checkEmail(raw: unknown): Checked<string> {
  const email = typeof raw === "string" ? raw.trim() : "";
  if (!email) return { ok: false, error: "Enter an email address" };
  if (email.length > 254 || !SHAPE.test(email)) {
    return { ok: false, error: "That does not look like an email address" };
  }
  return { ok: true, value: email };
}

/** Whether two addresses are the same one, whatever the capitals. */
export const sameEmail = (a: string | null, b: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
