import { describe, expect, it } from "vitest";

import { checkEmail, sameEmail } from "./memberEmail";

describe("checkEmail", () => {
  it("takes an address and trims it", () => {
    expect(checkEmail("  alex@example.com ")).toEqual({
      ok: true,
      value: "alex@example.com",
    });
    expect(checkEmail("Alex.R+home@Example.co.uk").ok).toBe(true);
  });

  it("refuses what is not one address", () => {
    for (const raw of [
      "",
      "   ",
      "alex",
      "alex@",
      "@example.com",
      "alex@example",
      "alex @example.com",
      "a@b.com, c@d.com",
      `${"a".repeat(250)}@example.com`,
      null,
      42,
    ])
      expect(checkEmail(raw).ok).toBe(false);
  });
});

describe("sameEmail", () => {
  it("ignores capitals and stray spaces", () => {
    expect(sameEmail("Alex@Example.com", " alex@example.com")).toBe(true);
    expect(sameEmail("alex@example.com", "sam@example.com")).toBe(false);
  });

  it("is never true for a missing address", () => {
    expect(sameEmail(null, null)).toBe(false);
    expect(sameEmail("", "")).toBe(false);
  });
});
