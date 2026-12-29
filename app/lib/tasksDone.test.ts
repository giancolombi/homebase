import { doneLine, finishedBetween, stampDone } from "@/lib/tasksDone";
import type { Task } from "@/types/family";

const NOW = "2026-12-28T15:30:00";

const task = (title: string, more: Partial<Task> = {}): Task => ({
  id: title,
  title,
  categoryId: "",
  assignedTo: [],
  recurrence: "none",
  status: "todo",
  createdAt: "2026-12-01T10:00:00",
  ...more,
});

const done = (title: string, by: string | undefined, at: string) =>
  task(title, { status: "done", completedBy: by, completedAt: at });

describe("stampDone", () => {
  it("stamps who and when as a task is marked done", () => {
    expect(stampDone(task("a"), { status: "done" }, "me", NOW)).toEqual({
      status: "done",
      completedAt: NOW,
      completedBy: "me",
    });
  });

  it("keeps the first stamp when a done task is saved as done again", () => {
    const already = done("a", "alex", "2026-12-20T09:00:00");
    expect(stampDone(already, { status: "done" }, "me", NOW)).toEqual({
      status: "done",
    });
  });

  it("clears both when the task is reopened", () => {
    const already = done("a", "alex", "2026-12-20T09:00:00");
    const reopened = stampDone(already, { status: "todo" }, "me", NOW);
    expect(reopened).toEqual({
      status: "todo",
      completedAt: undefined,
      completedBy: undefined,
    });
    expect("completedAt" in reopened).toBe(true);
  });

  it("leaves a change that is not about the status alone", () => {
    const updates = { title: "b" };
    expect(stampDone(task("a"), updates, "me", NOW)).toBe(updates);
  });

  it("stamps when, without who, when nobody is signed in", () => {
    expect(stampDone(task("a"), { status: "done" }, null, NOW)).toEqual({
      status: "done",
      completedAt: NOW,
      completedBy: undefined,
    });
  });
});

describe("doneLine", () => {
  const nameOf = (id: string) => (id === "alex" ? "Alex" : null);
  const today = "2026-12-28";

  it("says you and today", () => {
    expect(doneLine(done("a", "me", NOW), nameOf, "me", today)).toBe(
      "Done by you today",
    );
  });

  it("names the other person and the day", () => {
    expect(
      doneLine(done("a", "alex", "2026-12-26T09:00:00"), nameOf, "me", today),
    ).toBe("Done by Alex on Sat, Dec 26");
  });

  it("gives only the day when who was not kept or has left", () => {
    expect(
      doneLine(
        done("a", undefined, "2026-12-26T09:00:00"),
        nameOf,
        "me",
        today,
      ),
    ).toBe("Done on Sat, Dec 26");
    expect(
      doneLine(done("a", "gone", "2026-12-26T09:00:00"), nameOf, "me", today),
    ).toBe("Done on Sat, Dec 26");
  });

  it("says nothing for a task finished before this was kept", () => {
    expect(doneLine(task("a", { status: "done" }), nameOf, "me", today)).toBe(
      null,
    );
  });

  it("says nothing for a task that is not done", () => {
    expect(doneLine(task("a", { completedAt: NOW }), nameOf, "me", today)).toBe(
      null,
    );
  });
});

describe("finishedBetween", () => {
  const tasks = [
    done("Pay the water bill", "me", "2026-12-27T10:00:00"),
    done("Book the plumber", "me", "2026-12-28T09:00:00"),
    done("Order nappies", "alex", "2026-12-24T18:00:00"),
    done("Too long ago", "alex", "2026-12-20T18:00:00"),
    done("Someone who left", "gone", "2026-12-25T18:00:00"),
    task("Not done yet"),
    task("Done before it was kept", { status: "done" }),
  ];

  it("lists titles under who finished them, newest first", () => {
    const groups = finishedBetween(tasks, "2026-12-22", "2026-12-28", [
      "me",
      "alex",
    ]);
    expect(
      groups.map((g) => [g.memberId, g.tasks.map((t) => t.title)]),
    ).toEqual([
      ["me", ["Book the plumber", "Pay the water bill"]],
      ["alex", ["Order nappies"]],
      [null, ["Someone who left"]],
    ]);
  });

  it("leaves out a person who finished nothing in those days", () => {
    const groups = finishedBetween(tasks, "2026-12-27", "2026-12-28", [
      "me",
      "alex",
    ]);
    expect(groups.map((g) => g.memberId)).toEqual(["me"]);
  });

  it("is empty when nothing was finished", () => {
    expect(
      finishedBetween(tasks, "2026-11-01", "2026-11-30", ["me", "alex"]),
    ).toEqual([]);
  });
});
