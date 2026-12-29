import {
  buildFile,
  fileName,
  recordCount,
  type ServerCopy,
} from "@/lib/exportFile";

const copy: ServerCopy = {
  app: "Homebase",
  version: 1,
  exportedAt: "2026-03-07T10:00:00.000Z",
  schema: "022_reminders.sql",
  records: 3,
  leftOut: ["Passwords."],
  data: { tasks: [{ id: "t1" }, { id: "t2" }], goals: [{ id: "g1" }] },
};

describe("fileName", () => {
  it("names the copy by the day it was made", () => {
    expect(fileName(new Date(2026, 2, 7))).toBe("homebase-2026-03-07.json");
  });
});

describe("buildFile", () => {
  it("keeps everything the server sent", () => {
    const file = buildFile(copy, { memberDietary: {}, foodlabRatings: [] });
    expect(file.data).toEqual(copy.data);
    expect(file.leftOut).toEqual(copy.leftOut);
    expect(file.schema).toBe("022_reminders.sql");
  });

  it("adds what only this browser holds, and says so", () => {
    const file = buildFile(copy, {
      memberDietary: { m1: { noSoy: true } },
      foodlabRatings: [{ recipeId: "r1", rating: 4 }],
    });
    expect(file.thisDevice.memberDietary).toEqual({ m1: { noSoy: true } });
    expect(file.thisDevice.foodlabRatings).toEqual([
      { recipeId: "r1", rating: 4 },
    ]);
    expect(file.thisDevice.note).toContain("only in the browser");
  });

  it("does not repeat food settings the family already shares", () => {
    const shared: ServerCopy = {
      ...copy,
      data: {
        ...copy.data,
        member_dietary: [{ member_id: "m1", restrictions: { noSoy: true } }],
        recipe_ratings: [{ id: "a", dish: "stew", rating: 4 }],
      },
    };
    const file = buildFile(shared, {
      memberDietary: { m1: { noSoy: true }, m2: { noNuts: true } },
      foodlabRatings: [{ id: "a", dish: "stew", rating: 4 }, { rating: 2 }],
    });
    expect(file.thisDevice.memberDietary).toEqual({ m2: { noNuts: true } });
    expect(file.thisDevice.foodlabRatings).toEqual([{ rating: 2 }]);
    expect(recordCount(file)).toBe(copy.records + 2);
  });

  it("copes with a browser that holds nothing", () => {
    const file = buildFile(copy, {
      memberDietary: undefined as never,
      foodlabRatings: undefined as never,
    });
    expect(file.thisDevice.memberDietary).toEqual({});
    expect(file.thisDevice.foodlabRatings).toEqual([]);
  });
});

describe("recordCount", () => {
  it("counts the server's records and this browser's", () => {
    const file = buildFile(copy, {
      memberDietary: { m1: {}, m2: {} },
      foodlabRatings: [{}],
    });
    expect(recordCount(file)).toBe(6);
  });
});
