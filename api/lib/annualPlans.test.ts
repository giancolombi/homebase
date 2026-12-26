import { describe, expect, it } from "vitest";

import { checkYear } from "./annualPlans";

describe("checkYear", () => {
  it("takes a four-digit year", () => {
    expect(checkYear("2027")).toEqual({ ok: true, value: 2027 });
    expect(checkYear("2000")).toEqual({ ok: true, value: 2000 });
    expect(checkYear("2100")).toEqual({ ok: true, value: 2100 });
  });

  it("refuses anything else", () => {
    for (const raw of ["", "27", "1999", "2101", "20270", "2027.5", "x", 2027])
      expect(checkYear(raw).ok).toBe(false);
  });
});
