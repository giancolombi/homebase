import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { signUpAndOnboard, TEST_PASSWORD } from "./helpers";
import { SECTIONS, isSecret } from "../api/lib/exportData";

// Maps to scenarios in specs/features/export.feature

const YEAR = new Date().getFullYear();
const GOAL = "Save for the roof";

interface ExportFile {
  app: string;
  version: number;
  exportedAt: string;
  schema: string | null;
  records: number;
  leftOut: string[];
  data: Record<string, Record<string, unknown>[]>;
  thisDevice: {
    note: string;
    memberDietary: Record<string, unknown>;
    foodlabRatings: unknown[];
  };
}

/** Who is signed in, for talking to the server directly. */
async function session(page: Page) {
  const me = await page.evaluate(() => {
    const store = JSON.parse(
      localStorage.getItem("homebase-family-data")!,
    ).state;
    return {
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: store.familyId as string,
    };
  });
  return { ...me, headers: { Authorization: `Bearer ${me.token}` } };
}

type Me = Awaited<ReturnType<typeof session>>;

const addGoal = (page: Page, me: Me, title = GOAL) =>
  page.request.post("/api/goals", {
    headers: me.headers,
    data: { familyId: me.familyId, year: YEAR, area: "Money", title },
  });

const card = (page: Page) => page.getByTestId("data-card");

/** Press the button and read the file the browser saves. */
async function download(page: Page) {
  await page.goto("/settings");
  await expect(card(page)).toBeVisible();
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    card(page).getByRole("button", { name: "Download a copy" }).click(),
  ]);
  const text = readFileSync(await saved.path(), "utf8");
  return {
    name: saved.suggestedFilename(),
    text,
    file: JSON.parse(text) as ExportFile,
  };
}

