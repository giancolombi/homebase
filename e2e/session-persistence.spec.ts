import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  uniqueEmail,
  TEST_PASSWORD,
  signUp,
  clearAuth,
  signUpAndOnboard,
} from "./helpers";

test.describe("Session Persistence (QA: specs/qa/qa-session-persistence.md)", () => {
  let email: string;

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    email = await signUp(page);
    await page.close();
  });

  test("TC-SP-01: Session survives page refresh", async ({ page }) => {
    await page.goto("/auth");
    await clearAuth(page);
    await page.reload();

    // Sign in
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForSelector('button:has-text("Sign In")', {
      state: "hidden",
    });

    // Refresh
    await page.reload();

    // Should still be logged in — not on auth page
    await expect(
      page.getByRole("button", { name: "Sign In" }),
    ).not.toBeVisible();
    const token = await page.evaluate(() =>
      localStorage.getItem("homebase-auth-token"),
    );
    expect(token).toBeTruthy();
  });

  test("TC-SP-04: Session loads user data from the server", async ({
    page,
  }) => {
    await page.goto("/auth");
    await clearAuth(page);
    await page.reload();

    // Sign in
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForSelector('button:has-text("Sign In")', {
      state: "hidden",
    });

    // Watch for /api/auth/me request on reload
    const meRequestPromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/auth/me") && response.status() === 200,
    );

    await page.reload();
    const meResponse = await meRequestPromise;
    const meData = await meResponse.json();

    expect(meData.user.email).toBe(email);
  });

  test("TC-SP-05: Expired token redirects to login", async ({ page }) => {
    await page.goto("/auth");
    await clearAuth(page);
    await page.reload();

    // Sign in
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForSelector('button:has-text("Sign In")', {
      state: "hidden",
    });

    // Replace token with invalid value
    await page.evaluate(() => {
      localStorage.setItem("homebase-auth-token", "expired-invalid-token");
    });

    await page.reload();

    // Should be back on auth page
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();

    // Invalid token should be cleared
    const token = await page.evaluate(() =>
      localStorage.getItem("homebase-auth-token"),
    );
    expect(token).toBeNull();
  });

  test("TC-SP-07: Multi-tab session sync", async ({ context }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();

    // Clear auth on both
    await pageA.goto("/auth");
    await clearAuth(pageA);
    await pageA.reload();

    // Sign in on page A
    await pageA.getByLabel("Email").fill(email);
    await pageA.getByLabel("Password").fill(TEST_PASSWORD);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    await pageA.waitForSelector('button:has-text("Sign In")', {
      state: "hidden",
    });

    // Page B should share the same localStorage (same context)
    await pageB.goto("/auth");
    await pageB.waitForSelector('button:has-text("Sign In")', {
      state: "hidden",
    });

    // Clear token from page A (simulates sign out)
    await pageA.evaluate(() => {
      localStorage.removeItem("homebase-auth-token");
      // Dispatch storage event for other tabs
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "homebase-auth-token",
          newValue: null,
        }),
      );
    });

    // Page B should detect the change when it checks
    await pageB.reload();
    await expect(pageB.getByRole("button", { name: "Sign In" })).toBeVisible();

    await pageA.close();
    await pageB.close();
  });
});

// Maps to scenarios in specs/features/auth.feature ("A reload keeps what
// only this browser holds" and the two after it).

const DIETARY = {
  "e2e-member": {
    noSoy: false,
    noDairy: true,
    noGluten: false,
    noNuts: false,
    noEggs: false,
    noMeat: false,
    noFish: false,
    noPork: false,
    custom: ["no shellfish"],
  },
};

/** What this browser has saved for the family. */
const savedFamily = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("homebase-family-data")!).state,
  );

/** Save dietary settings in this browser only; the server never has them. */
const saveDietaryHere = (page: Page) =>
  page.evaluate((dietary) => {
    const saved = JSON.parse(localStorage.getItem("homebase-family-data")!);
    saved.state.memberDietary = dietary;
    localStorage.setItem("homebase-family-data", JSON.stringify(saved));
  }, DIETARY);

test.describe("What a reload keeps", () => {
  // Regression: the local copy was wiped on every page load, before the
  // saved sign-in had been checked, and only the server's part came back.
  test("a reload keeps what only this browser holds", async ({ page }) => {
    await signUpAndOnboard(page);
    await saveDietaryHere(page);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/auth/me")),
      page.reload(),
    ]);
    await expect(page.getByText("Today", { exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect((await savedFamily(page)).memberDietary).toEqual(DIETARY);
  });

  test("a sign-in check that cannot reach the server clears nothing", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await saveDietaryHere(page);
    const before = await savedFamily(page);
    expect(before.familyId).toBeTruthy();

    // No connection for the sign-in check.
    await page.route("**/api/auth/me", (route) => route.abort());
    await Promise.all([
      page.waitForEvent("requestfailed", (r) =>
        r.url().includes("/api/auth/me"),
      ),
      page.reload(),
    ]);
    await page.waitForLoadState("networkidle");

    const kept = await savedFamily(page);
    expect(kept.familyId).toBe(before.familyId);
    expect(kept.memberDietary).toEqual(DIETARY);
    expect(
      await page.evaluate(() => localStorage.getItem("homebase-auth-token")),
    ).toBeTruthy();

    // The connection is back: everything is there again.
    await page.unroute("**/api/auth/me");
    await page.reload();
    await expect(page.getByText("Today", { exact: true })).toBeVisible();
    expect((await savedFamily(page)).memberDietary).toEqual(DIETARY);
  });

  test("the family's name follows the family to a new device", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const { familyName } = await savedFamily(page);
    expect(familyName).toBeTruthy();

    // A browser with no saved data, signed in as the same person.
    await page.evaluate(() => localStorage.removeItem("homebase-family-data"));
    await page.reload();

    await expect(page.getByTestId("sidebar-header")).toContainText(familyName);
  });
});
