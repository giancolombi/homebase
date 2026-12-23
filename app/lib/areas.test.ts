import {
  byOwner,
  coverOn,
  describeCover,
  STARTER_AREAS,
  unusedStarters,
} from "@/lib/areas";
import type { Area } from "@/types/area";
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

const trip = (
  memberId: string,
  startDate: string,
  endDate: string,
  kind: WorkException["kind"] = "travel",
): WorkException => ({
  id: `${memberId}-${startDate}`,
  memberId,
  kind,
  startDate,
  startTime: "06:00",
  endDate,
  endTime: "19:00",
});

const names: Record<string, string> = { sam: "Sam", alex: "Alex" };
const nameOf = (id: string) => names[id];

describe("unusedStarters", () => {
  it("leaves out names already used, whatever the capitals", () => {
    const left = unusedStarters([area("laundry"), area("Meals ")]);
    expect(left).not.toContain("Laundry");
    expect(left).not.toContain("Meals");
    expect(left).toHaveLength(STARTER_AREAS.length - 2);
  });
});

describe("byOwner", () => {
  it("lists every adult, even one who owns nothing", () => {
    const groups = byOwner(
      [area("Meals", { ownerId: "sam" }), area("Bills", { ownerId: "sam" })],
      ["sam", "alex"],
    );
    expect(groups.map((g) => [g.ownerId, g.areas.map((a) => a.name)])).toEqual([
      ["sam", ["Meals", "Bills"]],
      ["alex", []],
    ]);
  });

  it("puts areas nobody owns last, with those whose owner has left", () => {
    const groups = byOwner(
      [
        area("Repairs"),
        area("Meals", { ownerId: "sam" }),
        area("Garden", { ownerId: "someone-gone" }),
      ],
      ["sam"],
    );
    expect(groups[1]).toEqual({
      ownerId: null,
      areas: [
        expect.objectContaining({ name: "Repairs" }),
        expect.objectContaining({ name: "Garden" }),
      ],
    });
  });
});

describe("coverOn", () => {
  const areas = [
    area("Meals", { ownerId: "sam", coverId: "alex" }),
    area("Laundry", { ownerId: "sam", coverId: "alex" }),
    area("Bills", { ownerId: "sam" }),
    area("Cleaning", { ownerId: "alex", coverId: "sam" }),
  ];

  it("says who covers the traveller's areas on each day of the trip", () => {
    const trips = [trip("sam", "2026-03-10", "2026-03-12")];
    expect(coverOn("2026-03-11", areas, trips)).toEqual([
      { ownerId: "sam", coverId: "alex", areaNames: ["Meals", "Laundry"] },
      { ownerId: "sam", coverId: null, areaNames: ["Bills"] },
    ]);
    expect(coverOn("2026-03-09", areas, trips)).toEqual([]);
    expect(coverOn("2026-03-13", areas, trips)).toEqual([]);
  });

  it("only counts travel, not a late day or a busy stretch", () => {
    const late = [trip("sam", "2026-03-10", "2026-03-10", "late")];
    expect(coverOn("2026-03-10", areas, late)).toEqual([]);
  });

  it("has no cover when the cover is away too", () => {
    const trips = [
      trip("sam", "2026-03-10", "2026-03-10"),
      trip("alex", "2026-03-10", "2026-03-10"),
    ];
    expect(coverOn("2026-03-10", areas, trips)).toEqual([
      {
        ownerId: "sam",
        coverId: null,
        areaNames: ["Meals", "Laundry", "Bills"],
      },
      { ownerId: "alex", coverId: null, areaNames: ["Cleaning"] },
    ]);
  });
});

describe("describeCover", () => {
  it("speaks to the reader", () => {
    const line = {
      ownerId: "sam",
      coverId: "alex",
      areaNames: ["Meals", "Laundry"],
    };
    expect(describeCover(line, nameOf, "alex")).toEqual({
      title: "You cover Meals, Laundry",
      detail: "Sam is away",
    });
    expect(describeCover(line, nameOf, "sam")).toEqual({
      title: "Alex covers Meals, Laundry",
      detail: "You are away",
    });
  });

  it("warns when no one covers", () => {
    const line = { ownerId: "sam", coverId: null, areaNames: ["Bills"] };
    expect(describeCover(line, nameOf, "alex")).toEqual({
      title: "Bills",
      detail: "Sam is away",
      warning: "No one covers this",
    });
  });
});
