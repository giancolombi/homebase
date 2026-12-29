import { test, expect, type Browser, type Page } from "@playwright/test";
import { signIn, signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/foodlab.feature.
//
// FoodLab pulls recipes from a public GitHub repo at runtime. Driving the
// happy path in CI would couple our suite to GitHub uptime + content drift,
// so these specs stay on the offline-safe surfaces: the empty state, the
// link to the upstream repo, and the sync trigger button.

test.describe("FoodLab panel", () => {
  test("empty state renders when no recipes have been synced", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");

    await page.getByRole("tab", { name: /FoodLab/ }).click();

    await expect(page.getByText("No FoodLab recipes loaded yet")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Sync from GitHub/ }),
    ).toBeVisible();
  });

  test("links to the upstream FoodLab repo", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/meals");
    await page.getByRole("tab", { name: /FoodLab/ }).click();

    const repoLink = page.getByRole("link", { name: /FoodLab repo/ });
    await expect(repoLink).toHaveAttribute(
      "href",
      "https://github.com/giancolombi/foodlab",
    );
    await expect(repoLink).toHaveAttribute("target", "_blank");
  });
});

// ---- Shared between phones ----
//
// Recipes come from GitHub, so each "phone" is handed one made-up recipe the
// way a synced phone would hold it. Everything else is the real app and API.

const STEW = {
  id: "foodlab-made-up-stew",
  slug: "made-up-stew",
  title: "Made-up Stew",
  cuisine: "Test kitchen",
  freezerFriendly: true,
  prepTime: "10 min",
  cookTime: "30 min",
  category: "main",
  sharedBase: ["1 onion", "2 carrots"],
  vegVersion: { protein: "lentils", steps: ["Simmer."] },
  meatVersion: { protein: "chicken", steps: ["Simmer."] },
  sourceUrls: [],
};

const NONE = {
  noSoy: false,
  noDairy: false,
  noGluten: false,
  noNuts: false,
  noEggs: false,
  noMeat: false,
  noFish: false,
  noPork: false,
  custom: [] as string[],
};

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

interface Food {
  dietary: Record<string, typeof NONE>;
  ratings: Array<{
    id: string;
    dish: string;
    rating: number;
    memberId: string | null;
  }>;
}

async function foodOf(page: Page, me: Me): Promise<Food> {
  const res = await page.request.get(`/api/food?familyId=${me.familyId}`, {
    headers: me.headers,
  });
  expect(res.status()).toBe(200);
  return res.json();
}

const saveDietary = (page: Page, me: Me, dietary: Record<string, unknown>) =>
  page.request.put("/api/food/dietary", {
    headers: me.headers,
    data: { familyId: me.familyId, dietary },
  });

/** Change what this browser keeps, as if it had been there all along. */
async function keep(page: Page, state: Record<string, unknown>) {
  await page.evaluate((patch) => {
    const kept = JSON.parse(localStorage.getItem("homebase-family-data")!);
    Object.assign(kept.state, patch);
    localStorage.setItem("homebase-family-data", JSON.stringify(kept));
  }, state);
}

/** Open FoodLab with the made-up recipe on this phone. */
async function openFoodLab(page: Page) {
  await keep(page, { foodlabRecipes: [STEW] });
  await page.goto("/meals");
  await page.getByRole("tab", { name: /FoodLab/ }).click();
  await expect(page.getByText("Made-up Stew")).toBeVisible();
}

async function openRestrictions(page: Page) {
  await page.getByRole("button", { name: "Food restrictions" }).click();
  await expect(
    page.getByRole("heading", { name: "Dietary Restrictions" }),
  ).toBeVisible();
}

/** The same person, signed in on another phone. */
async function anotherPhone(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email);
  await expect(page).not.toHaveURL(/\/auth/);
  return { context, page };
}

test.describe("FoodLab recipe card", () => {
  // Regression: taller buttons pushed "Add" past the edge of the card, where
  // the card cut it off.
  test("its buttons stay inside the card on a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await openFoodLab(page);
      const card = page.getByTestId("foodlab-recipe-card");
      const edge = (await card.boundingBox())!;
      const buttons = card.getByRole("button");
      const count = await buttons.count();
      expect(count).toBeGreaterThanOrEqual(7);
      for (let i = 0; i < count; i++) {
        const box = (await buttons.nth(i).boundingBox())!;
        const name =
          (await buttons.nth(i).getAttribute("aria-label")) ??
          (await buttons.nth(i).innerText());
        expect(box.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(edge.x);
        expect(box.x + box.width, `${name} at ${width}px`).toBeLessThanOrEqual(
          edge.x + edge.width + 0.5,
        );
      }
    }
  });
});

