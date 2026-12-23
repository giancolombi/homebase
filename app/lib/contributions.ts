import { format, parseISO } from "date-fns";

import { plusDays } from "@/lib/capture";
import { daysFrom } from "@/lib/weekAhead";
import type { Area } from "@/types/area";
import type { Contribution, ContributionTrial } from "@/types/contribution";

// Who did what, in words. Nothing here adds people up against each other:
// there are no totals, no order by amount, and no score.

/** Thinking ahead is work too, and belongs to no one area. */
export const PLANNING = "Planning";
export const TRIAL_WEEKS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

export type TrialPhase = "none" | "running" | "ended" | "kept" | "stopped";

/** Where the family is with logging, and which trial week it is. */
export function trialState(
  trial: ContributionTrial | null | undefined,
  today: string,
): { phase: TrialPhase; week?: number } {
  if (!trial) return { phase: "none" };
  if (trial.status === "stopped") return { phase: "stopped" };
  if (trial.status === "kept") return { phase: "kept" };
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) -
      Date.parse(`${trial.startedOn}T00:00:00Z`)) /
      DAY_MS,
  );
  if (days >= TRIAL_WEEKS * 7) return { phase: "ended" };
  return { phase: "running", week: Math.floor(Math.max(days, 0) / 7) + 1 };
}

/** Logging goes on after the four weeks until the family decides. */
export const isLogging = (phase: TrialPhase) =>
  phase === "running" || phase === "ended" || phase === "kept";

/** The seven days that end today. */
export const lastSevenDays = (today: string) =>
  daysFrom(plusDays(today, -6), 7);

export interface Chip {
  label: string;
  areaId: string | null;
}

/** One chip per area, then planning. */
export function chipsFor(areas: Area[]): Chip[] {
  const chips: Chip[] = areas.map((a) => ({ label: a.name, areaId: a.id }));
  const hasPlanning = areas.some(
    (a) => a.name.trim().toLowerCase() === PLANNING.toLowerCase(),
  );
  return hasPlanning ? chips : [...chips, { label: PLANNING, areaId: null }];
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** What this person logged for this chip on this day, if anything. */
export function loggedFor(
  contributions: Contribution[],
  memberId: string | null,
  day: string,
  chip: Chip,
): Contribution | undefined {
  return contributions.find(
    (c) =>
      c.memberId === memberId && c.day === day && same(c.label, chip.label),
  );
}

/** Everyone but the reader, then the reader: the other's work is read first. */
export function othersFirst(
  memberIds: string[],
  readerId: string | null,
): string[] {
  return [
    ...memberIds.filter((id) => id !== readerId),
    ...memberIds.filter((id) => id === readerId),
  ];
}

export interface DoneLine {
  label: string;
  /** The days it was done on, earliest first. */
  days: string[];
}

export interface PersonSummary {
  memberId: string;
  lines: DoneLine[];
}

/**
 * What each person did over the given days, in the order the people are
 * given. Lines go by name, never by how much.
 */
export function summarise(
  contributions: Contribution[],
  days: string[],
  memberIds: string[],
): PersonSummary[] {
  const window = new Set(days);
  return memberIds.map((memberId) => {
    const lines = new Map<string, DoneLine>();
    for (const c of contributions) {
      if (c.memberId !== memberId || !window.has(c.day)) continue;
      const key = c.label.trim().toLowerCase();
      const line = lines.get(key) ?? { label: c.label, days: [] };
      if (!line.days.includes(c.day)) line.days.push(c.day);
      lines.set(key, line);
    }
    return {
      memberId,
      lines: [...lines.values()]
        .map((line) => ({ ...line, days: [...line.days].sort() }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    };
  });
}

/** "Mon, Tue, Thu", or "Every day" when it was all of them. */
export function describeDays(days: string[], window: string[]): string {
  if (window.every((day) => days.includes(day))) return "Every day";
  return days.map((day) => format(parseISO(day), "EEE")).join(", ");
}
