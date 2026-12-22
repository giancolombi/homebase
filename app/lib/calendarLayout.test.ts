import { layoutOverlaps } from "./calendarLayout";

const box = (id: string, start: number, end: number) => ({ id, start, end });

describe("layoutOverlaps", () => {
  it("gives a lone event the full width", () => {
    expect(layoutOverlaps([box("a", 540, 600)])).toEqual({
      a: { column: 0, columns: 1 },
    });
  });

  it("puts two events at the same time side by side", () => {
    expect(layoutOverlaps([box("a", 540, 600), box("b", 540, 600)])).toEqual({
      a: { column: 0, columns: 2 },
      b: { column: 1, columns: 2 },
    });
  });

  it("does not treat back-to-back events as overlapping", () => {
    expect(layoutOverlaps([box("a", 540, 600), box("b", 600, 660)])).toEqual({
      a: { column: 0, columns: 1 },
      b: { column: 0, columns: 1 },
    });
  });

  it("reuses a freed column and keeps one width within a chain", () => {
    // a 9:00–10:00, b 9:30–10:30, c 10:00–11:00: c fits under a, and all
    // three share two columns because b links them.
    expect(
      layoutOverlaps([
        box("a", 540, 600),
        box("b", 570, 630),
        box("c", 600, 660),
      ]),
    ).toEqual({
      a: { column: 0, columns: 2 },
      b: { column: 1, columns: 2 },
      c: { column: 0, columns: 2 },
    });
  });

  it("lays out separate groups independently, whatever the input order", () => {
    expect(
      layoutOverlaps([
        box("late", 900, 960),
        box("b", 540, 600),
        box("a", 540, 660),
        box("c", 560, 580),
      ]),
    ).toEqual({
      a: { column: 0, columns: 3 },
      b: { column: 1, columns: 3 },
      c: { column: 2, columns: 3 },
      late: { column: 0, columns: 1 },
    });
  });

  it("returns nothing for no events", () => {
    expect(layoutOverlaps([])).toEqual({});
  });
});
