import { expect, type Locator, type Page } from "@playwright/test";

/** Generate a unique email for test isolation */
export function uniqueEmail(): string {
  return `test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

export const TEST_PASSWORD = "testpass123";
export const TEST_NAME = "Test User";

/** Sign up a new user and return their email */
export async function signUp(
  page: Page,
  options?: { email?: string; password?: string; name?: string },
): Promise<string> {
  const email = options?.email ?? uniqueEmail();
  const password = options?.password ?? TEST_PASSWORD;
  const name = options?.name ?? TEST_NAME;

  await page.goto("/auth");
  await page.getByRole("tab", { name: "Sign Up" }).click();
  await page.getByLabel("Full Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();
  // Wait for onboarding page to appear (signup leads to onboarding)
  await expect(
    page.getByRole("heading", { name: "Welcome to Homebase" }),
  ).toBeVisible({ timeout: 10000 });

  return email;
}

/** Sign in with existing credentials */
export async function signIn(
  page: Page,
  email: string,
  password: string = TEST_PASSWORD,
): Promise<void> {
  await page.goto("/auth");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  // Wait for auth page to disappear (app shows onboarding, dashboard, or calendar)
  await page.waitForSelector('button:has-text("Sign In")', {
    state: "hidden",
  });
}

/** Sign out the current user */
export async function signOut(page: Page): Promise<void> {
  // Look for sign out button — may be in a dropdown or sidebar
  const signOutButton = page.getByRole("button", { name: /sign out|log out/i });
  if (await signOutButton.isVisible()) {
    await signOutButton.click();
  } else {
    // Try clicking a user menu or settings area first
    const menuButton = page.getByRole("button", {
      name: /menu|settings|profile/i,
    });
    if (await menuButton.isVisible()) {
      await menuButton.click();
      await page.getByRole("menuitem", { name: /sign out|log out/i }).click();
    }
  }
}

/**
 * Sign up + walk the 4-step onboarding wizard with no extra members and no
 * calendar connections. Leaves the page on /calendar. Used as setup for
 * tests that exercise the post-onboarding app.
 */
export async function signUpAndOnboard(
  page: Page,
  options?: { email?: string; familyName?: string; name?: string },
): Promise<string> {
  const email = await signUp(page, {
    email: options?.email,
    name: options?.name,
  });
  await page
    .getByPlaceholder("e.g. The Johnsons")
    .fill(options?.familyName ?? "E2E Family");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click(); // Profile → Members
  await page.getByRole("button", { name: "Continue" }).click(); // Members → Calendar
  await expect(
    page.getByRole("heading", { name: "Connect Your Calendars" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Get Started" }).click();
  // Setup ends on Home. Most tests start from the calendar, so open it from
  // the menu, as a person would.
  await expect(page).toHaveURL(/\/home/, { timeout: 10_000 });
  await page.getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page).toHaveURL(/\/calendar/);
  // The address changes a moment before the screen does: wait for the
  // calendar itself, so the next step never reads Home by mistake.
  await expect(
    page.getByRole("button", { name: "Day", exact: true }),
  ).toBeVisible();
  return email;
}

/** Clear auth state from localStorage */
export async function clearAuth(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.removeItem("homebase-auth-token");
    localStorage.removeItem("homebase-family-data");
  });
}

/**
 * The labels, among the given controls, whose text leaves the control that
 * holds it. Text never leaves its component: an empty list is the pass.
 */
export async function labelsOutsideTheirControl(
  controls: Locator,
): Promise<string[]> {
  return controls.evaluateAll((elements) =>
    elements
      .filter((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = range.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return (
          text.left < box.left - 1 ||
          text.right > box.right + 1 ||
          text.top < box.top - 1 ||
          text.bottom > box.bottom + 1
        );
      })
      .map((element) => (element.textContent ?? "").trim()),
  );
}
