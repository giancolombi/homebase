import {
  areasWithout,
  byArea,
  quarterLabel,
  quarterMonths,
  quarterOf,
  reviewOf,
  stepQuarter,
  summaryText,
} from "@/lib/goals";
import type { Goal, GoalStatus } from "@/types/goal";

let n = 0;
const goal = (area: string, status: GoalStatus = "on_track"): Goal => ({
  id: `g${++n}`,
  year: 2027,
  area,
  title: `${area} goal ${n}`,
  ownerId: null,
  measure: "",
  status,
  milestones: [1, 2, 3, 4].map(() => ({ text: "", done: false })),
});

describe("quarters", () => {
  it("finds the quarter a day falls in", () => {
    expect(quarterOf("2026-01-01")).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf("2026-03-31")).toEqual({ year: 2026, quarter: 1 });
    expect(quarterOf("2026-04-01")).toEqual({ year: 2026, quarter: 2 });
    expect(quarterOf("2026-12-23")).toEqual({ year: 2026, quarter: 4 });
  });

  it("steps across the turn of the year both ways", () => {
    expect(stepQuarter({ year: 2026, quarter: 4 }, 1)).toEqual({
      year: 2027,
      quarter: 1,
    });
    expect(stepQuarter({ year: 2027, quarter: 1 }, -1)).toEqual({
      year: 2026,
      quarter: 4,
    });
    expect(stepQuarter({ year: 2026, quarter: 2 }, 0)).toEqual({
      year: 2026,
      quarter: 2,
    });
  });

  it("names a quarter and its months", () => {
    expect(quarterLabel({ year: 2026, quarter: 4 })).toBe("Q4 2026");
    expect(quarterMonths(1)).toBe("Jan to Mar");
    expect(quarterMonths(4)).toBe("Oct to Dec");
  });
});

describe("byArea", () => {
  it("groups in the fixed area order and skips empty areas", () => {
    const goals = [goal("Health"), goal("Money"), goal("Health")];
    expect(byArea(goals).map((g) => [g.area, g.goals.length])).toEqual([
      ["Money", 1],
      ["Health", 2],
    ]);
  });

  it("puts goals that were let go last in their area", () => {
    const dropped = goal("Money", "dropped");
    const kept = goal("Money");
    expect(byArea([dropped, kept])[0].goals.map((g) => g.id)).toEqual([
      kept.id,
      dropped.id,
    ]);
  });
});

describe("areasWithout", () => {
  it("lists areas with no goal still being worked on", () => {
    const goals = [goal("Money"), goal("Health", "dropped")];
    expect(areasWithout(goals)).toEqual([
      "Health",
      "Relationship",
      "Family time",
      "Home and help",
      "Personal growth",
      "Family business",
    ]);
  });
});

describe("summaryText", () => {
  it("says none, one or several, and how many are off track", () => {
    expect(summaryText([])).toBe("None yet");
    expect(summaryText([goal("Money", "dropped")])).toBe("None yet");
    expect(summaryText([goal("Money")])).toBe("1 goal");
    expect(
      summaryText([goal("Money"), goal("Health", "off_track"), goal("Health")]),
    ).toBe("3 goals · 1 off track");
  });
});

describe("reviewOf", () => {
  it("finds the review of one quarter only", () => {
    const reviews = [
      { year: 2026, quarter: 4, notes: "a", doneBy: null, doneAt: "" },
      { year: 2026, quarter: 3, notes: "b", doneBy: null, doneAt: "" },
    ];
    expect(reviewOf(reviews, { year: 2026, quarter: 3 })?.notes).toBe("b");
    expect(reviewOf(reviews, { year: 2027, quarter: 3 })).toBeNull();
  });
});
