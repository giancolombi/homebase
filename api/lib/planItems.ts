// Validation for saved planning records (see api/planning.ts). Kept free of
// auth and database imports so it can be unit-tested without a server
// environment.

export const PLAN_ITEM_KINDS = [
  "goal",
  "budget",
  "planned_cost",
  "protection",
  "account_meta",
  "setting",
  "snapshot",
] as const;

export type PlanItemKind = (typeof PLAN_ITEM_KINDS)[number];

// express.json() caps the whole body at 100kb; keep data under that.
const MAX_DATA_BYTES = 90_000;

export function isPlanItemKind(value: unknown): value is PlanItemKind {
  return (
    typeof value === "string" &&
    (PLAN_ITEM_KINDS as readonly string[]).includes(value)
  );
}

/** Returns an error message, or null when `data` is acceptable. */
export function validatePlanData(data: unknown): string | null {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return "data must be an object";
  }
  if (JSON.stringify(data).length > MAX_DATA_BYTES) {
    return "data is too large";
  }
  return null;
}
