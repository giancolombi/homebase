import {
  areaGaps,
  changesBetween,
  dinnerGaps,
  snagsFor,
  tasksToTalkAbout,
  thisAndLast,
  weekStartOf,
} from "@/lib/weeklySync";
import type { DayPlan } from "@/lib/weekAhead";
import type { Area } from "@/types/area";
import type { CalendarEvent, Task } from "@/types/family";
import type { WeeklySync } from "@/types/weeklySync";
import type { WorkException } from "@/types/work";

const area = (name: string, extra: Partial<Area> = {}): Area => ({
  id: name,
  name,
  ownerId: null,
  standard: "",
  helper: "",
  coverId: null,
  coverNote: "",
  ...extra,
});

const event = (
  title: string,
  memberId: string,
  startTime: string,
  endTime: string,
): CalendarEvent => ({
  id: title,
  title,
  date: "2026-12-29",
  startTime,
  endTime,
  memberId,
  recurrence: "none",
});

const change = (
  memberId: string,
  kind: WorkException["kind"],
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): WorkException => ({
  id: `${memberId}-${kind}-${startDate}`,
  memberId,
  kind,
  startDate,
  startTime,
  endDate,
  endTime,
});

const task = (title: string, extra: Partial<Task> = {}): Task => ({
  id: title,
  title,
  categoryId: "home",
  assignedTo: [],
  recurrence: "none",
  status: "todo",
  createdAt: "2026-12-01T00:00:00Z",
  ...extra,
});

const plan = (day: string, extra: Partial<DayPlan> = {}): DayPlan => ({
  day,
  events: [],
  meals: [],
  tasks: [],
  ...extra,
});

const names: Record<string, string> = { sam: "Sam", alex: "Alex" };
const nameOf = (id: string) => names[id] ?? "Someone";

describe("weekStartOf", () => {
  it("gives the Monday of the week, Sunday included", () => {
    expect(weekStartOf("2026-12-23")).toBe("2026-12-21"); // Wednesday
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(weekStartOf("2026-12-27")).toBe("2026-12-21"); // Sunday
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28"); // across a year
  });
});

describe("snagsFor", () => {
  it("lists an event that clashes with its person's work", () => {
    const plans = [
      plan("2026-12-29", {
        events: [
          event("Swim class", "sam", "18:00", "19:00"),
          event("Playdate", "alex", "18:00", "19:00"),
        ],
      }),
    ];
    const late = [
      change("sam", "late", "2026-12-29", "17:00", "2026-12-29", "20:00"),
    ];
    expect(snagsFor(plans, late, [], nameOf, "alex")).toEqual([
      {
        day: "2026-12-29",
        title: "Swim class",
        detail: "Clashes with Sam's work: Late 17:00–20:00",
      },
    ]);
    expect(snagsFor(plans, late, [], nameOf, "sam")[0].detail).toBe(
      "Clashes with your work: Late 17:00–20:00",
    );
  });

  it("lists areas nobody covers while their owner travels, not covered ones", () => {
    const areas = [
      area("Meals", { ownerId: "sam", coverId: "alex" }),
      area("Bills", { ownerId: "sam" }),
    ];
    const trip = [
      change("sam", "travel", "2026-12-29", "06:00", "2026-12-30", "19:00"),
    ];
    const snags = snagsFor(
      [plan("2026-12-28"), plan("2026-12-29"), plan("2026-12-30")],
      trip,
      areas,
      nameOf,
      "alex",
    );
    expect(snags).toEqual([
      {
        day: "2026-12-29",
        title: "Bills",
        detail: "No one covers this. Sam is away.",
      },
      {
        day: "2026-12-30",
        title: "Bills",
        detail: "No one covers this. Sam is away.",
      },
    ]);
  });

  it("is empty when nothing needs sorting out", () => {
    expect(snagsFor([plan("2026-12-29")], [], [], nameOf, "sam")).toEqual([]);
  });
});

describe("dinnerGaps", () => {
  it("names the days with no dinner, whatever else is planned", () => {
    const plans = [
      plan("2026-12-28", { meals: [{ mealType: "dinner", title: "Curry" }] }),
      plan("2026-12-29", { meals: [{ mealType: "lunch", title: "Soup" }] }),
      plan("2026-12-30"),
    ];
    expect(dinnerGaps(plans)).toEqual(["2026-12-29", "2026-12-30"]);
  });
});

describe("tasksToTalkAbout", () => {
  it("splits late tasks from unfinished ones nobody has", () => {
    const tasks = [
      task("Late and unowned", { deadline: "2026-12-20" }),
      task("Late, has an owner", {
        deadline: "2026-12-21",
        assignedTo: ["sam"],
      }),
      task("Nobody has it"),
      task("Has an owner", { assignedTo: ["alex"] }),
      task("Done, nobody had it", { status: "done" }),
      task("Due today", { deadline: "2026-12-23", assignedTo: ["sam"] }),
    ];
    const { overdue, unowned } = tasksToTalkAbout(tasks, "2026-12-23");
    expect(overdue.map((t) => t.title)).toEqual([
      "Late and unowned",
      "Late, has an owner",
    ]);
    // A late task is listed once, under late.
    expect(unowned.map((t) => t.title)).toEqual(["Nobody has it"]);
  });
});

describe("areaGaps", () => {
  it("finds areas with no owner, no standard or no cover", () => {
    const gaps = areaGaps([
      area("Meals", { ownerId: "sam", standard: "Planned", coverId: "alex" }),
      area("Bills", { ownerId: "sam", standard: "  " }),
      area("Repairs"),
    ]);
    expect(gaps.noOwner.map((a) => a.name)).toEqual(["Repairs"]);
    expect(gaps.noStandard.map((a) => a.name)).toEqual(["Bills", "Repairs"]);
    expect(gaps.noCover.map((a) => a.name)).toEqual(["Bills", "Repairs"]);
  });
});

describe("changesBetween", () => {
  it("keeps one person's changes that touch the days, earliest first", () => {
    const all = [
      change("sam", "travel", "2027-01-04", "06:00", "2027-01-08", "19:00"),
      change("sam", "late", "2026-12-29", "17:00", "2026-12-29", "20:00"),
      change("alex", "late", "2026-12-29", "17:00", "2026-12-29", "20:00"),
      change("sam", "busy", "2027-02-01", "09:00", "2027-02-01", "12:00"),
      change("sam", "travel", "2026-12-20", "06:00", "2026-12-23", "09:00"),
    ];
    expect(
      changesBetween(all, "sam", "2026-12-23", "2027-01-05").map(
        (e) => `${e.kind} ${e.startDate}`,
      ),
    ).toEqual(["travel 2026-12-20", "late 2026-12-29", "travel 2027-01-04"]);
  });
});

describe("thisAndLast", () => {
  const sync = (weekStart: string, notes = ""): WeeklySync => ({
    weekStart,
    notes,
    doneBy: "sam",
    doneAt: `${weekStart}T18:00:00Z`,
  });

  it("finds this week's sync and the one before it", () => {
    const syncs = [
      sync("2026-12-21"),
      sync("2026-12-07", "Book plumber"),
      sync("2026-11-30"),
    ];
    const { thisWeek, last } = thisAndLast(syncs, "2026-12-23");
    expect(thisWeek?.weekStart).toBe("2026-12-21");
    // The week of Dec 14 was skipped: the last one is two weeks back.
    expect(last?.notes).toBe("Book plumber");
  });

  it("has neither when no sync has been done", () => {
    expect(thisAndLast([], "2026-12-23")).toEqual({
      thisWeek: undefined,
      last: undefined,
    });
  });
});
