import { test, expect } from "@playwright/test";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/finance.feature.
//
// Plaid Link itself is third-party and out of scope for headless E2E. These
// tests cover what we own: the Finance page header renders, the Manage Bank
// Accounts dialog opens, the Plaid CTA is present, the manual "Add Bank
// Account" path works without any external service, and Link is resumed
// after an OAuth bank redirect (with Plaid's script and our two Plaid
// endpoints stubbed).

// Stand-in for https://cdn.plaid.com/link/v2/stable/link-initialize.js.
// Records every Plaid.create() config. The first open() does nothing — it
// stands in for the bank redirect, where the real Link navigates the tab
// away. Only a session resumed with receivedRedirectUri completes.
const FAKE_PLAID_SCRIPT = `
  window.__plaidCreates = [];
  window.Plaid = {
    create(config) {
      window.__plaidCreates.push({
        token: config.token,
        receivedRedirectUri: config.receivedRedirectUri || null,
      });
      return {
        open() {
          if (config.receivedRedirectUri) {
            config.onSuccess("public-e2e", {
              institution: { institution_id: "ins_e2e", name: "E2E Bank" },
            });
          }
        },
        exit() {},
        destroy() {},
      };
    },
  };
`;

interface PlaidCreateRecord {
  token: string;
  receivedRedirectUri: string | null;
}

declare global {
  interface Window {
    __plaidCreates?: PlaidCreateRecord[];
  }
}

test.describe("Finance", () => {
  test("Finance header + Manage Accounts trigger render", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/finance");

    await expect(page.getByRole("heading", { name: "Finance" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Manage Accounts/ }),
    ).toBeVisible();
  });

  test("Manage Accounts dialog exposes the Plaid CTA", async ({ page }) => {
    await signUpAndOnboard(page);
    await page.goto("/finance");

    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    await expect(
      page.getByRole("heading", { name: "Bank Account Connections" }),
    ).toBeVisible();
    // First-time copy when there are no Plaid items yet.
    await expect(
      page.getByRole("button", { name: /Connect a bank/ }),
    ).toBeVisible();
  });

  test("manual bank account add appears on the Finance page", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    await page.goto("/finance");

    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    await page.getByRole("button", { name: /Add Bank Account/ }).click();

    await page.getByLabel("Account Name").fill("Joint Checking");
    await page.getByLabel("Institution").fill("Chase");
    await page.getByLabel("Current Balance").fill("1234");

    await page.getByRole("button", { name: "Add", exact: true }).click();

    // Close the dialog so we assert against the underlying page only.
    // Esc didn't close it deterministically in CI — click the X button.
    await page.getByRole("button", { name: "Close" }).click();

    // The new account counts toward net worth on the money dashboard…
    const main = page.getByRole("main");
    await expect(page.getByTestId("glance-net-worth")).toHaveText("$1,234");

    // …and renders on the accounts tab (in the "Other Accounts" section
    // since it's not featured by default).
    await page.getByRole("tab", { name: "Accounts and spending" }).click();
    await expect(main.getByText("Joint Checking")).toBeVisible();
    await expect(main.getByText("$1,234")).toBeVisible();
  });

  // Regression: OAuth banks (Chase, Capital One, …) send the browser away
  // to the bank and back to PLAID_REDIRECT_URI with ?oauth_state_id=…. The
  // SPA reloads there, so Link must be re-opened with the same link token
  // and the full redirect URL or the connection is silently dropped.
  test("resumes Plaid Link after an OAuth bank redirect", async ({ page }) => {
    await signUpAndOnboard(page);

    await page.route(
      "https://cdn.plaid.com/link/v2/stable/link-initialize.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: FAKE_PLAID_SCRIPT,
        }),
    );
    await page.route("**/api/plaid/link-token", (route) =>
      route.fulfill({
        json: {
          linkToken: "link-sandbox-e2e",
          expiration: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
      }),
    );
    let exchangeBody: { publicToken?: string } | null = null;
    await page.route("**/api/plaid/exchange", async (route) => {
      exchangeBody = route.request().postDataJSON();
      await route.fulfill({ json: { itemId: "item-e2e" } });
    });

    await page.goto("/finance");
    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    await page.getByRole("button", { name: /Connect a bank/ }).click();
    await expect
      .poll(() => page.evaluate(() => window.__plaidCreates?.length ?? 0))
      .toBe(1);

    // The bank sends the browser back to the redirect URI.
    await page.goto("/finance?oauth_state_id=e2e-state");

    await expect(
      page.getByText("Bank connected", { exact: true }).first(),
    ).toBeVisible({ timeout: 15_000 });
    expect(exchangeBody).toMatchObject({ publicToken: "public-e2e" });

    const resumed = await page.evaluate(() => window.__plaidCreates?.at(-1));
    expect(resumed?.token).toBe("link-sandbox-e2e");
    expect(resumed?.receivedRedirectUri).toContain("oauth_state_id=e2e-state");

    // The one-time OAuth params are stripped once the link completes.
    await expect(page).toHaveURL(/\/finance$/);
  });

  // A 401(k)-only or mortgage-only login has no transactions, so Plaid needs
  // to be asked for investments or loan details instead.
  test("offers separate links for investments and for loans", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.route(
      "https://cdn.plaid.com/link/v2/stable/link-initialize.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: FAKE_PLAID_SCRIPT,
        }),
    );
    const kinds: (string | undefined)[] = [];
    await page.route("**/api/plaid/link-token", (route) => {
      kinds.push(route.request().postDataJSON().kind);
      return route.fulfill({
        json: {
          linkToken: `link-sandbox-e2e-${kinds.length}`,
          expiration: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
      });
    });

    for (const [button, kind] of [
      ["Connect a bank", "bank"],
      ["Investments or retirement", "investments"],
      ["Mortgage or loan", "loans"],
    ]) {
      await page.goto("/finance");
      await page.getByRole("button", { name: /Manage Accounts/ }).click();
      await page.getByRole("button", { name: button }).click();
      await expect.poll(() => kinds.at(-1)).toBe(kind);
      await expect
        .poll(() => page.evaluate(() => window.__plaidCreates?.length ?? 0))
        .toBe(1);
    }
    expect(kinds).toEqual(["bank", "investments", "loans"]);
  });

  test("OAuth return with no stored link token asks to reconnect", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.goto("/finance?oauth_state_id=stale-state");

    await expect(
      page.getByText("Bank link expired", { exact: true }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/finance$/);
    await expect(page.getByRole("heading", { name: "Finance" })).toBeVisible();
  });
});
