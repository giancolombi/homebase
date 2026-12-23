import { describe, expect, it } from "vitest";

import { checkNotes, checkWeekStart } from "./weeklySync.js";

describe("checkWeekStart", () => {
  it("accepts a Monday", () => {
    expect(checkWeekStart("2026-12-21")).toEqual({
      ok: true,
      value: "2026-12-21",
    });
  });

  it("refuses any other weekday", () => {
    expect(checkWeekStart("2026-12-23")).toEqual({
      ok: false,
      error: "A week starts on its Monday",
    });
    expect(checkWeekStart("2026-12-27").ok).toBe(false);
  });

  it("refuses what is not a real day", () => {
    expect(checkWeekStart("2026-02-30").ok).toBe(false);
    expect(checkWeekStart("21/12/2026").ok).toBe(false);
    expect(checkWeekStart(undefined).ok).toBe(false);
    expect(checkWeekStart(20261221).ok).toBe(false);
  });
});

describe("checkNotes", () => {
  it("treats missing notes as none, and trims the rest", () => {
    expect(checkNotes(undefined)).toEqual({ ok: true, value: "" });
    expect(checkNotes(null)).toEqual({ ok: true, value: "" });
    expect(checkNotes("  Book the plumber \n")).toEqual({
      ok: true,
      value: "Book the plumber",
    });
  });

  it("refuses notes that are too long or not text", () => {
    expect(checkNotes("x".repeat(1001)).ok).toBe(false);
    expect(checkNotes("x".repeat(1000)).ok).toBe(true);
    expect(checkNotes(7).ok).toBe(false);
  });
});