test.describe("Our data stays ours", () => {
  test("an adult downloads a copy of everything", async ({ page }) => {
    const email = await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });
    const me = await session(page);
    expect((await addGoal(page, me)).ok()).toBe(true);

    const { name, file } = await download(page);

    expect(name).toMatch(/^homebase-\d{4}-\d{2}-\d{2}\.json$/);
    expect(file.app).toBe("Homebase");
    expect(file.schema).toMatch(/^\d{3}_.+\.sql$/);
    expect(file.data.families).toHaveLength(1);
    expect(file.data.families[0].name).toBe("The Riveras");
    expect(file.data.family_members.map((m) => m.name)).toContain("Sam Rivera");
    expect(file.data.users.map((u) => u.email)).toEqual([email]);
    expect(file.data.goals.map((g) => g.title)).toEqual([GOAL]);

    // A section for every kind of record, even the empty ones.
    for (const section of SECTIONS)
      expect(file.data, section.table).toHaveProperty(section.table);
    expect(Object.keys(file.data)).toHaveLength(SECTIONS.length);

    const total = Object.values(file.data).reduce((n, r) => n + r.length, 0);
    expect(file.records).toBe(total);
    await expect(page.getByTestId("data-card-saved")).toHaveText(
      `Saved ${name} with ${total.toLocaleString()} records.`,
    );
  });

  test("the copy holds no passwords or keys", async ({ page }) => {
    await signUpAndOnboard(page);
    const { text, file } = await download(page);

    const columns = new Set(
      Object.values(file.data).flatMap((rows) => rows.flatMap(Object.keys)),
    );
    expect(columns.size).toBeGreaterThan(10);
    expect([...columns].filter(isSecret)).toEqual([]);
    expect(text).not.toContain(TEST_PASSWORD);
    expect(text).not.toMatch(/password_hash|invite_token|_encrypted/);
    expect(file.leftOut).toContain("Passwords.");
    expect(file.leftOut.join(" ")).toContain(
      "keys that link banks and calendars",
    );
  });

  test("what only this browser holds is in the copy", async ({ page }) => {
    await signUpAndOnboard(page);
    const dietary = { "member-1": { noSoy: true, custom: ["no cilantro"] } };
    const ratings = [{ recipeId: "lentil-soup", rating: 4 }];
    await page.evaluate(
      ([d, r]) => {
        const kept = JSON.parse(localStorage.getItem("homebase-family-data")!);
        kept.state.memberDietary = d;
        kept.state.foodlabRatings = r;
        localStorage.setItem("homebase-family-data", JSON.stringify(kept));
      },
      [dietary, ratings] as const,
    );

    const { file } = await download(page);

    expect(file.thisDevice.memberDietary).toEqual(dietary);
    // The browser gives each rating an id when it opens, so match the rest.
    expect(file.thisDevice.foodlabRatings).toMatchObject(ratings);
    expect(file.thisDevice.note).toContain("only in the browser");
  });

  test("each adult takes their own copy", async ({ page, browser }) => {
    const samEmail = await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });
    const sam = await session(page);
    expect((await addGoal(page, sam)).ok()).toBe(true);
    const reminded = await page.request.put("/api/reminders", {
      headers: sam.headers,
      data: {
        familyId: sam.familyId,
        timeZone: "UTC",
        settings: {
          weeklySync: { on: true, weekday: 0, hour: 18 },
          moneyDate: { on: false, weekday: 6, hour: 10 },
          review: { on: false, weekday: 6, hour: 10 },
        },
      },
    });
    expect(reminded.ok()).toBe(true);

    // Add Alex with an email and take the invite link from the response.
    const alexEmail = `copy-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    await page.goto("/settings");
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByPlaceholder("Enter name").fill("Alex Rivera");
    await page.getByLabel(/Adult \(invite them after adding\)/).check();
    await page.getByPlaceholder("email@example.com").fill(alexEmail);
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/family/members") &&
          r.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Add Member" }).last().click(),
    ]);
    const [sent] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/invite/send")),
      page.getByRole("button", { name: "Send Invite" }).click(),
    ]);
    expect(sent.ok()).toBe(true);
    const link = new URL(
      ((await sent.json()) as { inviteUrl: string }).inviteUrl,
    );
    await page.keyboard.press("Escape");

    // Alex joins on their own device and takes a copy.
    const context = await browser.newContext();
    const alex = await context.newPage();
    await alex.goto(link.pathname + link.search);
    await alex.getByLabel("Password").fill(TEST_PASSWORD);
    await alex.getByRole("button", { name: "Accept & Join Family" }).click();
    await expect(alex).toHaveURL(/\/home/, { timeout: 15_000 });

    const theirs = (await download(alex)).file;
    expect(theirs.data.goals.map((g) => g.title)).toEqual([GOAL]);
    expect(theirs.data.users.map((u) => u.email)).toEqual([alexEmail]);
    expect(theirs.data.reminder_settings).toEqual([]);
    expect(theirs.data.family_members.map((m) => m.name).sort()).toEqual([
      "Alex Rivera",
      "Sam Rivera",
    ]);

    const mine = (await download(page)).file;
    expect(mine.data.users.map((u) => u.email)).toEqual([samEmail]);
    expect(mine.data.reminder_settings).toHaveLength(1);
    await context.close();
  });

  test("other families are kept out", async ({ page, browser }) => {
    await signUpAndOnboard(page, { familyName: "The Riveras" });
    const ours = await session(page);
    expect((await addGoal(page, ours)).ok()).toBe(true);

    // No sign-in, and no family.
    const context = await browser.newContext();
    const other = await context.newPage();
    expect(
      (
        await other.request.get(`/api/export?familyId=${ours.familyId}`)
      ).status(),
    ).toBe(401);
    expect(
      (
        await page.request.get("/api/export", { headers: ours.headers })
      ).status(),
    ).toBe(400);

    // Someone from another family.
    await signUpAndOnboard(other, { familyName: "The Okafors" });
    const theirs = await session(other);
    const refused = await other.request.get(
      `/api/export?familyId=${ours.familyId}`,
      { headers: theirs.headers },
    );
    expect(refused.status()).toBe(403);
    expect(JSON.stringify(await refused.json())).not.toContain(GOAL);

    const own = await other.request.get(
      `/api/export?familyId=${theirs.familyId}`,
      { headers: theirs.headers },
    );
    expect(own.status()).toBe(200);
    const text = await own.text();
    expect(text).toContain("The Okafors");
    expect(text).not.toContain("The Riveras");
    expect(text).not.toContain(GOAL);
    expect(text).not.toContain(ours.familyId);
    await context.close();
  });

  test("the data card fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await download(page);
      await expect(page.getByTestId("data-card-saved")).toBeVisible();
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      const sideways = await card(page).evaluate((el) => {
        const wide = (e: Element) => e.scrollWidth - e.clientWidth;
        return Math.max(
          wide(el),
          ...Array.from(el.querySelectorAll("*")).map(wide),
        );
      });
      expect(
        sideways,
        `sideways overflow in the card at ${width}px`,
      ).toBeLessThanOrEqual(1);

      const button = await card(page)
        .getByRole("button", { name: "Download a copy" })
        .boundingBox();
      expect(button!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
