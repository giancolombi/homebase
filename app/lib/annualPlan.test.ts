import {
  areasLine,
  carriedDraft,
  inSeason,
  leaningOnHelp,
  lookBack,
  planOf,
  planningYear,
  stillOpen,
} from "@/lib/annualPlan";
import type { Area } from "@/types/area";
import type { Goal, GoalStatus } from "@/types/goal";

const goal = (title: string, status: GoalStatus, over = {}): Goal => ({
  id: title,
  year: 2026,
  area: "Money",
  title,
  ownerId: "m1",
  measure: "We can say so",
  status,
  milestones: [
    { text: "Start", done: true },
    { text: "", done: false },
    { text: "", done: false },
    { text: "", done: false },
  ],
  ...over,
});

const area = (name: string, over: Partial<Area> = {}): Area => ({
  id: name,
  name,
  ownerId: "m1",
  standard: "",
  helper: "",
  coverId: null,
  coverNote: "",
  ...over,
});

describe("planningYear", () => {
  it("is next year from November on", () => {
    expect(planningYear("2026-12-26")).toBe(2027);
    expect(planningYear("2026-11-01")).toBe(2027);
  });

  it("is this year before that", () => {
    expect(planningYear("2027-01-03")).toBe(2027);
    expect(planningYear("2026-10-31")).toBe(2026);
  });
});

describe("inSeason", () => {
  it("is November through January", () => {
    for (const day of ["2026-11-01", "2026-12-26", "2027-01-31"])
      expect(inSeason(day)).toBe(true);
    for (const day of ["2026-10-31", "2027-02-01", "2027-06-15"])
      expect(inSeason(day)).toBe(false);
  });
});

describe("planOf", () => {
  it("finds the year's plan, or nothing", () => {
    const plans = [{ year: 2027, notes: "n", doneBy: null, doneAt: "" }];
    expect(planOf(plans, 2027)?.notes).toBe("n");
    expect(planOf(plans, 2026)).toBeNull();
  });
});

describe("lookBack", () => {
  it("counts goals by where they ended, done first", () => {
    expect(
      lookBack([
        goal("a", "on_track"),
        goal("b", "done"),
        goal("c", "done"),
        goal("d", "dropped"),
        goal("e", "off_track"),
      ]),
    ).toBe("5 goals: 2 done, 1 on track, 1 off track, 1 let go");
    expect(lookBack([goal("a", "done")])).toBe("1 goal: 1 done");
  });

  it("says so when there were none", () => {
    expect(lookBack([])).toBe("No goals were set.");
  });
});

describe("stillOpen", () => {
  it("lists goals that are neither done nor let go", () => {
    const open = stillOpen(
      [
        goal("Roof fund", "on_track"),
        goal("Run 5k", "off_track"),
        goal("Pay off car", "done"),
        goal("Learn piano", "dropped"),
      ],
      [],
    );
    expect(open.map((o) => o.goal.title)).toEqual(["Roof fund", "Run 5k"]);
    expect(open.every((o) => !o.carried)).toBe(true);
  });

  it("knows a goal that the new year already has", () => {
    const open = stillOpen(
      [goal("Roof fund", "on_track"), goal("Run 5k", "off_track")],
      [
        goal(" roof FUND ", "on_track", { year: 2027 }),
        goal("Run 5k", "on_track", { year: 2027, area: "Health" }),
      ],
    );
    expect(open.map((o) => o.carried)).toEqual([true, false]);
  });
});

describe("carriedDraft", () => {
  it("is the same goal for the new year, with a fresh start", () => {
    const draft = carriedDraft(goal("Roof fund", "off_track"), 2027);
    expect(draft).toEqual({
      year: 2027,
      area: "Money",
      title: "Roof fund",
      ownerId: "m1",
      measure: "We can say so",
      status: "on_track",
      milestones: [1, 2, 3, 4].map(() => ({ text: "", done: false })),
    });
    expect("id" in draft).toBe(false);
  });
});

describe("leaningOnHelp and areasLine", () => {
  const areas = [
    area("Laundry"),
    area("Cleaning", { helper: "Cleaner, weekly" }),
    area("Mondays", { helper: "Grandma", coverNote: "Sam takes Mondays off" }),
    area("Bins", { ownerId: null }),
  ];

  it("lists areas with outside help and whether cover is planned", () => {
    expect(leaningOnHelp(areas).map((a) => [a.area.name, a.covered])).toEqual([
      ["Cleaning", false],
      ["Mondays", true],
    ]);
    expect(leaningOnHelp([area("x", { helper: "G", coverId: "m2" })])).toEqual([
      { area: expect.objectContaining({ name: "x" }), covered: true },
    ]);
  });

  it("sums the areas up in one line", () => {
    expect(areasLine(areas)).toBe(
      "4 areas · 1 with no owner · 1 leans on help with no cover plan",
    );
    expect(areasLine([area("Laundry")])).toBe("1 area");
    expect(areasLine([])).toBe("No areas yet.");
  });
});
