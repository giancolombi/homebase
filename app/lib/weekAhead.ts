import { occursOn } from "@/lib/recurrence";
import type { CalendarEventResponse } from "@/lib/api";
import type {
  CalendarEvent,
  MealPlanEntry,
  MealType,
  Recipe,
  Task,
} from "@/types/family";

export interface PlannedMeal {
  mealType: MealType;
  title: string;
}

/** Everything the family has on one day. */
export interface DayPlan {
  day: string; // yyyy-MM-dd
  events: CalendarEvent[];
  meals: PlannedMeal[];
  tasks: Task[];
}

interface Sources {
  events: CalendarEvent[];
  tasks: Task[];
  mealPlan: MealPlanEntry[];
  recipes: Recipe[];
  /** Tasks to keep showing after they are finished, so a tick made by
   *  mistake can be undone where it was made. */
  keepTaskIds?: Set<string>;
}

const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** The given day and the days after it. Days are counted in UTC so a clock
 *  change never repeats or skips one. */
export function daysFrom(day: string, count: number): string[] {
  const start = Date.parse(`${day}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(start + i * DAY_MS).toISOString().slice(0, 10),
  );
}

export function isAllDay(event: CalendarEvent): boolean {
  if (event.allDay) return true;
  // Some calendars send 00:00 to 23:59 without saying "all day".
  return event.startTime === "00:00" && event.endTime === "23:59";
}

/** All-day events first, then by start time. */
function byStart(a: CalendarEvent, b: CalendarEvent): number {
  const allDay = Number(isAllDay(b)) - Number(isAllDay(a));
  if (allDay !== 0) return allDay;
  return (
    a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title)
  );
}

const showTask = (task: Task, keep?: Set<string>) =>
  task.status !== "done" || !!keep?.has(task.id);

/** Events made in Homebase are saved on this device; events from a synced
 *  calendar are fetched. The fetch also returns the Homebase ones, so each
 *  event is taken once. */
export function withSyncedEvents(
  saved: CalendarEvent[],
  fetched: CalendarEventResponse[] | undefined,
): CalendarEvent[] {
  const savedIds = new Set(saved.map((e) => e.id));
  const synced: CalendarEvent[] = (fetched ?? [])
    .filter((e) => !savedIds.has(e.id))
    .map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description || undefined,
      date: e.date,
      startTime: e.startTime,
      endTime: e.endTime,
      memberId: e.memberId,
      recurrence: e.recurrence as CalendarEvent["recurrence"],
      source: e.source,
      allDay: e.allDay,
      location: e.location || undefined,
    }));
  return [...saved, ...synced];
}

export function planFor(day: string, sources: Sources): DayPlan {
  const { events, tasks, mealPlan, recipes, keepTaskIds } = sources;
  const recipeTitles = new Map(recipes.map((r) => [r.id, r.title]));
  return {
    day,
    events: events
      .filter((e) => occursOn(e.date.slice(0, 10), e.recurrence, day))
      .sort(byStart),
    meals: MEAL_ORDER.flatMap((mealType) =>
      mealPlan
        .filter(
          (m) =>
            m.mealType === mealType &&
            m.date.slice(0, 10) === day &&
            recipeTitles.has(m.recipeId),
        )
        .map((m) => ({ mealType, title: recipeTitles.get(m.recipeId)! })),
    ),
    tasks: tasks.filter(
      (t) => t.deadline?.slice(0, 10) === day && showTask(t, keepTaskIds),
    ),
  };
}

/** Tasks whose day has passed, oldest first. A task due today is not late
 *  until tomorrow. */
export function overdueTasks(
  tasks: Task[],
  today: string,
  keepTaskIds?: Set<string>,
): Task[] {
  return tasks
    .filter((t) => {
      const due = t.deadline?.slice(0, 10);
      return !!due && due < today && showTask(t, keepTaskIds);
    })
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
}
