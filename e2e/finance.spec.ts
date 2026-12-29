import { test, expect } from "@playwright/test";
import { labelsOutsideTheirControl, signUpAndOnboard } from "./helpers";
import { LINK_PROBLEMS } from "../api/lib/plaidSync";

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

// A stand-in that draws its window the way the real loader does: a
// full-screen iframe appended to <body>, with no pointer handling of its
// own. Pressing Continue inside it finishes the link.
const IFRAME_PLAID_SCRIPT = `
  window.__plaidCreates = [];
  window.Plaid = {
    create(config) {
      window.__plaidCreates.push({ token: config.token, receivedRedirectUri: null });
      const n = window.__plaidCreates.length;
      let frame = null;
      const onMessage = (event) => {
        if (!frame || event.source !== frame.contentWindow) return;
        frame.style.display = "none";
        config.onSuccess("public-e2e-" + n, {
          institution: { institution_id: "ins_e2e", name: "E2E Bank" },
        });
      };
      return {
        open() {
          frame = document.createElement("iframe");
          frame.id = "plaid-link-iframe-" + n;
          frame.title = "Plaid Link";
          frame.srcdoc =
            "<button style='position:fixed;top:50%;left:50%' " +
            "onclick='parent.postMessage(&quot;done&quot;, &quot;*&quot;)'>Continue</button>";
          Object.assign(frame.style, {
            position: "fixed",
            top: "0",
            left: "0",
            width: "100%",
            height: "100%",
            zIndex: "9999999999",
            borderWidth: "0",
            display: "block",
          });
          document.body.appendChild(frame);
          window.addEventListener("message", onMessage);
        },
        exit() {
          if (frame) frame.style.display = "none";
        },
        destroy() {
          window.removeEventListener("message", onMessage);
          if (frame) frame.remove();
          frame = null;
        },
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

  // Regression: the Manage Accounts dialog stayed open underneath Plaid and
  // locked the rest of the page, so clicks meant for Plaid landed on the
  // dialog instead (toggling accounts) and the Plaid window looked frozen.
  test("Plaid's window takes clicks, for a first and a second bank", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    await page.route(
      "https://cdn.plaid.com/link/v2/stable/link-initialize.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: IFRAME_PLAID_SCRIPT,
        }),
    );
    let tokens = 0;
    await page.route("**/api/plaid/link-token", (route) =>
      route.fulfill({
        json: {
          linkToken: `link-sandbox-e2e-${++tokens}`,
          expiration: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
      }),
    );
    const exchanged: string[] = [];
    await page.route("**/api/plaid/exchange", async (route) => {
      exchanged.push(route.request().postDataJSON().publicToken);
      await route.fulfill({ json: { itemId: `item-e2e-${exchanged.length}` } });
    });

    await page.goto("/finance");
    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    const dialog = page.getByRole("dialog", {
      name: "Bank Account Connections",
    });

    for (const n of [1, 2]) {
      await dialog.getByRole("button", { name: /Connect a bank/ }).click();
      // The dialog steps aside while Plaid is open…
      await expect(dialog).toBeHidden();
      await page
        .frameLocator(`#plaid-link-iframe-${n}`)
        .getByRole("button", { name: "Continue" })
        .click({ timeout: 10_000 });
      await expect.poll(() => exchanged.length).toBe(n);
      // …and comes back afterwards, ready for the next bank.
      await expect(dialog).toBeVisible();
    }
    expect(exchanged).toEqual(["public-e2e-1", "public-e2e-2"]);
  });

  // Regression: linking the same login twice listed every account twice.
  // The server now keeps the first connection and reports nothing added.
  test("says so when the bank is already connected", async ({ page }) => {
    await signUpAndOnboard(page);

    await page.route(
      "https://cdn.plaid.com/link/v2/stable/link-initialize.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: IFRAME_PLAID_SCRIPT,
        }),
    );
    await page.route("**/api/plaid/link-token", (route) =>
      route.fulfill({
        json: {
          linkToken: "link-sandbox-e2e-dup",
          expiration: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
      }),
    );
    await page.route("**/api/plaid/exchange", (route) =>
      route.fulfill({
        json: { itemId: "item-e2e-1", added: 0, alreadyConnected: 2 },
      }),
    );

    await page.goto("/finance");
    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    await page
      .getByRole("dialog", { name: "Bank Account Connections" })
      .getByRole("button", { name: /Connect a bank/ })
      .click();
    await page
      .frameLocator("#plaid-link-iframe-1")
      .getByRole("button", { name: "Continue" })
      .click({ timeout: 10_000 });

    await expect(
      page.getByText("Already connected", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("E2E Bank is already linked, so nothing was added.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText("Bank connected")).toHaveCount(0);
  });

  // Regression: "Investments or retirement" spilled out of its button, because
  // every button forced its label onto one line at a fixed height.
  test("a bank's sync problem is said in plain words", async ({ page }) => {
    await signUpAndOnboard(page);
    const signIn =
      "The bank is asking you to sign in again. Connect this bank again to keep it up to date.";
    const bankDown =
      "The bank is not answering right now. Press refresh later.";
    let problem = signIn;
    await page.route("**/api/plaid/items?*", (route) =>
      route.fulfill({
        json: [
          {
            id: "item-e2e-1",
            institutionId: "ins_e2e",
            institutionName: "E2E Bank",
            lastSyncedAt: null,
            syncError: problem,
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    );
    await page.route("**/api/plaid/sync/item-e2e-1", (route) => {
      problem = bankDown;
      return route.fulfill({ status: 500, json: { error: bankDown } });
    });

    const dialog = page.getByRole("dialog");
    const shown = dialog.getByTestId("bank-sync-problem");
    for (const width of [390, 320]) {
      problem = signIn;
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/finance");
      await page.getByRole("button", { name: /Manage Accounts/ }).click();
      await expect(shown).toHaveText(signIn);
      // All of it shows: wrapped onto more lines, never cut off.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      expect(
        await shown.evaluate((el) => el.scrollWidth - el.clientWidth),
        `the sentence is cut off at ${width}px`,
      ).toBeLessThanOrEqual(1);
      expect(
        await shown.evaluate((el) => getComputedStyle(el).textOverflow),
      ).not.toBe("ellipsis");
      // The dialog slides in: measure it once it has come to rest.
      await expect
        .poll(async () => (await dialog.boundingBox())!.x)
        .toBeGreaterThanOrEqual(0);
      const box = (await dialog.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);

      for (const name of ["Refresh E2E Bank", "Unlink E2E Bank"]) {
        const button = (await dialog
          .getByRole("button", { name })
          .boundingBox())!;
        expect(button.height, name).toBeGreaterThanOrEqual(44);
        expect(button.width, name).toBeGreaterThanOrEqual(44);
      }
    }

    // A refresh that fails says why, and the row follows.
    await dialog.getByRole("button", { name: "Refresh E2E Bank" }).click();
    await expect(page.getByText("Sync failed", { exact: true })).toBeVisible();
    await expect(shown).toHaveText(bankDown);
    await expect(page.getByText(/status code|[A-Z]{3,}_[A-Z]/)).toHaveCount(0);
  });

  // Regression: a bank that could not be connected showed the HTTP client's
  // own text ("Request failed with status code 400").
  test("a bank that cannot be connected says why in plain words", async ({
    page,
  }) => {
    await signUpAndOnboard(page);
    const me = await page.evaluate(() => ({
      token: localStorage.getItem("homebase-auth-token")!,
      familyId: JSON.parse(localStorage.getItem("homebase-family-data")!).state
        .familyId as string,
    }));

    // The server itself, with a link that was never real. Whatever stops it
    // here (no keys, a refused link, no network), the answer is one of the
    // plain sentences.
    const answer = await page.request.post("/api/plaid/exchange", {
      headers: { Authorization: `Bearer ${me.token}` },
      data: { familyId: me.familyId, publicToken: "public-e2e-not-real" },
    });
    expect(answer.status()).toBe(500);
    const { error } = (await answer.json()) as { error: string };
    expect(Object.values(LINK_PROBLEMS)).toContain(error);

    // And the screen shows the sentence it is given, then offers another try.
    await page.route("**/api/plaid/link-token", (route) =>
      route.fulfill({ status: 500, json: { error: LINK_PROBLEMS.bankDown } }),
    );
    await page.goto("/finance");
    await page.getByRole("button", { name: /Manage Accounts/ }).click();
    const dialog = page.getByRole("dialog", {
      name: "Bank Account Connections",
    });
    await dialog.getByRole("button", { name: /Connect a bank/ }).click();
    await expect(
      page.getByText("Could not start bank link", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(LINK_PROBLEMS.bankDown, { exact: true }),
    ).toBeVisible();
    await expect(dialog).toBeVisible();
  });

  test("button labels stay inside their buttons", async ({ page }) => {
    await signUpAndOnboard(page);
    // The close button's only text is for screen readers.
    const buttons = page
      .getByRole("dialog")
      .locator("button:not(:has(.sr-only))");

    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/finance");
      await page.getByRole("button", { name: /Manage Accounts/ }).click();
      const investments = page.getByRole("button", {
        name: "Investments or retirement",
      });
      await expect(investments).toBeVisible();
      expect(
        await labelsOutsideTheirControl(buttons),
        `labels at ${width}px`,
      ).toEqual([]);

      // A label twice as long wraps and the button grows taller.
      const before = (await investments.boundingBox())!.height;
      await investments.evaluate((button) =>
        button.append(" and every other account we hold elsewhere"),
      );
      expect(
        await labelsOutsideTheirControl(buttons),
        `long label at ${width}px`,
      ).toEqual([]);
      expect((await investments.boundingBox())!.height).toBeGreaterThan(before);
    }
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
