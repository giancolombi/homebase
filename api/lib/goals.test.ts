import { describe, expect, it } from "vitest";

import { checkGoal, checkQuarter, checkYear } from "./goals";

const OWNER = "7b0e7f0e-6d0f-4d6b-9a52-0d8f0f6f3a11";

const goal = (over: Record<string, unknown> = {}) => ({
  year: 2027,
  area: "Money",
  title: "Save six months of costs",
  ...over,
});

describe("checkYear", () => {
  it("takes a year as a number or as text", () => {
    expect(checkYear(2027)).toEqual({ ok: true, value: 2027 });
    expect(checkYear("2027")).toEqual({ ok: true, value: 2027 });
  });

  it("refuses anything that is not a plausible year", () => {
    for (const bad of [undefined, "", "27", "next", 1999, 2101, 2027.5])
      expect(checkYear(bad).ok).toBe(false);
  });
});

describe("checkQuarter", () => {
  it("takes 1 to 4 only", () => {
    expect(checkQuarter("4")).toEqual({ ok: true, value: 4 });
    expect(checkQuarter(1)).toEqual({ ok: true, value: 1 });
    for (const bad of [0, 5, "0", "5", "Q1", undefined])
      expect(checkQuarter(bad).ok).toBe(false);
  });
});

describe("checkGoal", () => {
  it("fills in a shared owner, on track, and four empty steps", () => {
    const checked = checkGoal(goal());
    expect(checked).toEqual({
      ok: true,
      value: {
        year: 2027,
        area: "Money",
        title: "Save six months of costs",
        ownerId: null,
        measure: "",
        status: "on_track",
        milestones: [
          { text: "", done: false },
          { text: "", done: false },
          { text: "", done: false },
          { text: "", done: false },
        ],
      },
    });
  });

  it("keeps an owner, a measure, a status and the steps", () => {
    const checked = checkGoal(
      goal({
        ownerId: OWNER,
        measure: "  Six months of costs in savings ",
        status: "off_track",
        milestones: [
          { text: " Open the account ", done: true },
          { text: "Two months saved", done: false },
          { text: "" },
          {},
        ],
      }),
    );
    expect(checked.ok && checked.value.ownerId).toBe(OWNER);
    expect(checked.ok && checked.value.measure).toBe(
      "Six months of costs in savings",
    );
    expect(checked.ok && checked.value.status).toBe("off_track");
    expect(checked.ok && checked.value.milestones).toEqual([
      { text: "Open the account", done: true },
      { text: "Two months saved", done: false },
      { text: "", done: false },
      { text: "", done: false },
    ]);
  });

  it("does not let an empty step count as reached", () => {
    const checked = checkGoal(
      goal({
        milestones: [
          { text: "", done: true },
          { text: "  ", done: true },
          { text: "A", done: true },
          { text: "B", done: "yes" },
        ],
      }),
    );
    expect(checked.ok && checked.value.milestones.map((m) => m.done)).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it("needs a goal area from the list", () => {
    expect(checkGoal(goal({ area: "Chores" }))).toEqual({
      ok: false,
      error: "Choose one of the goal areas",
    });
    expect(checkGoal(goal({ area: undefined })).ok).toBe(false);
  });

  it("needs a title of a sensible length", () => {
    expect(checkGoal(goal({ title: "  " }))).toEqual({
      ok: false,
      error: "Say what the goal is",
    });
    expect(checkGoal(goal({ title: "x".repeat(100) })).ok).toBe(true);
    expect(checkGoal(goal({ title: "x".repeat(101) })).ok).toBe(false);
  });

  it("refuses a long measure or step, a wrong number of steps, an unknown status or person", () => {
    expect(checkGoal(goal({ measure: "x".repeat(201) })).ok).toBe(false);
    expect(checkGoal(goal({ measure: 7 })).ok).toBe(false);
    expect(
      checkGoal(goal({ milestones: [{ text: "a" }, { text: "b" }] })).ok,
    ).toBe(false);
    expect(
      checkGoal(
        goal({
          milestones: [{ text: "x".repeat(121) }, {}, {}, {}],
        }),
      ).ok,
    ).toBe(false);
    expect(checkGoal(goal({ status: "winning" })).ok).toBe(false);
    expect(checkGoal(goal({ ownerId: "someone" })).ok).toBe(false);
    expect(checkGoal(goal({ year: "soon" })).ok).toBe(false);
  });
});
