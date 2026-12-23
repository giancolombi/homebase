import {
  daysFrom,
  overdueTasks,
  planFor,
  withSyncedEvents,
} from "@/lib/weekAhead";
import type {
  CalendarEvent,
  MealPlanEntry,
  Recipe,
  Task,
} from "@/types/family";

const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: "e1",
  title: "Event",
  date: "2027-03-01",
  startTime: "09:00",
  endTime: "10:00",
  memberId: "m1",
  recurrence: "none",
  ...over,
});

const task = (over: Partial<Task>): Task => ({
  id: "t1",
  title: "Task",
  categoryId: "c1",
  assignedTo: [],
  recurrence: "none",
  status: "todo",
  createdAt: "2027-02-01T00:00:00Z",
  ...over,
});

const recipe = (id: string, title: string): Recipe => ({
  id,
  title,
  ingredients: [],
  steps: [],
  tags: [],
});

const nothing = { events: [], tasks: [], mealPlan: [], recipes: [] };

describe("daysFrom", () => {
  it("counts days across the end of a month and a year", () => {
    expect(daysFrom("2026-12-30", 4)).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("does not repeat or skip a day when the clocks change", () => {
    expect(daysFrom("2027-03-13", 3)).toEqual([
      "2027-03-13",
      "2027-03-14",
      "2027-03-15",
    ]);
  });
});

describe("planFor", () => {
  it("shows a repeating event on a later day it falls on", () => {
    const events = [
      event({ id: "weekly", recurrence: "weekly", date: "2027-03-01" }),
      event({ id: "once", date: "2027-03-01" }),
    ];
    const plan = planFor("2027-03-08", { ...nothing, events });
    expect(plan.events.map((e) => e.id)).toEqual(["weekly"]);
  });

  it("puts all-day events first, then orders by start time", () => {
    const events = [
      event({ id: "late", startTime: "18:00", endTime: "19:00" }),
      event({ id: "early", startTime: "07:30", endTime: "08:00" }),
      event({ id: "all", startTime: "00:00", endTime: "23:59" }),
    ];
    const plan = planFor("2027-03-01", { ...nothing, events });
    expect(plan.events.map((e) => e.id)).toEqual(["all", "early", "late"]);
  });

  it("lists meals as breakfast, lunch, dinner and skips a removed recipe", () => {
    const mealPlan: MealPlanEntry[] = [
      { id: "p1", date: "2027-03-01", mealType: "dinner", recipeId: "r1" },
      { id: "p2", date: "2027-03-01", mealType: "breakfast", recipeId: "r2" },
      { id: "p3", date: "2027-03-01", mealType: "lunch", recipeId: "gone" },
      { id: "p4", date: "2027-03-02", mealType: "dinner", recipeId: "r2" },
    ];
    const recipes = [recipe("r1", "Lasagne"), recipe("r2", "Porridge")];
    const plan = planFor("2027-03-01", { ...nothing, mealPlan, recipes });
    expect(plan.meals).toEqual([
      { mealType: "breakfast", title: "Porridge" },
      { mealType: "dinner", title: "Lasagne" },
    ]);
  });

  it("lists tasks due that day, leaving out finished ones", () => {
    const tasks = [
      task({ id: "due", deadline: "2027-03-01" }),
      task({ id: "done", deadline: "2027-03-01", status: "done" }),
      task({ id: "later", deadline: "2027-03-02" }),
      task({ id: "undated" }),
    ];
    const plan = planFor("2027-03-01", { ...nothing, tasks });
    expect(plan.tasks.map((t) => t.id)).toEqual(["due"]);
  });

  it("keeps a task that was just finished here, so the tick can be undone", () => {
    const tasks = [
      task({ id: "done", deadline: "2027-03-01", status: "done" }),
    ];
    const plan = planFor("2027-03-01", {
      ...nothing,
      tasks,
      keepTaskIds: new Set(["done"]),
    });
    expect(plan.tasks.map((t) => t.id)).toEqual(["done"]);
  });
});

describe("overdueTasks", () => {
  it("lists unfinished tasks from earlier days, oldest first", () => {
    const tasks = [
      task({ id: "yesterday", deadline: "2027-02-28" }),
      task({ id: "last-week", deadline: "2027-02-22" }),
      task({ id: "today", deadline: "2027-03-01" }),
      task({ id: "finished", deadline: "2027-02-20", status: "done" }),
      task({ id: "undated" }),
    ];
    expect(overdueTasks(tasks, "2027-03-01").map((t) => t.id)).toEqual([
      "last-week",
      "yesterday",
    ]);
  });
});

describe("withSyncedEvents", () => {
  it("adds synced events and takes a Homebase event once", () => {
    const saved = [event({ id: "home-1", source: "homebase" })];
    const fetched = [
      {
        id: "home-1",
        memberId: "m1",
        title: "Event",
        description: null,
        date: "2027-03-01",
        startTime: "09:00",
        endTime: "10:00",
        recurrence: "none",
        source: "homebase" as const,
      },
      {
        id: "google-1",
        memberId: "m2",
        title: "Dentist",
        description: null,
        date: "2027-03-01",
        startTime: "14:00",
        endTime: "15:00",
        recurrence: "none",
        source: "google" as const,
      },
    ];
    const all = withSyncedEvents(saved, fetched);
    expect(all.map((e) => e.id)).toEqual(["home-1", "google-1"]);
    expect(withSyncedEvents(saved, undefined)).toEqual(saved);
  });
});
