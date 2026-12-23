import { describeProposal, plusDays, propose } from "@/lib/capture";

// A Wednesday.
const TODAY = "2026-12-23";

const people = [
  { id: "sam", name: "Sam Rivera" },
  { id: "alex", name: "Alex Rivera" },
];

describe("propose", () => {
  it("reads a day and a time as an event, an hour long", () => {
    expect(propose("Dentist Thursday 3pm", TODAY)).toEqual({
      kind: "event",
      title: "Dentist",
      date: "2026-12-24",
      startTime: "15:00",
      endTime: "16:00",
      memberId: null,
    });
  });

  it("reads a line with no time as a task, with or without a day", () => {
    expect(propose("Buy nappies", TODAY)).toMatchObject({
      kind: "task",
      title: "Buy nappies",
      date: null,
      startTime: null,
    });
    expect(propose("call the plumber friday", TODAY)).toMatchObject({
      kind: "task",
      title: "Call the plumber",
      date: "2026-12-25",
    });
    expect(propose("Take the bins out tonight", TODAY)).toMatchObject({
      kind: "task",
      title: "Take the bins out",
      date: TODAY,
    });
  });

  it('reads "by" as a deadline: a task even with a time', () => {
    expect(propose("Submit the form by Friday 5pm", TODAY)).toMatchObject({
      kind: "task",
      title: "Submit the form",
      date: "2026-12-25",
      // Kept, so it can still be added as an event instead.
      startTime: "17:00",
    });
    expect(propose("Pay the nursery by Jan 5th", TODAY)).toMatchObject({
      kind: "task",
      title: "Pay the nursery",
      date: "2027-01-05",
    });
  });

  it("takes a time with no day to mean today", () => {
    expect(propose("Call mum 5pm", TODAY)).toMatchObject({
      kind: "event",
      title: "Call mum",
      date: TODAY,
      startTime: "17:00",
    });
  });

  it("reads clock times in the usual ways", () => {
    const at = (text: string) => propose(text, TODAY).startTime;
    expect(at("Lunch 12:30")).toBe("12:30");
    expect(at("Swim at 9am")).toBe("09:00");
    expect(at("Swim 9.15 am")).toBe("09:15");
    expect(at("Feed 12am")).toBe("00:00");
    expect(at("Lunch at noon")).toBe("12:00");
    expect(at("Flight 17:45")).toBe("17:45");
    expect(at("Room 25:00")).toBeNull();
    expect(at("Call 13pm")).toBeNull();
  });

  it("stops an event at the end of the day", () => {
    expect(propose("Night feed 11:30pm", TODAY).endTime).toBe("23:59");
  });

  it("reads today, tomorrow and weekdays from the day it was typed", () => {
    const on = (text: string) => propose(text, TODAY).date;
    expect(on("Jabs today 10am")).toBe(TODAY);
    expect(on("Jabs tomorrow 10am")).toBe("2026-12-24");
    expect(on("Jabs wednesday 10am")).toBe(TODAY);
    expect(on("Jabs on Tues 10am")).toBe("2026-12-29");
    expect(on("Jabs Sunday 10am")).toBe("2026-12-27");
    // "next" means in the week after this one.
    expect(on("Playdate next friday 4pm")).toBe("2027-01-01");
    expect(on("Playdate next monday 4pm")).toBe("2026-12-28");
  });

  it("reads a day of a month, moving to next year once it has passed", () => {
    const on = (text: string) => propose(text, TODAY).date;
    expect(on("Nursery visit 5 Jan 10am")).toBe("2027-01-05");
    expect(on("Party December 30th")).toBe("2026-12-30");
    expect(on("Party on the 3rd of March")).toBe("2027-03-03");
    expect(on("Review Dec 23")).toBe(TODAY);
    expect(on("Review Dec 22")).toBe("2027-12-22");
  });

  it("leaves alone words that only look like days", () => {
    expect(propose("Buy sun cream", TODAY)).toMatchObject({
      title: "Buy sun cream",
      date: null,
    });
    expect(propose("Market 5 things", TODAY).date).toBeNull();
    expect(propose("Feb 30 party", TODAY)).toMatchObject({
      title: "Feb 30 party",
      date: null,
    });
  });

  it("tidies the title after taking the day and time out", () => {
    expect(propose("meeting at noon wednesday", TODAY).title).toBe("Meeting");
    expect(propose("Dentist Thursday 3pm, with Alex", TODAY).title).toBe(
      "Dentist, with Alex",
    );
    expect(propose("on Friday 2pm: haircut", TODAY).title).toBe("Haircut");
    // Nothing left: keep the words as typed.
    expect(propose("Thursday", TODAY).title).toBe("Thursday");
  });

  it("notices a family member named in the words", () => {
    expect(
      propose("lunch with alex tomorrow at 12:30", TODAY, people),
    ).toMatchObject({
      kind: "event",
      title: "Lunch with alex",
      memberId: "alex",
    });
    // Part of a longer word is not a name.
    expect(propose("Buy samosas", TODAY, people).memberId).toBeNull();
    expect(propose("Buy nappies", TODAY, people).memberId).toBeNull();
  });
});

describe("describeProposal", () => {
  it("says when an event is, as seen from the reader's today", () => {
    const p = propose("Dentist Thursday 3pm", TODAY);
    expect(describeProposal(p, "event", TODAY)).toBe("Tomorrow · 15:00–16:00");
    expect(describeProposal(p, "event", "2026-12-24")).toBe(
      "Today · 15:00–16:00",
    );
    expect(describeProposal(p, "event", "2026-12-20")).toBe(
      "Thu, Dec 24 · 15:00–16:00",
    );
  });

  it("says when a task is due, or that it has no date", () => {
    const due = propose("Call the plumber by Friday", TODAY);
    expect(describeProposal(due, "task", TODAY)).toBe("Due Fri, Dec 25");
    expect(describeProposal(due, "task", "2026-12-25")).toBe("Due today");
    expect(describeProposal(due, "task", "2026-12-24")).toBe("Due tomorrow");
    expect(describeProposal(propose("Buy nappies", TODAY), "task", TODAY)).toBe(
      "No date",
    );
  });

  it("describes an event added as a task instead by its day only", () => {
    const p = propose("Dentist Thursday 3pm", TODAY);
    expect(describeProposal(p, "task", TODAY)).toBe("Due tomorrow");
  });
});

describe("plusDays", () => {
  it("crosses months and years", () => {
    expect(plusDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(plusDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});
