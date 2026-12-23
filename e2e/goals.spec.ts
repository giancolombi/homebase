import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/goals.feature

const YEAR = new Date().getFullYear();
const QUARTER = Math.ceil((new Date().getMonth() + 1) / 3);
const MONTHS = ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"];
const AREAS = [
  "Money",
  "Health",
  "Relationship",
  "Family time",
  "Home and help",
  "Personal growth",
  "Family business",
];
const TITLE = "Save six months of costs";
const MEASURE = "Six months of costs in savings";
const STEPS = [
  "Open the savings account",
  "Two months saved",
  "Four months saved",
  "Six months saved",
];

const saved = (page: Page, path: string, method: string) =>
  page.waitForResponse(
    (r) => r.url().includes(path) && r.request().method() === method,
  );

/** Setup ends on the calendar: go to Home, as a person would. */
async function openHome(page: Page) {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("home-today")).toBeVisible();
}

const homeRow = (page: Page) => page.getByTestId("home-goals");

async function openGoals(page: Page) {
  await openHome(page);
  await homeRow(page).click();
  await expect(
    page.getByRole("heading", { name: "Goals", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("goals-year")).toHaveText(String(YEAR));
  await expect(page.getByRole("button", { name: "Add a goal" })).toBeVisible();
}

async function openReview(page: Page) {
  await page.getByTestId("goals-review").click();
  await expect(
    page.getByRole("heading", { name: "Quarterly review" }),
  ).toBeVisible();
  await expect(page.getByTestId("review-status")).toBeVisible();
}

/** Add a second adult, Alex, in Settings. */
async function addAlex(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Enter name").fill("Alex");
  await page.getByLabel(/Adult \(invite them after adding\)/).check();
  const [added] = await Promise.all([
    saved(page, "/api/family/members", "POST"),
    page.getByRole("button", { name: "Add Member" }).last().click(),
  ]);
  expect(added.ok()).toBe(true);
}

interface GoalFields {
  area?: string;
  title?: string;
  owner?: string;
  measure?: string;
  steps?: string[];
  status?: string;
}

/** Fill the open goal form. Fields left out are not touched. */
async function fillGoal(page: Page, fields: GoalFields) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const pick = async (label: string, option: string) => {
    await dialog.getByLabel(label, { exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  if (fields.area) await pick("Area", fields.area);
  if (fields.title !== undefined)
    await dialog.getByLabel("Goal", { exact: true }).fill(fields.title);
  if (fields.owner) await pick("Owner", fields.owner);
  if (fields.measure !== undefined)
    await dialog.getByLabel("How you will know").fill(fields.measure);
  for (const [i, step] of (fields.steps ?? []).entries())
    await dialog.getByLabel(MONTHS[i], { exact: true }).fill(step);
  if (fields.status) await pick("Status", fields.status);
}

/** Press the form's save button and wait for the server to answer. */
async function saveGoal(page: Page, button: "Add goal" | "Save goal") {
  const [response] = await Promise.all([
    saved(page, "/api/goals", button === "Add goal" ? "POST" : "PUT"),
    page.getByRole("dialog").getByRole("button", { name: button }).click(),
  ]);
  expect(response.ok()).toBe(true);
  await expect(page.getByRole("dialog")).toBeHidden();
}

/** Open a goal's form from its pencil, change it and save. */
async function changeGoal(page: Page, title: string, fields: GoalFields) {
  await page.getByRole("button", { name: `Change ${title}` }).click();
  await fillGoal(page, fields);
  await saveGoal(page, "Save goal");
}

const areaCard = (page: Page, area: string) =>
  page.getByRole("region", { name: area, exact: true });
const goalRow = (page: Page, area: string, title: string) =>
  areaCard(page, area).getByRole("listitem").filter({ hasText: title }).first();
const ideas = (page: Page) =>
  page.getByRole("region", { name: "Areas with no goal" });

/** Who is signed in, for talking to the server directly. */
async function session(page: Page) {
  const me = await page.evaluate(() => {
    const store = JSON.parse(
      localStorage.getItem("homebase-family-data")!,
    ).state;
    return {
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: store.familyId as string,
      memberId: store.currentUserId as string,
    };
  });
  return { ...me, headers: { Authorization: `Bearer ${me.token}` } };
}

type Me = Awaited<ReturnType<typeof session>>;

/** A goal sent straight to the server. */
const postGoal = (page: Page, me: Me, data: object = {}) =>
  page.request.post("/api/goals", {
    headers: me.headers,
    data: {
      familyId: me.familyId,
      year: YEAR,
      area: "Money",
      title: TITLE,
      ...data,
    },
  });

/** A goal kept on the server. Returns it as the server sent it back. */
async function keepGoal(page: Page, me: Me, data: object = {}) {
  const r = await postGoal(page, me, data);
  expect(r.status()).toBe(201);
  return (await r.json()) as { id: string; milestones: object[] };
}

const fourSteps = (texts: string[] = STEPS) =>
  texts.map((text) => ({ text, done: false }));

/** The most any part of the page sticks out sideways, in pixels. */
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => {
    const wide = (el: Element) => el.scrollWidth - el.clientWidth;
    return Math.max(
      wide(document.documentElement),
      ...Array.from(document.querySelectorAll("main, main *")).map(wide),
    );
  });

test.describe("Goals", () => {
  test("goals start empty, with the goal areas offered", async ({ page }) => {
    await signUpAndOnboard(page);
    await openHome(page);
    await expect(homeRow(page)).toContainText(`Goals for ${YEAR}`);
    await expect(homeRow(page)).toContainText("None yet");

    await openGoals(page);
    await expect(page.getByText(`No goals for ${YEAR} yet.`)).toBeVisible();
    await expect(
      ideas(page).getByRole("heading", { name: "Start with an area" }),
    ).toBeVisible();
    for (const area of AREAS)
      await expect(
        ideas(page).getByRole("button", { name: area, exact: true }),
      ).toBeVisible();
  });

  test("add a goal with an owner, a measure and a step for each quarter", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openGoals(page);

    await ideas(page).getByRole("button", { name: "Money" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Area", { exact: true })).toContainText(
      "Money",
    );
    await expect(
      dialog.getByRole("button", { name: "Add goal" }),
    ).toBeDisabled();
    await fillGoal(page, {
      title: TITLE,
      owner: "You",
      measure: MEASURE,
      steps: STEPS,
    });
    await saveGoal(page, "Add goal");

    const check = async () => {
      const row = goalRow(page, "Money", TITLE);
      await expect(row).toContainText("On track");
      await expect(row).toContainText("Owner: You");
      await expect(row).toContainText(`How you will know: ${MEASURE}`);
      for (const [i, step] of STEPS.entries())
        await expect(row).toContainText(`${MONTHS[i]}${step}`);
      await expect(row).not.toContainText("reached");
    };
    await check();
    await expect(
      ideas(page).getByRole("button", { name: "Money" }),
    ).toHaveCount(0);
    await page.reload();
    await check();

    await openHome(page);
    await expect(homeRow(page)).toContainText("1 goal");
  });

  test("a goal can be shared, or owned by the other adult", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await addAlex(page);
    await openGoals(page);

    await page.getByRole("button", { name: "Add a goal" }).click();
    await fillGoal(page, {
      area: "Relationship",
      title: "A night out a month",
    });
    await saveGoal(page, "Add goal");
    const row = goalRow(page, "Relationship", "A night out a month");
    await expect(row).toContainText("Owner: Shared");
    await expect(row).toContainText("No measure written yet");
    await expect(row).toContainText("No steps written yet");

    await changeGoal(page, "A night out a month", { owner: "Alex" });
    await expect(row).toContainText("Owner: Alex");
    await page.reload();
    await expect(row).toContainText("Owner: Alex");
  });

  test("a goal that is off track shows on Home", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me);
    await keepGoal(page, me, { area: "Health", title: "Walk every day" });
    await openGoals(page);

    await changeGoal(page, "Walk every day", { status: "Off track" });
    await expect(goalRow(page, "Health", "Walk every day")).toContainText(
      "Off track",
    );
    await expect(goalRow(page, "Money", TITLE)).toContainText("On track");

    await openHome(page);
    await expect(homeRow(page)).toContainText("2 goals · 1 off track");
  });

  test("letting a goal go keeps it on the list", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me, { area: "Health", title: "Walk every day" });
    await openGoals(page);
    await expect(
      ideas(page).getByRole("button", { name: "Health" }),
    ).toHaveCount(0);

    await changeGoal(page, "Walk every day", { status: "Let go" });
    await expect(goalRow(page, "Health", "Walk every day")).toContainText(
      "Let go",
    );
    await expect(
      ideas(page).getByRole("button", { name: "Health" }),
    ).toBeVisible();
    await page.reload();
    await expect(goalRow(page, "Health", "Walk every day")).toContainText(
      "Let go",
    );

    await openHome(page);
    await expect(homeRow(page)).toContainText("None yet");
  });

  test("deleting a goal asks first", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me);
    await openGoals(page);

    const askToDelete = async () => {
      await page.getByRole("button", { name: `Change ${TITLE}` }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Delete" })
        .click();
      await expect(
        page.getByRole("alertdialog").getByText("Delete this goal?"),
      ).toBeVisible();
    };

    await askToDelete();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Keep it" })
      .click();
    await expect(goalRow(page, "Money", TITLE)).toBeVisible();

    await askToDelete();
    const [gone] = await Promise.all([
      saved(page, "/api/goals/", "DELETE"),
      page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .click(),
    ]);
    expect(gone.ok()).toBe(true);
    await expect(page.getByText(`No goals for ${YEAR} yet.`)).toBeVisible();
    await page.reload();
    await expect(page.getByText(`No goals for ${YEAR} yet.`)).toBeVisible();
    await expect(page.getByText(TITLE)).toHaveCount(0);
  });

  test("next year's goals are kept apart", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me);
    await openGoals(page);
    await expect(goalRow(page, "Money", TITLE)).toBeVisible();

    await page.getByRole("button", { name: "Next year" }).click();
    await expect(page.getByTestId("goals-year")).toHaveText(String(YEAR + 1));
    await expect(page.getByText(`No goals for ${YEAR + 1} yet.`)).toBeVisible();

    await page.getByRole("button", { name: "Add a goal" }).click();
    await expect(
      page.getByRole("dialog").getByText(`Add a goal for ${YEAR + 1}`),
    ).toBeVisible();
    await fillGoal(page, {
      area: "Family time",
      title: "A week away together",
    });
    await saveGoal(page, "Add goal");
    await expect(
      goalRow(page, "Family time", "A week away together"),
    ).toBeVisible();
    await expect(page.getByText(TITLE)).toHaveCount(0);

    await page.getByRole("button", { name: "Previous year" }).click();
    await expect(goalRow(page, "Money", TITLE)).toBeVisible();
    await expect(page.getByText("A week away together")).toHaveCount(0);
  });

  test("the quarterly review goes through each goal", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me, {
      ownerId: me.memberId,
      measure: MEASURE,
      milestones: fourSteps(),
    });
    await openGoals(page);
    await openReview(page);

    await expect(page.getByTestId("review-quarter")).toContainText(
      `Q${QUARTER} ${YEAR}`,
    );
    await expect(page.getByTestId("review-quarter")).toContainText(
      MONTHS[QUARTER - 1],
    );
    await expect(page.getByTestId("review-status")).toContainText(
      "Not done yet for this quarter",
    );

    const goal = page.getByRole("group", { name: TITLE, exact: true });
    await expect(goal).toContainText(STEPS[QUARTER - 1]);
    await expect(goal).toContainText("Owner: You");
    await expect(goal).toContainText(`How you will know: ${MEASURE}`);
    if (QUARTER < 4) await expect(goal).toContainText(STEPS[QUARTER]);

    await Promise.all([
      saved(page, "/api/goals/", "PUT"),
      goal.getByRole("button", { name: "Reached" }).click(),
    ]);
    await expect(
      goal.getByRole("button", { name: "Reached", pressed: true }),
    ).toBeVisible();
    await expect(goal.getByRole("radio", { name: "On track" })).toBeChecked();
    await Promise.all([
      saved(page, "/api/goals/", "PUT"),
      goal.getByRole("radio", { name: "Off track" }).click(),
    ]);
    await expect(goal.getByRole("radio", { name: "Off track" })).toBeChecked();

    await page.getByRole("link", { name: "Back to Goals" }).click();
    const row = goalRow(page, "Money", TITLE);
    await expect(row).toContainText("Off track");
    await expect(row).toContainText(`${STEPS[QUARTER - 1]} reached`);
    await expect(row.getByText("reached")).toHaveCount(1);
  });

  test("marking the review done keeps its notes for next time", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await keepGoal(page, me, { milestones: fourSteps() });
    await openGoals(page);
    await openReview(page);

    const notes = page.getByLabel(/What you decided/);
    const note = "Move the savings step to spring";
    await notes.fill(note);
    const [done] = await Promise.all([
      saved(page, "/api/goals/reviews/", "PUT"),
      page.getByRole("button", { name: "Mark this review done" }).click(),
    ]);
    expect(done.ok()).toBe(true);
    await expect(
      page.getByText("Review marked done", { exact: true }).first(),
    ).toBeVisible();

    const status = page.getByTestId("review-status");
    const check = async () => {
      await expect(status).toContainText("Done on");
      await expect(status).toContainText("by you.");
      await expect(notes).toHaveValue(note);
      await expect(
        page.getByRole("button", { name: "Save notes" }),
      ).toBeVisible();
    };
    await check();
    await page.reload();
    await check();

    await page.getByRole("button", { name: "Next quarter" }).click();
    await expect(status).toContainText("Not done yet for this quarter");
    await expect(status).toContainText(`From last time, Q${QUARTER} ${YEAR}`);
    await expect(status).toContainText(note);
    await expect(notes).toHaveValue("");
    await expect(
      page.getByRole("button", { name: "Mark this review done" }),
    ).toBeVisible();
  });

  test("the last quarter's review leads to next year's goals", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await openGoals(page);
    await openReview(page);
    for (let q = QUARTER; q < 4; q++) {
      await expect(page.getByTestId("review-next-year")).toHaveCount(0);
      await page.getByRole("button", { name: "Next quarter" }).click();
    }
    await expect(page.getByTestId("review-quarter")).toContainText(
      `Q4 ${YEAR}`,
    );
    await expect(page.getByText(`No goals for ${YEAR} yet.`)).toBeVisible();

    const plan = page.getByTestId("review-next-year");
    await expect(plan).toContainText(`Plan ${YEAR + 1}`);
    await expect(plan).toContainText("Set goals");
    await plan.click();
    await expect(page.getByTestId("goals-year")).toHaveText(String(YEAR + 1));
    await expect(page.getByText(`No goals for ${YEAR + 1} yet.`)).toBeVisible();
  });

  test("the server keeps the same rules, and keeps other families out", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const read = `/api/goals?familyId=${me.familyId}&year=${YEAR}`;
    const mine = async () =>
      (await (
        await page.request.get(read, { headers: me.headers })
      ).json()) as {
        goals: { id: string; title: string; status: string }[];
        reviews: {
          year: number;
          quarter: number;
          notes: string;
          doneBy: string | null;
          doneAt: string;
        }[];
      };

    // A goal needs a year, an area from the list and a title.
    for (const bad of [
      { year: undefined },
      { year: "soon" },
      { area: "Chores" },
      { title: "  " },
      { title: "x".repeat(101) },
      { measure: "x".repeat(201) },
      { status: "winning" },
      { milestones: fourSteps().slice(0, 3) },
      { milestones: fourSteps(["x".repeat(121), "", "", ""]) },
      { ownerId: "someone" },
    ])
      expect(
        (await postGoal(page, me, bad)).status(),
        JSON.stringify(bad),
      ).toBe(400);
    // The owner must be an adult of this family.
    const stranger = await postGoal(page, me, {
      ownerId: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b",
    });
    expect(stranger.status()).toBe(400);
    expect((await stranger.json()).error).toBe(
      "That person is not an adult here",
    );
    expect((await mine()).goals).toHaveLength(0);

    // Four steps always, and an empty step is never reached.
    const bare = await keepGoal(page, me);
    expect(bare.milestones).toEqual(fourSteps(["", "", "", ""]));
    const goal = await keepGoal(page, me, {
      title: "Walk every day",
      area: "Health",
      ownerId: me.memberId,
      milestones: [
        { text: "", done: true },
        { text: "Shoes by the door", done: true },
        { text: "A loop of the park" },
        {},
      ],
    });
    expect(goal.milestones).toEqual([
      { text: "", done: false },
      { text: "Shoes by the door", done: true },
      { text: "A loop of the park", done: false },
      { text: "", done: false },
    ]);

    // Reading needs a year, and a sign-in.
    expect(
      (
        await page.request.get(`/api/goals?familyId=${me.familyId}`, {
          headers: me.headers,
        })
      ).status(),
    ).toBe(400);
    expect((await page.request.get(read)).status()).toBe(401);
    expect(
      (
        await page.request.post("/api/goals", {
          data: {
            familyId: me.familyId,
            year: YEAR,
            area: "Money",
            title: "x",
          },
        })
      ).status(),
    ).toBe(401);

    // A goal that is not there cannot be changed.
    const change = (id: string, familyId: string, who = me, on = page) =>
      on.request.put(`/api/goals/${id}`, {
        headers: who.headers,
        data: { familyId, year: YEAR, area: "Health", title: "Changed" },
      });
    expect((await change("nonsense", me.familyId)).status()).toBe(404);
    expect(
      (
        await change("3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b", me.familyId)
      ).status(),
    ).toBe(404);

    // A review needs a quarter from 1 to 4. Doing it twice keeps who did it
    // first, and when.
    const review = (path: string, notes: string, who = me, on = page) =>
      on.request.put(`/api/goals/reviews/${path}`, {
        headers: who.headers,
        data: { familyId: me.familyId, notes },
      });
    expect((await review(`${YEAR}/5`, "")).status()).toBe(400);
    expect((await review(`${YEAR}/0`, "")).status()).toBe(400);
    expect((await review(`soon/1`, "")).status()).toBe(400);
    expect((await review(`${YEAR}/2`, "x".repeat(1001))).status()).toBe(400);
    const first = await review(`${YEAR}/2`, "First note");
    expect(first.status()).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toMatchObject({
      year: YEAR,
      quarter: 2,
      notes: "First note",
      doneBy: me.memberId,
    });
    const second = await review(`${YEAR}/2`, "Second note");
    expect(await second.json()).toMatchObject({
      notes: "Second note",
      doneBy: me.memberId,
      doneAt: firstBody.doneAt,
    });
    expect((await mine()).reviews).toHaveLength(1);
    // Next year's list still sees this year's reviews, for "from last time".
    const nextYear = await page.request.get(
      `/api/goals?familyId=${me.familyId}&year=${YEAR + 1}`,
      { headers: me.headers },
    );
    expect((await nextYear.json()).reviews).toHaveLength(1);
    expect((await nextYear.json()).goals).toHaveLength(0);

    // Someone signed in to a different family.
    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const them = await session(other);
    expect(
      (await other.request.get(read, { headers: them.headers })).status(),
    ).toBe(403);
    expect(
      (
        await other.request.post("/api/goals", {
          headers: them.headers,
          data: {
            familyId: me.familyId,
            year: YEAR,
            area: "Money",
            title: "x",
          },
        })
      ).status(),
    ).toBe(403);
    expect((await change(goal.id, me.familyId, them, other)).status()).toBe(
      403,
    );
    // With their own family they get nowhere near my goal.
    expect((await change(goal.id, them.familyId, them, other)).status()).toBe(
      404,
    );
    const remove = (familyId: string) =>
      other.request.delete(`/api/goals/${goal.id}?familyId=${familyId}`, {
        headers: them.headers,
      });
    expect((await remove(me.familyId)).status()).toBe(403);
    await remove(them.familyId);
    expect((await review(`${YEAR}/2`, "Theirs", them, other)).status()).toBe(
      403,
    );
    // Nor can they own one of mine, or make me own one of theirs.
    expect(
      (
        await other.request.post("/api/goals", {
          headers: them.headers,
          data: {
            familyId: them.familyId,
            year: YEAR,
            area: "Money",
            title: "x",
            ownerId: me.memberId,
          },
        })
      ).status(),
    ).toBe(400);
    await context.close();

    // Mine are untouched.
    const after = await mine();
    expect(after.goals.map((g) => g.title)).toEqual([TITLE, "Walk every day"]);
    expect(after.reviews[0].notes).toBe("Second note");

    // And only I can delete mine.
    const gone = await page.request.delete(
      `/api/goals/${goal.id}?familyId=${me.familyId}`,
      { headers: me.headers },
    );
    expect(gone.status()).toBe(200);
    expect((await mine()).goals.map((g) => g.id)).toEqual([bare.id]);
  });

  test("goals and the review fit a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const long =
      "Pay off the car loan and the second card before the summer holiday";
    const steps = fourSteps([
      "List every debt with its rate and its monthly payment",
      "Clear the second card and close the account for good",
      "Double the car payments from the holiday savings",
      "Last payment, then move the same amount into savings",
    ]);
    steps[QUARTER - 1].done = true;
    await keepGoal(page, me, {
      title: long,
      ownerId: me.memberId,
      measure:
        "Both balances at zero on the statements, and nothing new borrowed",
      milestones: steps,
      status: "off_track",
    });
    await keepGoal(page, me, {
      area: "Personal growth",
      title: "Finish the bookkeeping course",
      status: "done",
    });
    await keepGoal(page, me, {
      area: "Family business",
      title: "Separate the business account from the household account",
      status: "dropped",
    });

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/goals", "/review"]) {
        await page.goto(path);
        await expect(
          path === "/goals"
            ? goalRow(page, "Money", long)
            : page.getByRole("group", { name: long, exact: true }),
        ).toBeVisible();
        // A wide font stands in for machines whose fonts run wider than ours.
        await page.addStyleTag({
          content: "*{font-family:Verdana,sans-serif !important}",
        });
        expect(
          await sidewaysOverflow(page),
          `sideways overflow on ${path} at ${width}px`,
        ).toBeLessThanOrEqual(1);
        const buttons = await page.locator("main button:visible").all();
        expect(buttons.length).toBeGreaterThan(5);
        for (const button of buttons) {
          const box = (await button.boundingBox())!;
          const name =
            (await button.getAttribute("aria-label")) ??
            (await button.innerText());
          expect(box.height, `${name} on ${path}`).toBeGreaterThanOrEqual(44);
          expect(box.x, `${name} on ${path}`).toBeGreaterThanOrEqual(0);
          expect(
            box.x + box.width,
            `${name} on ${path} at ${width}px`,
          ).toBeLessThanOrEqual(width);
        }
      }
    }
  });
});
