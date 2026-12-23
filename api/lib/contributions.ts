import { isDay, isId } from "./workSchedule.js";

// Checks for what an adult sends when they log something they did, and when
// the family starts, keeps or stops logging. Each returns the cleaned value,
// or a sentence saying what is wrong.

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const LABEL_MAX = 60;
/** How far back a day can still be logged. */
export const DAYS_BACK = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A day may be logged from a week ago up to tomorrow. Tomorrow is allowed
 * because the family's "today" can be a day ahead of the server's clock.
 */
function inReach(day: string, now: Date): boolean {
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const days = (Date.parse(`${day}T00:00:00Z`) - today) / DAY_MS;
  return days >= -DAYS_BACK && days <= 1;
}

export interface NewContribution {
  day: string;
  label: string;
  areaId: string | null;
}

export function checkContribution(
  input: { day?: unknown; label?: unknown; areaId?: unknown },
  now: Date = new Date(),
): Checked<NewContribution> {
  if (!isDay(input.day))
    return { ok: false, error: "The day must be written YYYY-MM-DD" };
  if (!inReach(input.day, now))
    return { ok: false, error: "Only the last week can be logged" };
  if (typeof input.label !== "string" || !input.label.trim())
    return { ok: false, error: "Say what was done" };
  const label = input.label.trim();
  if (label.length > LABEL_MAX)
    return { ok: false, error: `Keep it under ${LABEL_MAX} characters` };
  if (input.areaId != null && !isId(input.areaId))
    return { ok: false, error: "That area is not valid" };
  return {
    ok: true,
    value: { day: input.day, label, areaId: (input.areaId as string) ?? null },
  };
}

export type TrialAction = "start" | "keep" | "stop";
export type TrialStatus = "trial" | "kept" | "stopped";

/** The day from which the list is read: at most five weeks back. */
export function checkFrom(input: unknown, now: Date = new Date()): string {
  const earliest = new Date(now.getTime() - 35 * DAY_MS)
    .toISOString()
    .slice(0, 10);
  return isDay(input) && input > earliest ? input : earliest;
}

export function checkTrialAction(input: {
  action?: unknown;
  day?: unknown;
}): Checked<{ action: TrialAction; day: string }> {
  const { action, day } = input;
  if (action !== "start" && action !== "keep" && action !== "stop")
    return { ok: false, error: "Say whether to start, keep or stop" };
  if (!isDay(day))
    return { ok: false, error: "The day must be written YYYY-MM-DD" };
  return { ok: true, value: { action, day } };
}

/**
 * What the trial becomes, or why not. Starting is only for a family that is
 * not logging; keeping and stopping are only for one that is.
 */
export function nextStatus(
  current: TrialStatus | null,
  action: TrialAction,
): Checked<TrialStatus> {
  const logging = current === "trial" || current === "kept";
  if (action === "start")
    return logging
      ? { ok: false, error: "You are already logging" }
      : { ok: true, value: "trial" };
  if (!logging) return { ok: false, error: "Logging has not been started" };
  return { ok: true, value: action === "keep" ? "kept" : "stopped" };
}
