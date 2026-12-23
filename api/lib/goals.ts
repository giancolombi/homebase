import { isId } from "./workSchedule.js";

// Checks for what the family sends when it saves a goal or a quarterly
// review. Each returns the cleaned value, or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** The family's goal areas, in the order they are shown. */
export const GOAL_AREAS = [
  "Money",
  "Health",
  "Relationship",
  "Family time",
  "Home and help",
  "Personal growth",
  "Family business",
] as const;

export const STATUSES = ["on_track", "off_track", "done", "dropped"] as const;
export type GoalStatus = (typeof STATUSES)[number];

export const TITLE_MAX = 100;
export const MEASURE_MAX = 200;
export const STEP_MAX = 120;
export const YEAR_MIN = 2000;
export const YEAR_MAX = 2100;

export interface Milestone {
  text: string;
  done: boolean;
}

export interface GoalInput {
  year: number;
  area: string;
  title: string;
  ownerId: string | null;
  measure: string;
  status: GoalStatus;
  /** Always four, one per quarter. */
  milestones: Milestone[];
}

/** A year, sent as a number or as the text of one. */
export function checkYear(input: unknown): Checked<number> {
  const year =
    typeof input === "number"
      ? input
      : typeof input === "string" && /^\d{4}$/.test(input)
        ? Number(input)
        : NaN;
  if (!Number.isInteger(year) || year < YEAR_MIN || year > YEAR_MAX)
    return { ok: false, error: "The year must be written like 2026" };
  return { ok: true, value: year };
}

export function checkQuarter(input: unknown): Checked<number> {
  const quarter =
    typeof input === "number"
      ? input
      : typeof input === "string" && /^[1-4]$/.test(input)
        ? Number(input)
        : NaN;
  if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4)
    return { ok: false, error: "A quarter is 1, 2, 3 or 4" };
  return { ok: true, value: quarter };
}

/** Missing counts as four empty steps; anything else must be four steps. */
function checkMilestones(input: unknown): Checked<Milestone[]> {
  if (input === undefined || input === null)
    return {
      ok: true,
      value: [1, 2, 3, 4].map(() => ({ text: "", done: false })),
    };
  if (!Array.isArray(input) || input.length !== 4)
    return { ok: false, error: "A goal has one step for each quarter" };
  const steps: Milestone[] = [];
  for (const raw of input) {
    const step = (raw ?? {}) as Record<string, unknown>;
    const text =
      step.text === undefined || step.text === null
        ? ""
        : typeof step.text === "string"
          ? step.text.trim()
          : null;
    if (text === null) return { ok: false, error: "Each step must be text" };
    if (text.length > STEP_MAX)
      return {
        ok: false,
        error: `Keep each step under ${STEP_MAX} characters`,
      };
    // A step with no text cannot have been reached.
    steps.push({ text, done: text !== "" && step.done === true });
  }
  return { ok: true, value: steps };
}

export function checkGoal(input: unknown): Checked<GoalInput> {
  const body = (input ?? {}) as Record<string, unknown>;

  const year = checkYear(body.year);
  if (!year.ok) return year;

  if (!GOAL_AREAS.includes(body.area as (typeof GOAL_AREAS)[number]))
    return { ok: false, error: "Choose one of the goal areas" };

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return { ok: false, error: "Say what the goal is" };
  if (title.length > TITLE_MAX)
    return { ok: false, error: `Keep the goal under ${TITLE_MAX} characters` };

  const measure =
    body.measure === undefined || body.measure === null
      ? ""
      : typeof body.measure === "string"
        ? body.measure.trim()
        : null;
  if (measure === null)
    return { ok: false, error: "How you will know must be text" };
  if (measure.length > MEASURE_MAX)
    return {
      ok: false,
      error: `Keep "how you will know" under ${MEASURE_MAX} characters`,
    };

  const ownerId =
    body.ownerId === undefined || body.ownerId === null || body.ownerId === ""
      ? null
      : isId(body.ownerId)
        ? body.ownerId
        : undefined;
  if (ownerId === undefined) return { ok: false, error: "Unknown person" };

  const status = body.status === undefined ? "on_track" : body.status;
  if (!STATUSES.includes(status as GoalStatus))
    return { ok: false, error: "Unknown status" };

  const milestones = checkMilestones(body.milestones);
  if (!milestones.ok) return milestones;

  return {
    ok: true,
    value: {
      year: year.value,
      area: body.area as string,
      title,
      ownerId,
      measure,
      status: status as GoalStatus,
      milestones: milestones.value,
    },
  };
}
