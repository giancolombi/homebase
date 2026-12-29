import { describe, expect, it } from "vitest";

import {
  MAX_CUSTOM,
  MAX_CUSTOM_LENGTH,
  cleanDietary,
  cleanRating,
} from "./foodPrefs";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER = "11111111-1111-4111-8111-111111111111";

describe("cleanDietary", () => {
  it("keeps every toggle, on only when it was sent as true", () => {
    expect(cleanDietary({ noSoy: true, noDairy: "yes", extra: true })).toEqual({
      noSoy: true,
      noDairy: false,
      noGluten: false,
      noNuts: false,
      noEggs: false,
      noMeat: false,
      noFish: false,
      noPork: false,
      custom: [],
    });
  });

  it("trims written restrictions and drops repeats and blanks", () => {
    const kept = cleanDietary({
      custom: [" no cilantro ", "No Cilantro", "", 7, "no okra"],
    });
    expect(kept?.custom).toEqual(["no cilantro", "no okra"]);
  });

  it("keeps written restrictions to a sensible size", () => {
    const kept = cleanDietary({
      custom: [
        "x".repeat(500),
        ...Array.from({ length: 60 }, (_, i) => `r${i}`),
      ],
    });
    expect(kept?.custom[0]).toHaveLength(MAX_CUSTOM_LENGTH);
    expect(kept?.custom).toHaveLength(MAX_CUSTOM);
  });

  it("refuses what is not a set of restrictions", () => {
    expect(cleanDietary(null)).toBeNull();
    expect(cleanDietary("noSoy")).toBeNull();
    expect(cleanDietary([true])).toBeNull();
  });
});

describe("cleanRating", () => {
  const sent = {
    id: ID,
    dish: " made-up-stew ",
    rating: 4,
    version: "meat",
    memberId: MEMBER,
    notes: "good",
    date: "2026-11-02",
    familyId: "someone-else",
  };

  it("keeps a rating as it is stored", () => {
    expect(cleanRating(sent)).toEqual({
      id: ID,
      dish: "made-up-stew",
      rating: 4,
      version: "meat",
      memberId: MEMBER,
      notes: "good",
      date: "2026-11-02",
    });
  });

  it("fills in what an older phone did not keep", () => {
    const kept = cleanRating({ id: ID, dish: "x", rating: 1, date: sent.date });
    expect(kept).toMatchObject({ version: "veg", memberId: null, notes: "" });
  });

  it("refuses a rating without an id, a dish, a real day or 1 to 5", () => {
    expect(cleanRating({ ...sent, id: "1" })).toBeNull();
    expect(cleanRating({ ...sent, dish: "  " })).toBeNull();
    expect(cleanRating({ ...sent, date: "2026-13-40" })).toBeNull();
    expect(cleanRating({ ...sent, rating: 0 })).toBeNull();
    expect(cleanRating({ ...sent, rating: 6 })).toBeNull();
    expect(cleanRating({ ...sent, rating: 4.5 })).toBeNull();
    expect(cleanRating({ ...sent, rating: "4" })).toBeNull();
    expect(cleanRating(null)).toBeNull();
  });
});
