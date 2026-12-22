import { describe, it, expect } from "vitest";

import { isTimeZone, wallClock } from "./zonedTime.js";

describe("wallClock", () => {
  it("keeps an evening event on its own day and hour", () => {
    // 7 PM in New York is midnight UTC on the next day. Read off a UTC
    // server's clock, this event was stored as the 23rd at 00:00.
    const sevenPm = new Date("2026-12-22T19:00:00-05:00");
    expect(wallClock(sevenPm, "America/New_York")).toEqual({
      date: "2026-12-22",
      time: "19:00",
    });
    expect(wallClock(sevenPm, "UTC")).toEqual({
      date: "2026-12-23",
      time: "00:00",
    });
  });

  it("follows summer time", () => {
    // The same UTC hour is one clock hour later in July than in December.
    expect(
      wallClock(new Date("2026-07-01T13:00:00Z"), "America/New_York"),
    ).toEqual({ date: "2026-07-01", time: "09:00" });
    expect(
      wallClock(new Date("2026-12-01T13:00:00Z"), "America/New_York"),
    ).toEqual({ date: "2026-12-01", time: "08:00" });
  });

  it("writes midnight as 00:00, never 24:00", () => {
    expect(wallClock(new Date("2026-03-10T00:00:00Z"), "UTC")).toEqual({
      date: "2026-03-10",
      time: "00:00",
    });
  });

  it("works east of UTC, where the local day is ahead", () => {
    expect(wallClock(new Date("2026-12-22T22:30:00Z"), "Europe/Rome")).toEqual({
      date: "2026-12-22",
      time: "23:30",
    });
    expect(wallClock(new Date("2026-12-22T23:30:00Z"), "Europe/Rome")).toEqual({
      date: "2026-12-23",
      time: "00:30",
    });
  });
});

describe("isTimeZone", () => {
  it("accepts the names a browser sends", () => {
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Europe/Rome")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
  });

  it("rejects anything else, so a bad value cannot break a sync", () => {
    expect(isTimeZone("Not/AZone")).toBe(false);
    expect(isTimeZone("")).toBe(false);
    expect(isTimeZone(undefined)).toBe(false);
    expect(isTimeZone(5)).toBe(false);
  });
});
