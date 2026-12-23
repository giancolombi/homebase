import { coverOn, describeCover } from "@/lib/areas";
import { overdueTasks } from "@/lib/weekAhead";
import type { DayPlan } from "@/lib/weekAhead";
import { clashFor, describeSpan } from "@/lib/workSchedule";
import type { Area } from "@/types/area";
import type { Task } from "@/types/family";
import type { WeeklySync } from "@/types/weeklySync";
import type { WorkException } from "@/types/work";

// What the weekly sync page shows, worked out from what the family already
// keeps, so nobody has to prepare for it.

/** The Monday of the week a day falls in. Weeks are named by their Monday. */
export function weekStartOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Something in the days ahead that the two of you need to sort out. */
export interface Snag {
  day: string;
  title: string;
  detail: string;
}

/**
 * Events that clash with their person's work, and areas left with no cover
 * while their owner travels, over the days given.
 */
export function snagsFor(
  plans: DayPlan[],
  exceptions: WorkException[],
  areas: Area[],
  nameOf: (memberId: string) => string,
  readerId: string | null,
): Snag[] {
  const snags: Snag[] = [];
  for (const plan of plans) {
    for (const event of plan.events) {
      const clash = clashFor(event, plan.day, exceptions);
      if (!clash) continue;
      const who =
        event.memberId === readerId ? "your" : `${nameOf(event.memberId)}'s`;
      snags.push({
        day: plan.day,
        title: event.title,
        detail: `Clashes with ${who} work: ${describeSpan(clash)}`,
      });
    }
    for (const line of coverOn(plan.day, areas, exceptions)) {
      if (line.coverId) continue;
      const { title, detail } = describeCover(line, nameOf, readerId);
      snags.push({
        day: plan.day,
        title,
        detail: `No one covers this. ${detail}.`,
      });
    }
  }
  return snags;
}

/** The days, of those given, with no dinner planned. */
export function dinnerGaps(plans: DayPlan[]): string[] {
  return plans
    .filter((plan) => !plan.meals.some((m) => m.mealType === "dinner"))
    .map((plan) => plan.day);
}

/** Tasks worth a word: late ones, and unfinished ones nobody has. */
export function tasksToTalkAbout(
  tasks: Task[],
  today: string,
): { overdue: Task[]; unowned: Task[] } {
  const overdue = overdueTasks(tasks, today);
  const late = new Set(overdue.map((t) => t.id));
  return {
    overdue,
    unowned: tasks.filter(
      (t) =>
        t.status !== "done" && t.assignedTo.length === 0 && !late.has(t.id),
    ),
  };
}

/** Areas still missing an owner, a written standard or a cover. */
export function areaGaps(areas: Area[]): {
  noOwner: Area[];
  noStandard: Area[];
  noCover: Area[];
} {
  return {
    noOwner: areas.filter((a) => !a.ownerId),
    noStandard: areas.filter((a) => !a.standard.trim()),
    noCover: areas.filter((a) => !a.coverId),
  };
}

/** One person's work changes that touch the days from `from` to `to`. */
export function changesBetween(
  exceptions: WorkException[],
  memberId: string,
  from: string,
  to: string,
): WorkException[] {
  return exceptions
    .filter(
      (e) => e.memberId === memberId && e.endDate >= from && e.startDate <= to,
    )
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.startTime.localeCompare(b.startTime),
    );
}

/** This week's sync if it is done, and the one before it to pick up from. */
export function thisAndLast(
  syncs: WeeklySync[],
  today: string,
): { thisWeek: WeeklySync | undefined; last: WeeklySync | undefined } {
  const week = weekStartOf(today);
  const earlier = syncs
    .filter((s) => s.weekStart < week)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  return {
    thisWeek: syncs.find((s) => s.weekStart === week),
    last: earlier[0],
  };
}
