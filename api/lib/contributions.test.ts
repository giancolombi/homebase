import { describe, expect, it } from "vitest";

import {
  checkContribution,
  checkFrom,
  checkTrialAction,
  nextStatus,
} from "./contributions.js";

const NOW = new Date("2026-12-23T15:00:00Z");
const AREA = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

describe("checkContribution", () => {
  it("accepts a day, a label and an area", () => {
    expect(
      checkContribution(
        { day: "2026-12-23", label: "  Meals ", areaId: AREA },
        NOW,
      ),
    ).toEqual({
      ok: true,
      value: { day: "2026-12-23", label: "Meals", areaId: AREA },
    });
  });

  it("needs no area: planning is not one", () => {
    const r = checkContribution({ day: "2026-12-23", label: "Planning" }, NOW);
    expect(r).toEqual({
      ok: true,
      value: { day: "2026-12-23", label: "Planning", areaId: null },
    });
  });

  it("reaches back a week and forward a day, no further", () => {
    const on = (day: string) =>
      checkContribution({ day, label: "Meals" }, NOW).ok;
    expect(on("2026-12-16")).toBe(true);
    expect(on("2026-12-15")).toBe(false);
    expect(on("2026-12-24")).toBe(true);
    expect(on("2026-12-25")).toBe(false);
  });

  it("refuses a missing or over-long label, a bad day and a bad area", () => {
    const day = "2026-12-23";
    expect(checkContribution({ day, label: "  " }, NOW).ok).toBe(false);
    expect(checkContribution({ day, label: 7 }, NOW).ok).toBe(false);
    expect(checkContribution({ day, label: "x".repeat(61) }, NOW).ok).toBe(
      false,
    );
    expect(checkContribution({ day, label: "x".repeat(60) }, NOW).ok).toBe(
      true,
    );
    expect(
      checkContribution({ day: "2026-02-30", label: "Meals" }, NOW).ok,
    ).toBe(false);
    expect(
      checkContribution({ day, label: "Meals", areaId: "meals" }, NOW).ok,
    ).toBe(false);
  });
});

describe("checkFrom", () => {
  it("keeps a recent day and caps an old or missing one at five weeks", () => {
    expect(checkFrom("2026-12-17", NOW)).toBe("2026-12-17");
    expect(checkFrom("2026-01-01", NOW)).toBe("2026-11-18");
    expect(checkFrom(undefined, NOW)).toBe("2026-11-18");
    expect(checkFrom("yesterday", NOW)).toBe("2026-11-18");
  });
});

describe("checkTrialAction", () => {
  it("accepts start, keep and stop with a day", () => {
    for (const action of ["start", "keep", "stop"])
      expect(checkTrialAction({ action, day: "2026-12-23" }).ok).toBe(true);
  });

  it("refuses anything else", () => {
    expect(checkTrialAction({ action: "pause", day: "2026-12-23" }).ok).toBe(
      false,
    );
    expect(checkTrialAction({ action: "start" }).ok).toBe(false);
    expect(checkTrialAction({ action: "start", day: "23/12/2026" }).ok).toBe(
      false,
    );
  });
});

describe("nextStatus", () => {
  it("starts a trial only when the family is not logging", () => {
    expect(nextStatus(null, "start")).toEqual({ ok: true, value: "trial" });
    expect(nextStatus("stopped", "start")).toEqual({
      ok: true,
      value: "trial",
    });
    expect(nextStatus("trial", "start").ok).toBe(false);
    expect(nextStatus("kept", "start").ok).toBe(false);
  });

  it("keeps or stops only when the family is logging", () => {
    expect(nextStatus("trial", "keep")).toEqual({ ok: true, value: "kept" });
    expect(nextStatus("trial", "stop")).toEqual({ ok: true, value: "stopped" });
    expect(nextStatus("kept", "stop")).toEqual({ ok: true, value: "stopped" });
    expect(nextStatus(null, "keep").ok).toBe(false);
    expect(nextStatus("stopped", "stop").ok).toBe(false);
  });
});
