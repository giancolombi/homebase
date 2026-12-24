import { REMINDERS, hourLabel, whenText } from "@/lib/reminders";

describe("hourLabel", () => {
  it("writes hours the way people say them", () => {
    expect(hourLabel(0)).toBe("12 am");
    expect(hourLabel(7)).toBe("7 am");
    expect(hourLabel(12)).toBe("12 pm");
    expect(hourLabel(18)).toBe("6 pm");
    expect(hourLabel(23)).toBe("11 pm");
  });
});

describe("whenText", () => {
  it("says the weekly sync goes out every week", () => {
    expect(whenText("weeklySync", { on: true, weekday: 0, hour: 18 })).toBe(
      "Sundays at 6 pm",
    );
  });

  it("says the money date goes out once a month", () => {
    expect(whenText("moneyDate", { on: true, weekday: 6, hour: 10 })).toBe(
      "First Saturday of the month at 10 am",
    );
  });

  it("says the review goes out as each quarter ends", () => {
    expect(whenText("review", { on: true, weekday: 3, hour: 7 })).toBe(
      "First Wednesday of March, June, September and December at 7 am",
    );
  });
});

describe("REMINDERS", () => {
  it("covers the weekly, monthly and quarterly rhythm, in that order", () => {
    expect(REMINDERS.map((r) => r.title)).toEqual([
      "Weekly sync",
      "Money date",
      "Quarterly review",
    ]);
  });
});
