import { describe, expect, it } from "vitest";

import { checkArea } from "./areas.js";

const SAM = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const ALEX = "7a1c9d2e-4b3f-4c5d-9e8f-0a1b2c3d4e5f";

describe("checkArea", () => {
  it("keeps a full area and trims its text", () => {
    const checked = checkArea({
      name: "  Laundry ",
      ownerId: SAM,
      standard: " Clean clothes put away by Sunday night ",
      helper: "Cleaner, every Thursday",
      coverId: ALEX,
      coverNote: "Wash only what is needed",
    });
    expect(checked).toEqual({
      ok: true,
      value: {
        name: "Laundry",
        ownerId: SAM,
        standard: "Clean clothes put away by Sunday night",
        helper: "Cleaner, every Thursday",
        coverId: ALEX,
        coverNote: "Wash only what is needed",
      },
    });
  });

  it("allows an area with only a name: no owner, no notes", () => {
    expect(checkArea({ name: "Bills" })).toEqual({
      ok: true,
      value: {
        name: "Bills",
        ownerId: null,
        standard: "",
        helper: "",
        coverId: null,
        coverNote: "",
      },
    });
    expect(checkArea({ name: "Bills", ownerId: "", coverId: null }).ok).toBe(
      true,
    );
  });

  it("refuses a missing, blank or very long name", () => {
    expect(checkArea({}).ok).toBe(false);
    expect(checkArea(null).ok).toBe(false);
    expect(checkArea({ name: "   " }).ok).toBe(false);
    expect(checkArea({ name: "x".repeat(61) }).ok).toBe(false);
    expect(checkArea({ name: "x".repeat(60) }).ok).toBe(true);
  });

  it("refuses notes that are too long or not text", () => {
    expect(checkArea({ name: "Meals", standard: "x".repeat(501) }).ok).toBe(
      false,
    );
    expect(checkArea({ name: "Meals", coverNote: "x".repeat(501) }).ok).toBe(
      false,
    );
    expect(checkArea({ name: "Meals", helper: "x".repeat(121) }).ok).toBe(
      false,
    );
    expect(checkArea({ name: "Meals", standard: 5 }).ok).toBe(false);
  });

  it("refuses a person that is not an id", () => {
    expect(checkArea({ name: "Meals", ownerId: "sam" }).ok).toBe(false);
    expect(checkArea({ name: "Meals", coverId: 12 }).ok).toBe(false);
  });

  it("refuses the owner as their own cover", () => {
    const checked = checkArea({ name: "Meals", ownerId: SAM, coverId: SAM });
    expect(checked).toEqual({
      ok: false,
      error: "Cover has to be someone other than the owner",
    });
  });
});
