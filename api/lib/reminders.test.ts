import { describe, expect, it } from "vitest";

import {
  DEFAULTS,
  anyOn,
  checkSettings,
  dueNow,
  lastMonthOf,
  weekStartOf,
  withDefaults,
  type ReminderSettings,
} from "./reminders";

const on = (weekday: number, hour: number) => ({ on: true, weekday, hour });
const off = { on: false, weekday: 0, hour: 0 };

const settings = (over: Partial<ReminderSettings>): ReminderSettings => ({
  weeklySync: off,
  moneyDate: off,
  review: off,
  ...over,
});

describe("checkSettings", () => {
  it("takes three complete reminders and drops anything else", () => {
    const input = {
      weeklySync: { on: true, weekday: 0, hour: 18, to: "someone@else" },
      moneyDate: { on: false, weekday: 6, hour: 10 },
      review: { on: true, weekday: 3, hour: 0 },
      other: true,
    };
    expect(checkSettings(input)).toEqual({
      ok: true,
      value: {
        weeklySync: { on: true, weekday: 0, hour: 18 },
        moneyDate: { on: false, weekday: 6, hour: 10 },
        review: { on: true, weekday: 3, hour: 0 },
      },
    });
  });

  it("refuses a missing reminder, a bad day and a bad hour", () => {
    const good = DEFAULTS;
    for (const bad of [
      null,
      "on",
      [],
      { weeklySync: good.weeklySync, moneyDate: good.moneyDate },
      { ...good, review: { on: "yes", weekday: 1, hour: 1 } },
      { ...good, review: { on: true, weekday: 7, hour: 1 } },
      { ...good, review: { on: true, weekday: -1, hour: 1 } },
      { ...good, review: { on: true, weekday: 1.5, hour: 1 } },
      { ...good, review: { on: true, weekday: 1, hour: 24 } },
      { ...good, review: { on: true, weekday: 1, hour: "6" } },
    ])
      expect(checkSettings(bad).ok, JSON.stringify(bad)).toBe(false);
  });
});

describe("withDefaults and anyOn", () => {
  it("starts with everything off", () => {
    expect(withDefaults(undefined)).toEqual(DEFAULTS);
    expect(withDefaults({})).toEqual(DEFAULTS);
    expect(anyOn(DEFAULTS)).toBe(false);
  });

  it("knows when one is on", () => {
    expect(anyOn(settings({ moneyDate: on(6, 10) }))).toBe(true);
  });
});

describe("weekStartOf and lastMonthOf", () => {
  it("names a week by its Monday", () => {
    expect(weekStartOf("2026-12-23")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-27")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-28")).toBe("2026-12-28");
  });

  it("names the month before, across the turn of the year", () => {
    expect(lastMonthOf("2026-12-05")).toBe("2026-11-01");
    expect(lastMonthOf("2027-01-02")).toBe("2026-12-01");
  });
});

describe("dueNow", () => {
  // 2026-12-27 is a Sunday; 2026-12-05 is the first Saturday of December.
  it("sends the weekly sync on its day, from its hour until the day ends", () => {
    const s = settings({ weeklySync: on(0, 18) });
    expect(dueNow(s, { date: "2026-12-27", time: "17:59" })).toEqual([]);
    expect(dueNow(s, { date: "2026-12-27", time: "18:00" })).toEqual([
      { kind: "weekly_sync", key: "2026-12-27" },
    ]);
    expect(dueNow(s, { date: "2026-12-27", time: "23:50" })).toEqual([
      { kind: "weekly_sync", key: "2026-12-27" },
    ]);
    // Not the day after, and not on another weekday.
    expect(dueNow(s, { date: "2026-12-28", time: "19:00" })).toEqual([]);
  });

  it("sends nothing that is off", () => {
    expect(
      dueNow(settings({ weeklySync: { on: false, weekday: 0, hour: 0 } }), {
        date: "2026-12-27",
        time: "12:00",
      }),
    ).toEqual([]);
  });

  it("sends the money date on the first such weekday of the month only", () => {
    const s = settings({ moneyDate: on(6, 10) });
    expect(dueNow(s, { date: "2026-12-05", time: "10:00" })).toEqual([
      { kind: "money_date", key: "2026-12" },
    ]);
    expect(dueNow(s, { date: "2026-12-12", time: "10:00" })).toEqual([]);
    expect(dueNow(s, { date: "2026-12-05", time: "09:59" })).toEqual([]);
  });

  it("sends the review in the last month of each quarter only", () => {
    const s = settings({ review: on(6, 10) });
    expect(dueNow(s, { date: "2026-12-05", time: "11:00" })).toEqual([
      { kind: "review", key: "2026-Q4" },
    ]);
    // 2026-09-05 and 2027-03-06 are first Saturdays too.
    expect(dueNow(s, { date: "2026-09-05", time: "11:00" })).toEqual([
      { kind: "review", key: "2026-Q3" },
    ]);
    expect(dueNow(s, { date: "2027-03-06", time: "11:00" })).toEqual([
      { kind: "review", key: "2027-Q1" },
    ]);
    // 2026-11-07 is a first Saturday, but November ends no quarter.
    expect(dueNow(s, { date: "2026-11-07", time: "11:00" })).toEqual([]);
  });

  it("can send several on the same day", () => {
    const s = settings({
      weeklySync: on(6, 9),
      moneyDate: on(6, 10),
      review: on(6, 10),
    });
    expect(
      dueNow(s, { date: "2026-12-05", time: "10:30" }).map((d) => d.kind),
    ).toEqual(["weekly_sync", "money_date", "review"]);
  });
});
