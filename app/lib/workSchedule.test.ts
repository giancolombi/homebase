import {
  clashFor,
  describeSpan,
  exceptionsOn,
  isConfirmedFor,
  weekdayOf,
  workOn,
} from "@/lib/workSchedule";
import type { CalendarEvent } from "@/types/family";
import type { WorkException, WorkHours } from "@/types/work";

const exception = (over: Partial<WorkException>): WorkException => ({
  id: "x1",
  memberId: "ana",
  kind: "late",
  startDate: "2027-01-05",
  startTime: "17:00",
  endDate: "2027-01-05",
  endTime: "20:00",
  ...over,
});

const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: "e1",
  title: "Daycare pickup",
  date: "2027-01-05",
  startTime: "17:30",
  endTime: "18:00",
  memberId: "ana",
  recurrence: "none",
  ...over,
});

describe("weekdayOf", () => {
  it("reads the weekday of a written day, whatever the clock's time zone", () => {
    expect(weekdayOf("2027-01-03")).toBe(0); // a Sunday
    expect(weekdayOf("2027-01-05")).toBe(2); // a Tuesday
    expect(weekdayOf("2026-12-31")).toBe(4); // a Thursday
  });
});

describe("exceptionsOn", () => {
  const trip = exception({
    id: "trip",
    kind: "travel",
    startDate: "2027-01-05",
    startTime: "06:00",
    endDate: "2027-01-07",
    endTime: "19:00",
  });

  it("cuts a trip of several days to each day it touches", () => {
    expect(exceptionsOn("2027-01-04", [trip])).toHaveLength(0);
    expect(describeSpan(exceptionsOn("2027-01-05", [trip])[0])).toBe(
      "Travel from 06:00",
    );
    expect(describeSpan(exceptionsOn("2027-01-06", [trip])[0])).toBe(
      "Travel all day",
    );
    expect(describeSpan(exceptionsOn("2027-01-07", [trip])[0])).toBe(
      "Travel until 19:00",
    );
    expect(exceptionsOn("2027-01-08", [trip])).toHaveLength(0);
  });

  it("leaves out the day an exception ends on at midnight", () => {
    const onCall = exception({
      kind: "on-call",
      startTime: "18:00",
      endDate: "2027-01-06",
      endTime: "00:00",
    });
    expect(exceptionsOn("2027-01-05", [onCall])).toHaveLength(1);
    expect(exceptionsOn("2027-01-06", [onCall])).toHaveLength(0);
  });

  it("keeps one person's exceptions apart from another's, earliest first", () => {
    const all = [
      exception({ id: "b", startTime: "17:00" }),
      exception({
        id: "a",
        kind: "busy",
        startTime: "12:00",
        endTime: "13:00",
      }),
      exception({ id: "c", memberId: "ben" }),
    ];
    expect(
      exceptionsOn("2027-01-05", all, "ana").map((s) => s.exception.id),
    ).toEqual(["a", "b"]);
  });

  it("says a same-day exception with its hours", () => {
    expect(describeSpan(exceptionsOn("2027-01-05", [exception({})])[0])).toBe(
      "Late 17:00–20:00",
    );
  });
});

describe("workOn", () => {
  const hours: WorkHours[] = [
    { memberId: "ana", weekday: 2, startTime: "09:00", endTime: "17:00" },
    { memberId: "ben", weekday: 3, startTime: "08:00", endTime: "16:00" },
  ];

  it("gives usual hours for the weekday and leaves out people with nothing", () => {
    const lines = workOn("2027-01-05", ["ana", "ben"], {
      hours,
      exceptions: [],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].memberId).toBe("ana");
    expect(lines[0].hours?.startTime).toBe("09:00");
  });

  it("includes a person who has only an exception that day", () => {
    const lines = workOn("2027-01-05", ["ben"], {
      hours,
      exceptions: [exception({ memberId: "ben", kind: "travel" })],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].hours).toBeUndefined();
    expect(lines[0].spans).toHaveLength(1);
  });
});

describe("clashFor", () => {
  it("finds the exception that overlaps an event its person has", () => {
    expect(clashFor(event({}), "2027-01-05", [exception({})])).toBeDefined();
  });

  it("does not count an event that ends as the exception starts", () => {
    expect(
      clashFor(event({ startTime: "16:00", endTime: "17:00" }), "2027-01-05", [
        exception({}),
      ]),
    ).toBeUndefined();
  });

  it("ignores another person's exception", () => {
    expect(
      clashFor(event({ memberId: "ben" }), "2027-01-05", [exception({})]),
    ).toBeUndefined();
  });

  it("checks a repeating event on the day it is shown, not its first day", () => {
    const weekly = event({ date: "2026-12-29", recurrence: "weekly" });
    expect(clashFor(weekly, "2027-01-05", [exception({})])).toBeDefined();
    expect(clashFor(weekly, "2027-01-12", [exception({})])).toBeUndefined();
  });

  it("only sets an all-day event against an exception that fills the day", () => {
    const allDay = event({
      startTime: "00:00",
      endTime: "23:59",
      allDay: true,
    });
    expect(clashFor(allDay, "2027-01-05", [exception({})])).toBeUndefined();
    const trip = exception({
      kind: "travel",
      startDate: "2027-01-04",
      endDate: "2027-01-06",
    });
    expect(clashFor(allDay, "2027-01-05", [trip])).toBeDefined();
  });
});

describe("isConfirmedFor", () => {
  it("is true up to and including the confirmed day", () => {
    const c = {
      memberId: "ana",
      confirmedThrough: "2027-01-18",
      confirmedAt: "",
    };
    expect(isConfirmedFor(c, "2027-01-18")).toBe(true);
    expect(isConfirmedFor(c, "2027-01-19")).toBe(false);
    expect(isConfirmedFor(undefined, "2027-01-05")).toBe(false);
  });
});
