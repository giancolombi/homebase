import { describe, expect, it } from "vitest";
import { monthKey, monthlyBalancesUpsertSql } from "./monthlyBalances.js";
import { isPlanItemKind, validatePlanData } from "../planning.js";

describe("plan item validation", () => {
  it("accepts only the known kinds", () => {
    expect(isPlanItemKind("goal")).toBe(true);
    expect(isPlanItemKind("snapshot")).toBe(true);
    expect(isPlanItemKind("users")).toBe(false);
    expect(isPlanItemKind(undefined)).toBe(false);
  });

  it("requires data to be a plain object of bounded size", () => {
    expect(validatePlanData({ name: "Emergency fund" })).toBeNull();
    expect(validatePlanData(null)).toBe("data must be an object");
    expect(validatePlanData([1, 2])).toBe("data must be an object");
    expect(validatePlanData("x")).toBe("data must be an object");
    expect(validatePlanData({ blob: "x".repeat(100_000) })).toBe(
      "data is too large",
    );
  });
});

describe("monthly balance history", () => {
  it("derives the month key from the date, never a fixed year", () => {
    expect(monthKey(new Date("2031-03-09T12:00:00Z"))).toBe("2031-03");
  });

  it("builds an upsert expression around the given placeholders", () => {
    const sql = monthlyBalancesUpsertSql("$4", "$2");
    expect(sql).toContain("entry->>'month' <> $4::text");
    expect(sql).toContain("'balance', $2::numeric");
  });
});
