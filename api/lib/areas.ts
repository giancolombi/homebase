import { isId } from "./workSchedule.js";

// Checks for what the family sends when it saves an area. Returns the
// cleaned value, or a sentence saying what is wrong.

export interface AreaInput {
  name: string;
  ownerId: string | null;
  standard: string;
  helper: string;
  coverId: string | null;
  coverNote: string;
}

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const NAME_MAX = 60;
export const HELPER_MAX = 120;
export const TEXT_MAX = 500;

/** Optional text: missing counts as empty, anything but text is refused. */
function text(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value.trim() : null;
}

/** Optional person: missing or empty counts as nobody. */
function person(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return isId(value) ? value : undefined;
}

export function checkArea(input: unknown): Checked<AreaInput> {
  const body = (input ?? {}) as Record<string, unknown>;

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { ok: false, error: "Give the area a name" };
  if (name.length > NAME_MAX)
    return { ok: false, error: `Keep the name under ${NAME_MAX} characters` };

  const standard = text(body.standard);
  const helper = text(body.helper);
  const coverNote = text(body.coverNote);
  if (standard === null || helper === null || coverNote === null)
    return { ok: false, error: "The notes must be text" };
  if (standard.length > TEXT_MAX || coverNote.length > TEXT_MAX)
    return { ok: false, error: `Keep each note under ${TEXT_MAX} characters` };
  if (helper.length > HELPER_MAX)
    return {
      ok: false,
      error: `Keep "who else helps" under ${HELPER_MAX} characters`,
    };

  const ownerId = person(body.ownerId);
  const coverId = person(body.coverId);
  if (ownerId === undefined || coverId === undefined)
    return { ok: false, error: "Unknown person" };
  if (ownerId && ownerId === coverId)
    return {
      ok: false,
      error: "Cover has to be someone other than the owner",
    };

  return {
    ok: true,
    value: { name, ownerId, standard, helper, coverId, coverNote },
  };
}
