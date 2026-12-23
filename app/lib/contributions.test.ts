import {
  chipsFor,
  describeDays,
  isLogging,
  lastSevenDays,
  loggedFor,
  othersFirst,
  summarise,
  trialState,
} from "@/lib/contributions";
import type { Area } from "@/types/area";
import type { Contribution } from "@/types/contribution";

const TODAY = "2026-12-23"; // a Wednesday

const area = (name: string): Area => ({
  id: `id-${name}`,
  name,
  ownerId: null,
  standard: "",
  helper: "",
  coverId: null,
  coverNote: "",
});

const did = (memberId: string, day: string, label: string): Contribution => ({
  id: `${memberId}-${day}-${label}`,
  memberId,
  day,
  label,
  areaId: null,
});

describe("trialState", () => {
  it("has no phase before a trial, and reads kept and stopped as they are", () => {
    expect(trialState(null, TODAY)).toEqual({ phase: "none" });
    expect(
      trialState({ startedOn: "2026-01-01", status: "kept" }, TODAY),
    ).toEqual({ phase: "kept" });
    expect(
      trialState({ startedOn: "2026-12-20", status: "stopped" }, TODAY),
    ).toEqual({ phase: "stopped" });
  });

  it("counts the trial week from the day it started", () => {
    const on = (startedOn: string) =>
      trialState({ startedOn, status: "trial" }, TODAY);
    expect(on("2026-12-23")).toEqual({ phase: "running", week: 1 });
    expect(on("2026-12-17")).toEqual({ phase: "running", week: 1 });
    expect(on("2026-12-16")).toEqual({ phase: "running", week: 2 });
    expect(on("2026-11-26")).toEqual({ phase: "running", week: 4 });
    // A family a day ahead of this clock is still in week 1.
    expect(on("2026-12-24")).toEqual({ phase: "running", week: 1 });
  });

  it("ends after four weeks, and logging goes on until they decide", () => {
    const ended = trialState(
      { startedOn: "2026-11-25", status: "trial" },
      TODAY,
    );
    expect(ended).toEqual({ phase: "ended" });
    expect(isLogging(ended.phase)).toBe(true);
    expect(isLogging("running")).toBe(true);
    expect(isLogging("kept")).toBe(true);
    expect(isLogging("none")).toBe(false);
    expect(isLogging("stopped")).toBe(false);
  });
});

describe("lastSevenDays", () => {
  it("ends today", () => {
    const days = lastSevenDays(TODAY);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-12-17");
    expect(days[6]).toBe(TODAY);
  });
});

describe("chipsFor", () => {
  it("gives one chip per area, then planning", () => {
    expect(chipsFor([area("Laundry"), area("Meals")])).toEqual([
      { label: "Laundry", areaId: "id-Laundry" },
      { label: "Meals", areaId: "id-Meals" },
      { label: "Planning", areaId: null },
    ]);
  });

  it("still offers planning with no areas, and never twice", () => {
    expect(chipsFor([])).toEqual([{ label: "Planning", areaId: null }]);
    expect(chipsFor([area("planning")])).toEqual([
      { label: "planning", areaId: "id-planning" },
    ]);
  });
});

describe("loggedFor", () => {
  it("finds this person's log for the chip on the day, whatever the case", () => {
    const all = [
      did("sam", TODAY, "meals"),
      did("alex", TODAY, "Laundry"),
      did("sam", "2026-12-22", "Laundry"),
    ];
    const chip = (label: string) => ({ label, areaId: null });
    expect(loggedFor(all, "sam", TODAY, chip("Meals"))?.id).toBe(
      "sam-2026-12-23-meals",
    );
    expect(loggedFor(all, "sam", TODAY, chip("Laundry"))).toBeUndefined();
    expect(loggedFor(all, null, TODAY, chip("Meals"))).toBeUndefined();
  });
});

describe("othersFirst", () => {
  it("puts the reader last", () => {
    expect(othersFirst(["sam", "alex"], "sam")).toEqual(["alex", "sam"]);
    expect(othersFirst(["sam", "alex"], "alex")).toEqual(["sam", "alex"]);
    expect(othersFirst(["sam", "alex"], null)).toEqual(["sam", "alex"]);
  });
});

describe("summarise", () => {
  const days = lastSevenDays(TODAY);

  it("lists what each person did by name, with the days, in the order given", () => {
    const all = [
      did("sam", "2026-12-22", "Planning"),
      did("sam", "2026-12-21", "Meals"),
      did("sam", "2026-12-23", "Meals"),
      did("alex", "2026-12-23", "Laundry"),
      // Before the seven days: left out.
      did("alex", "2026-12-10", "Meals"),
    ];
    expect(summarise(all, days, ["alex", "sam"])).toEqual([
      {
        memberId: "alex",
        lines: [{ label: "Laundry", days: ["2026-12-23"] }],
      },
      {
        memberId: "sam",
        lines: [
          { label: "Meals", days: ["2026-12-21", "2026-12-23"] },
          { label: "Planning", days: ["2026-12-22"] },
        ],
      },
    ]);
  });

  it("keeps a person who logged nothing, with no lines", () => {
    expect(summarise([], days, ["alex"])).toEqual([
      { memberId: "alex", lines: [] },
    ]);
  });

  it("does not order lines by how much was done", () => {
    const all = [
      ...days.map((day) => did("sam", day, "Zebra care")),
      did("sam", TODAY, "Admin"),
    ];
    expect(
      summarise(all, days, ["sam"])[0].lines.map((line) => line.label),
    ).toEqual(["Admin", "Zebra care"]);
  });
});

describe("describeDays", () => {
  const window = lastSevenDays(TODAY);

  it("names the weekdays", () => {
    expect(describeDays(["2026-12-21", "2026-12-23"], window)).toBe("Mon, Wed");
  });

  it("says every day when it was all seven", () => {
    expect(describeDays(window, window)).toBe("Every day");
  });
});
