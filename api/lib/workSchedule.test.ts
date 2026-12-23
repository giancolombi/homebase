import { describe, it, expect } from "vitest";

import { checkException, checkWeek, isDay, isId } from "./workSchedule.js";

describe("checkWeek", () => {
  it("accepts a usual week and keeps only the fields it knows", () => {
    const week = checkWeek([
      { weekday: 1, startTime: "09:00", endTime: "17:00", note: "x" },
      { weekday: 5, startTime: "08:30", endTime: "12:00" },
    ]);
    expect(week).toEqual({
      ok: true,
      value: [
        { weekday: 1, startTime: "09:00", endTime: "17:00" },
        { weekday: 5, startTime: "08:30", endTime: "12:00" },
      ],
    });
  });

  it("accepts an empty week, which clears the hours", () => {
    expect(checkWeek([])).toEqual({ ok: true, value: [] });
  });

  it("refuses a day that ends before it starts, a repeat and a bad time", () => {
    expect(
      checkWeek([{ weekday: 1, startTime: "17:00", endTime: "09:00" }]).ok,
    ).toBe(false);
    expect(
      checkWeek([
        { weekday: 1, startTime: "09:00", endTime: "17:00" },
        { weekday: 1, startTime: "18:00", endTime: "19:00" },
      ]).ok,
    ).toBe(false);
    expect(
      checkWeek([{ weekday: 1, startTime: "9am", endTime: "17:00" }]).ok,
    ).toBe(false);
    expect(
      checkWeek([{ weekday: 7, startTime: "09:00", endTime: "17:00" }]).ok,
    ).toBe(false);
    expect(checkWeek("monday").ok).toBe(false);
  });
});

describe("checkException", () => {
  const good = {
    kind: "travel",
    startDate: "2027-01-05",
    startTime: "06:00",
    endDate: "2027-01-07",
    endTime: "19:00",
  };

  it("keeps only the type, the start and the end", () => {
    const checked = checkException({
      ...good,
      title: "Board meeting",
      attendees: ["someone"],
    });
    expect(checked).toEqual({ ok: true, value: good });
  });

  it("refuses an unknown type", () => {
    expect(checkException({ ...good, kind: "meeting" }).ok).toBe(false);
  });

  it("refuses an end that is not after the start", () => {
    expect(
      checkException({ ...good, endDate: "2027-01-05", endTime: "06:00" }).ok,
    ).toBe(false);
    expect(checkException({ ...good, endDate: "2027-01-04" }).ok).toBe(false);
  });

  it("refuses a day that does not exist", () => {
    expect(checkException({ ...good, startDate: "2027-02-30" }).ok).toBe(false);
  });
});

describe("isDay and isId", () => {
  it("know a written day from other text", () => {
    expect(isDay("2027-01-05")).toBe(true);
    expect(isDay("2027-13-01")).toBe(false);
    expect(isDay("tomorrow")).toBe(false);
    expect(isDay(20270105)).toBe(false);
  });

  it("know an id from other text, so a bad one never reaches the database", () => {
    expect(isId("3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b")).toBe(true);
    expect(isId("1; DROP TABLE work_hours")).toBe(false);
    expect(isId(undefined)).toBe(false);
  });
});
