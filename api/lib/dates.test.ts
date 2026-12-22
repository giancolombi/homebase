import { describe, it, expect } from "vitest";

import { dateOnly } from "./dates.js";

describe("dateOnly", () => {
  it("gives the stored day for a DATE read at local midnight", () => {
    // What node-postgres hands back for DATE '2026-05-04'.
    expect(dateOnly(new Date(2026, 4, 4))).toBe("2026-05-04");
    expect(dateOnly(new Date(2026, 11, 31))).toBe("2026-12-31");
  });

  it("never sends a timestamp, which the client could not match to a day", () => {
    expect(dateOnly(new Date(2026, 0, 9))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("keeps the day of a value that is already text", () => {
    expect(dateOnly("2026-05-04")).toBe("2026-05-04");
    expect(dateOnly("2026-05-04T00:00:00.000Z")).toBe("2026-05-04");
  });

  it("passes a missing date through as null", () => {
    expect(dateOnly(null)).toBeNull();
    expect(dateOnly(undefined)).toBeNull();
  });
});
