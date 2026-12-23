import { describe, expect, it } from "vitest";

import { checkMonth, checkNumbers } from "./moneyDates";

describe("checkMonth", () => {
  it("takes the first day of a real month", () => {
    expect(checkMonth("2026-11-01")).toEqual({ ok: true, value: "2026-11-01" });
  });

  it("refuses any other day, and anything that is not a day", () => {
    for (const bad of ["2026-11-02", "2026-11", "2026-13-01", "soon", 7, null])
      expect(checkMonth(bad).ok).toBe(false);
  });
});

describe("checkNumbers", () => {
  it("counts missing as no numbers", () => {
    expect(checkNumbers(undefined)).toEqual({ ok: true, value: {} });
    expect(checkNumbers(null)).toEqual({ ok: true, value: {} });
  });

  it("keeps the known numbers, unknown ones as null, and drops the rest", () => {
    expect(
      checkNumbers({
        netWorth: 30500,
        saved: -120.5,
        savingsRate: null,
        password: "x",
        accounts: [1, 2],
      }),
    ).toEqual({
      ok: true,
      value: { netWorth: 30500, saved: -120.5, savingsRate: null },
    });
  });

  it("refuses anything that is not an amount", () => {
    for (const bad of [
      { netWorth: "30500" },
      { saved: Number.NaN },
      { leftover: Number.POSITIVE_INFINITY },
      { businessCash: {} },
      [1, 2],
      "numbers",
    ])
      expect(checkNumbers(bad).ok).toBe(false);
  });
});