test.describe("Food settings shared between phones", () => {
  test("a food restriction and a rating set on one phone show on another", async ({
    page,
    browser,
  }) => {
    const email = await signUpAndOnboard(page);
    await openFoodLab(page);

    await openRestrictions(page);
    const [savedDietary] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/food/dietary")),
      page.getByRole("checkbox", { name: "No meat (vegetarian)" }).click(),
    ]);
    expect(savedDietary.status()).toBe(200);
    await page.keyboard.press("Escape");

    const [savedRating] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/food/ratings")),
      page.getByRole("button", { name: "4 stars" }).click(),
    ]);
    expect(savedRating.status()).toBe(201);

    const other = await anotherPhone(browser, email);
    await openFoodLab(other.page);
    await expect(
      other.page.getByRole("group", { name: "Rated 4 of 5" }),
    ).toBeVisible();
    await openRestrictions(other.page);
    await expect(
      other.page.getByRole("checkbox", { name: "No meat (vegetarian)" }),
    ).toBeChecked();
    await expect(
      other.page.getByRole("checkbox", { name: "No soy" }),
    ).not.toBeChecked();
    await other.context.close();
  });

  test("what a phone already held is kept when sharing starts", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);

    // The other phone has already shared one restriction for this person.
    expect(
      (
        await saveDietary(page, me, {
          [me.memberId]: { ...NONE, noDairy: true },
        })
      ).status(),
    ).toBe(200);

    // This phone holds its own, from before sharing: no id on the rating.
    await keep(page, {
      foodPrefsShared: false,
      memberDietary: {
        [me.memberId]: { ...NONE, noSoy: true, custom: ["no cilantro"] },
      },
      foodlabRatings: [
        {
          dish: STEW.slug,
          rating: 5,
          version: "veg",
          memberId: me.memberId,
          notes: "",
          date: "2026-11-02",
        },
      ],
    });
    await page.reload();

    await expect
      .poll(async () => (await foodOf(page, me)).dietary[me.memberId])
      .toEqual({
        ...NONE,
        noSoy: true,
        noDairy: true,
        custom: ["no cilantro"],
      });
    await expect
      .poll(async () => (await foodOf(page, me)).ratings.length)
      .toBe(1);
    const [rating] = (await foodOf(page, me)).ratings;
    expect(rating).toMatchObject({
      dish: STEW.slug,
      rating: 5,
      memberId: me.memberId,
    });

    // The phone shows both restrictions and the rating.
    await openFoodLab(page);
    await expect(
      page.getByRole("group", { name: "Rated 5 of 5" }),
    ).toBeVisible();
    await openRestrictions(page);
    await expect(page.getByRole("checkbox", { name: "No soy" })).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "No dairy" }),
    ).toBeChecked();
    await expect(page.getByText("no cilantro")).toBeVisible();

    // Opening again sends nothing twice.
    for (let i = 0; i < 2; i++) {
      await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes("/api/food?") && r.status() === 200,
        ),
        page.reload(),
      ]);
      await page.waitForLoadState("networkidle");
    }
    const again = await foodOf(page, me);
    expect(again.ratings.map((r) => r.id)).toEqual([rating.id]);
  });

  test("after sharing has started the family's records are what counts", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    await openFoodLab(page);

    await openRestrictions(page);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/food/dietary")),
      page.getByRole("checkbox", { name: "No soy" }).click(),
    ]);
    await expect
      .poll(async () => (await foodOf(page, me)).dietary[me.memberId]?.noSoy)
      .toBe(true);

    // Turned off on the other phone.
    await saveDietary(page, me, { [me.memberId]: NONE });

    await page.reload();
    await page.getByRole("tab", { name: /FoodLab/ }).click();
    await openRestrictions(page);
    await expect(
      page.getByRole("checkbox", { name: "No soy" }),
    ).not.toBeChecked();
    expect((await foodOf(page, me)).dietary[me.memberId].noSoy).toBe(false);
  });

  test("food settings stay inside the family", async ({ page, browser }) => {
    await signUpAndOnboard(page);
    const me = await session(page);

    const elsewhere = await browser.newContext();
    const theirPage = await elsewhere.newPage();
    await signUpAndOnboard(theirPage);
    const them = await session(theirPage);

    // Not signed in.
    expect(
      (await page.request.get(`/api/food?familyId=${me.familyId}`)).status(),
    ).toBe(401);

    // Signed in, but to another family.
    const mine = { familyId: me.familyId };
    expect(
      (
        await page.request.get(`/api/food?familyId=${me.familyId}`, {
          headers: them.headers,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.put("/api/food/dietary", {
          headers: them.headers,
          data: { ...mine, dietary: { [me.memberId]: { noSoy: true } } },
        })
      ).status(),
    ).toBe(403);
    const stolen = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      dish: STEW.slug,
      rating: 1,
      version: "veg",
      notes: "",
      date: "2026-11-02",
    };
    expect(
      (
        await page.request.post("/api/food/ratings", {
          headers: them.headers,
          data: { ...mine, ratings: [stolen] },
        })
      ).status(),
    ).toBe(403);
    expect(await foodOf(page, me)).toEqual({ dietary: {}, ratings: [] });

    // A person from another family cannot be given restrictions here.
    const saved = await saveDietary(page, me, {
      [them.memberId]: { ...NONE, noNuts: true },
      [me.memberId]: { ...NONE, noEggs: true },
    });
    expect(saved.status()).toBe(200);
    expect(Object.keys((await saved.json()).dietary)).toEqual([me.memberId]);
    expect((await foodOf(theirPage, them)).dietary).toEqual({});

    // A rating that names them is kept, without the name.
    const rated = await page.request.post("/api/food/ratings", {
      headers: me.headers,
      data: {
        ...mine,
        ratings: [
          { ...stolen, id: crypto.randomUUID(), memberId: them.memberId },
          { ...stolen, id: "not-an-id" },
          { ...stolen, id: crypto.randomUUID(), rating: 9 },
        ],
      },
    });
    expect(rated.status()).toBe(201);
    const { ratings } = (await rated.json()) as Food;
    expect(ratings).toHaveLength(1);
    expect(ratings[0].memberId).toBeNull();
    expect((await foodOf(theirPage, them)).ratings).toEqual([]);

    await elsewhere.close();
  });
});
