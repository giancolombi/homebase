import { awayBetween, awayDays, awayText, comingAway } from "@/lib/helpAway";
import type { Area, HelpAway } from "@/types/area";

const away = (startsOn: string, endsOn: string, id = startsOn): HelpAway => ({
  id,
  startsOn,
  endsOn,
});

const area = (name: string, more: Partial<Area> = {}): Area => ({
  id: name,
  name,
  ownerId: null,
  standard: "",
  helper: "Grandma, most Mondays",
  coverId: null,
  coverNote: "",
  ...more,
});

describe("awayDays", () => {
  const today = "2027-02-10";

  it("names the first and the last day", () => {
    expect(awayDays(away("2027-03-01", "2027-04-30"), today)).toBe(
      "Mar 1 – Apr 30",
    );
  });

  it("names one day once", () => {
    expect(awayDays(away("2027-03-01", "2027-03-01"), today)).toBe("Mar 1");
  });

  it("says the year when it is not this year", () => {
    expect(awayDays(away("2028-03-01", "2028-04-30"), today)).toBe(
      "Mar 1 – Apr 30, 2028",
    );
    expect(awayDays(away("2028-03-01", "2028-03-01"), today)).toBe(
      "Mar 1, 2028",
    );
  });

  it("says both years when it runs over New Year", () => {
    expect(awayDays(away("2027-12-20", "2028-01-05"), today)).toBe(
      "Dec 20, 2027 – Jan 5, 2028",
    );
  });
});

describe("awayText", () => {
  it("says so while it lasts, first and last day included", () => {
    const a = away("2027-03-01", "2027-04-30");
    expect(awayText(a, "2027-03-01")).toBe("Away now, until Apr 30");
    expect(awayText(a, "2027-04-30")).toBe("Away now, until Apr 30");
  });

  it("gives the days when it has not started", () => {
    expect(awayText(away("2027-03-01", "2027-04-30"), "2027-02-28")).toBe(
      "Away Mar 1 – Apr 30",
    );
  });

  it("says the year when it ends in another year", () => {
    expect(awayText(away("2027-12-20", "2028-01-05"), "2027-12-25")).toBe(
      "Away now, until Jan 5, 2028",
    );
  });
});

describe("comingAway", () => {
  it("drops what has ended and puts the soonest first", () => {
    const a = area("Childcare", {
      away: [
        away("2027-09-01", "2027-09-14"),
        away("2027-01-01", "2027-01-31"),
        away("2027-03-01", "2027-04-30"),
      ],
    });
    expect(comingAway(a, "2027-04-30").map((x) => x.startsOn)).toEqual([
      "2027-03-01",
      "2027-09-01",
    ]);
  });

  it("is empty for an area that keeps none", () => {
    expect(comingAway(area("Meals"), "2027-01-01")).toEqual([]);
  });
});

describe("awayBetween", () => {
  const areas = [
    area("Cleaning", {
      helper: "A cleaner, weekly",
      away: [away("2027-03-10", "2027-03-10")],
    }),
    area("Childcare", {
      coverNote: "Split the Mondays",
      away: [
        away("2027-03-01", "2027-04-30"),
        away("2027-09-01", "2027-09-14"),
      ],
    }),
    area("Meals"),
  ];

  it("lists every stretch that touches the days, soonest first", () => {
    const lines = awayBetween(areas, "2027-02-25", "2027-03-10");
    expect(lines.map((l) => `${l.area.name} ${l.away.startsOn}`)).toEqual([
      "Childcare 2027-03-01",
      "Cleaning 2027-03-10",
    ]);
  });

  it("says whether a cover is planned", () => {
    const lines = awayBetween(areas, "2027-03-01", "2027-03-31");
    expect(lines.map((l) => l.covered)).toEqual([true, false]);
  });

  it("leaves out what ends before or starts after", () => {
    expect(awayBetween(areas, "2027-05-01", "2027-08-31")).toEqual([]);
    expect(awayBetween(areas, "2027-04-30", "2027-04-30")).toHaveLength(1);
    expect(awayBetween(areas, "2027-09-14", "2027-12-31")).toHaveLength(1);
  });
});
