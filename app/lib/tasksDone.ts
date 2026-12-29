import { format, parseISO } from "date-fns";

import type { Task } from "@/types/family";

// Who finished a task, and when. The server keeps both when a task is marked
// done; tasks finished before that was kept have neither, and say nothing.

/**
 * What a change to a task's status does to who-and-when, for the screen
 * before the server answers: marking done stamps it, reopening clears it,
 * and any other change leaves it alone.
 */
export function stampDone(
  task: Pick<Task, "status"> | undefined,
  updates: Partial<Task>,
  memberId: string | null,
  now: string,
): Partial<Task> {
  if (updates.status === undefined) return updates;
  if (updates.status !== "done")
    return { ...updates, completedAt: undefined, completedBy: undefined };
  if (task?.status === "done") return updates;
  return { ...updates, completedAt: now, completedBy: memberId ?? undefined };
}

/** The local day a task was finished: YYYY-MM-DD. */
export const doneDay = (task: Pick<Task, "completedAt">) =>
  task.completedAt ? format(new Date(task.completedAt), "yyyy-MM-dd") : null;

/**
 * "Done by you today", "Done by Alex on Mon, Dec 28". null when the task is
 * not done or it was never kept who finished it.
 */
export function doneLine(
  task: Pick<Task, "status" | "completedAt" | "completedBy">,
  nameOf: (memberId: string) => string | null,
  readerId: string | null,
  today: string,
): string | null {
  const day = doneDay(task);
  if (task.status !== "done" || !day) return null;
  const when =
    day === today ? "today" : `on ${format(parseISO(day), "EEE, MMM d")}`;
  if (!task.completedBy) return `Done ${when}`;
  const who = task.completedBy === readerId ? "you" : nameOf(task.completedBy);
  return who ? `Done by ${who} ${when}` : `Done ${when}`;
}

export interface FinishedGroup {
  /** Who finished them. null: not kept, or that person has left. */
  memberId: string | null;
  tasks: Task[];
}

/**
 * Tasks finished on the days `from`..`to`, under who finished them: every
 * person in the order given who finished something, then the rest. Titles
 * only, newest first. Nothing is counted or scored.
 */
export function finishedBetween(
  tasks: Task[],
  from: string,
  to: string,
  memberIds: string[],
): FinishedGroup[] {
  const finished = tasks
    .filter((t) => {
      const day = doneDay(t);
      return t.status === "done" && !!day && day >= from && day <= to;
    })
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));
  const known = (t: Task) =>
    !!t.completedBy && memberIds.includes(t.completedBy);
  const groups: FinishedGroup[] = memberIds
    .map((memberId) => ({
      memberId,
      tasks: finished.filter((t) => t.completedBy === memberId),
    }))
    .filter((g) => g.tasks.length > 0);
  const rest = finished.filter((t) => !known(t));
  if (rest.length > 0) groups.push({ memberId: null, tasks: rest });
  return groups;
}
