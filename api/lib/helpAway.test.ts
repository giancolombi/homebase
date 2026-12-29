import { describe, expect, it } from "vitest";

import { checkAway } from "./helpAway";

describe("checkAway", () => {
  it("keeps a first and a last day", () => {
    expect(checkAway({ startsOn: "2027-03-01", endsOn: "2027-04-30" })).toEqual(
      { ok: true, value: { startsOn: "2027-03-01", endsOn: "2027-04-30" } },
    );
  });

  it("allows a single day", () => {
    expect(checkAway({ startsOn: "2027-03-01", endsOn: "2027-03-01" }).ok).toBe(
      true,
    );
  });

  it("keeps nothing else that is sent", () => {
    const checked = checkAway({
      startsOn: "2027-03-01",
      endsOn: "2027-03-02",
      note: "x",
    });
    expect(checked.ok && Object.keys(checked.value)).toEqual([
      "startsOn",
      "endsOn",
    ]);
  });

  it("refuses a missing or made-up day", () => {
    for (const body of [
      undefined,
      {},
      { startsOn: "2027-03-01" },
      { startsOn: "2027-02-30", endsOn: "2027-03-02" },
      { startsOn: "March 1", endsOn: "2027-03-02" },
      { startsOn: 20270301, endsOn: "2027-03-02" },
    ])
      expect(checkAway(body)).toEqual({
        ok: false,
        error: "Choose the first and the last day away",
      });
  });

  it("refuses an end before the start", () => {
    expect(checkAway({ startsOn: "2027-03-02", endsOn: "2027-03-01" })).toEqual(
      { ok: false, error: "The last day away cannot be before the first" },
    );
  });

  it("refuses more than a year at a time", () => {
    expect(checkAway({ startsOn: "2027-01-01", endsOn: "2028-01-01" }).ok).toBe(
      true,
    );
    expect(checkAway({ startsOn: "2027-01-01", endsOn: "2028-01-02" })).toEqual(
      { ok: false, error: "Time away can be at most a year at a time" },
    );
  });
});
