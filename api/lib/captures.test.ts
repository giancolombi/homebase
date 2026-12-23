import { describe, expect, it } from "vitest";

import { checkClose, checkText } from "./captures.js";

describe("checkText", () => {
  it("keeps a line and trims it", () => {
    expect(checkText("  Dentist Thursday 3pm ")).toEqual({
      ok: true,
      value: "Dentist Thursday 3pm",
    });
  });

  it("refuses nothing, blanks, non-text and very long lines", () => {
    expect(checkText(undefined).ok).toBe(false);
    expect(checkText("   ").ok).toBe(false);
    expect(checkText(42).ok).toBe(false);
    expect(checkText("x".repeat(201)).ok).toBe(false);
    expect(checkText("x".repeat(200)).ok).toBe(true);
  });
});

describe("checkClose", () => {
  it("accepts an approval that says what it became", () => {
    expect(checkClose({ outcome: "approved", became: "event" })).toEqual({
      ok: true,
      value: { outcome: "approved", became: "event" },
    });
    expect(checkClose({ outcome: "approved", became: "task" }).ok).toBe(true);
  });

  it("refuses an approval that does not say what it became", () => {
    expect(checkClose({ outcome: "approved" }).ok).toBe(false);
    expect(checkClose({ outcome: "approved", became: "email" }).ok).toBe(false);
  });

  it("accepts a dismissal and records that it became nothing", () => {
    expect(checkClose({ outcome: "dismissed", became: "event" })).toEqual({
      ok: true,
      value: { outcome: "dismissed", became: null },
    });
  });

  it("refuses anything else", () => {
    expect(checkClose({}).ok).toBe(false);
    expect(checkClose(null).ok).toBe(false);
    expect(checkClose({ outcome: "deleted" }).ok).toBe(false);
  });
});
