import { occursOn } from "@/lib/recurrence";

describe("occursOn", () => {
  it("shows an event that does not repeat on its own day only", () => {
    expect(occursOn("2026-12-22", "none", "2026-12-22")).toBe(true);
    expect(occursOn("2026-12-22", "none", "2026-12-23")).toBe(false);
    expect(occursOn("2026-12-22", "none", "2026-12-29")).toBe(false);
  });

  it("never shows a repeating event before its first day", () => {
    expect(occursOn("2026-12-22", "daily", "2026-12-21")).toBe(false);
    expect(occursOn("2026-12-22", "weekly", "2026-12-15")).toBe(false);
    expect(occursOn("2026-12-22", "monthly", "2026-11-22")).toBe(false);
  });

  it("shows a daily event every day from its first", () => {
    expect(occursOn("2026-12-22", "daily", "2026-12-23")).toBe(true);
    expect(occursOn("2026-12-22", "daily", "2027-06-01")).toBe(true);
  });

  it("shows a weekly event on the same weekday, across a year end", () => {
    // 22 Dec 2026 is a Tuesday.
    expect(occursOn("2026-12-22", "weekly", "2026-12-29")).toBe(true);
    expect(occursOn("2026-12-22", "weekly", "2027-01-05")).toBe(true);
    expect(occursOn("2026-12-22", "weekly", "2026-12-28")).toBe(false);
    expect(occursOn("2026-12-22", "weekly", "2026-12-30")).toBe(false);
  });

  it("keeps a weekly event on its weekday across a clock change", () => {
    // US clocks go forward on 14 Mar 2027; the Mondays either side still count.
    expect(occursOn("2027-03-08", "weekly", "2027-03-15")).toBe(true);
    expect(occursOn("2027-03-08", "weekly", "2027-03-22")).toBe(true);
  });

  it("shows a monthly event on the same day of each month", () => {
    expect(occursOn("2026-12-22", "monthly", "2027-01-22")).toBe(true);
    expect(occursOn("2026-12-22", "monthly", "2027-01-21")).toBe(false);
    expect(occursOn("2026-12-22", "monthly", "2027-12-22")).toBe(true);
  });

  it("puts a monthly event set on the 31st on the last day of a shorter month", () => {
    expect(occursOn("2027-01-31", "monthly", "2027-02-28")).toBe(true);
    expect(occursOn("2027-01-31", "monthly", "2027-02-27")).toBe(false);
    expect(occursOn("2027-01-31", "monthly", "2027-03-31")).toBe(true);
    expect(occursOn("2027-01-31", "monthly", "2027-04-30")).toBe(true);
    // A leap year keeps the 29th.
    expect(occursOn("2027-12-31", "monthly", "2028-02-29")).toBe(true);
    expect(occursOn("2027-12-31", "monthly", "2028-02-28")).toBe(false);
  });
});
