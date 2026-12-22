import { test, expect, type Page } from "@playwright/test";
import { signUpAndOnboard, uniqueEmail, TEST_PASSWORD } from "./helpers";

// Maps to scenarios in specs/features/invites.feature.
//
// The join tests take the invite link from the "Send Invite" response, the
// same link the Settings dialog shows for copying, so they need no inbox.

/**
 * From Settings, add an adult with an email and press "Send Invite".
 * Returns the invite link as a path the test can open.
 */
async function addAdultAndInvite(
  page: Page,
  name: string,
  email: string,
): Promise<string> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Enter name").fill(name);
  await page.getByLabel(/Adult \(invite them after adding\)/).check();
  await page.getByPlaceholder("email@example.com").fill(email);
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/family/members") &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Add Member" }).last().click(),
  ]);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/invite/send")),
    page.getByRole("button", { name: "Send Invite" }).click(),
  ]);
  expect(response.ok()).toBe(true);
  const { inviteUrl } = (await response.json()) as { inviteUrl: string };
  const link = new URL(inviteUrl);
  return link.pathname + link.search;
}

test.describe("Joining a family from an invite", () => {
  test("a second adult joins from the invite link", async ({
    page,
    browser,
  }) => {
    const partnerEmail = uniqueEmail();
    await signUpAndOnboard(page, {
      name: "Olivia Owner",
      familyName: "Shared Family",
    });
    const invitePath = await addAdultAndInvite(
      page,
      "Sam Partner",
      partnerEmail,
    );

    // The sender is told the truth about the email and can copy the link.
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: /Invite sent|Email not sent/ }),
    ).toBeVisible();
    const shownLink = dialog.getByLabel("Invite link");
    await expect(shownLink).toBeVisible();
    expect((await shownLink.inputValue()).endsWith(invitePath)).toBe(true);
    await expect(
      dialog.getByRole("button", { name: "Copy link" }),
    ).toBeVisible();

    // The partner opens the link in their own browser and sets a password.
    const partnerContext = await browser.newContext();
    const partner = await partnerContext.newPage();
    await partner.goto(invitePath);
    await expect(
      partner.getByRole("heading", { name: "You're Invited!" }),
    ).toBeVisible();
    await expect(
      partner.getByText("Shared Family", { exact: true }),
    ).toBeVisible();
    await partner.getByLabel("Password").fill(TEST_PASSWORD);
    await partner.getByRole("button", { name: "Accept & Join Family" }).click();
    await expect(partner).toHaveURL(/\/calendar/, { timeout: 15_000 });

    // They are in the same family: they see the owner in Settings.
    await partner.goto("/settings");
    await expect(
      partner.getByText("Olivia Owner", { exact: true }).first(),
    ).toBeVisible();

    // The owner sees that they joined.
    await page.reload();
    await expect(page.getByText("Joined", { exact: true })).toBeVisible();

    // The link works once.
    const strangerContext = await browser.newContext();
    const stranger = await strangerContext.newPage();
    await stranger.goto(invitePath);
    await expect(
      stranger.getByRole("heading", { name: "Invite Not Valid" }),
    ).toBeVisible();
    await expect(stranger.getByText("Invite already accepted")).toBeVisible();

    await partnerContext.close();
    await strangerContext.close();
  });

  test("an invite opened while signed in as someone else offers to sign out", async ({
    page,
  }) => {
    const partnerEmail = uniqueEmail();
    const ownerEmail = await signUpAndOnboard(page, { name: "Olivia Owner" });
    const invitePath = await addAdultAndInvite(
      page,
      "Sam Partner",
      partnerEmail,
    );

    // Still signed in as the owner, in the same browser.
    await page.goto(invitePath);
    await expect(
      page.getByRole("heading", { name: "This invite is for someone else" }),
    ).toBeVisible();
    await expect(page.getByText(partnerEmail)).toBeVisible();
    await expect(page.getByText(ownerEmail)).toBeVisible();

    await page.getByRole("button", { name: "Sign out and continue" }).click();
    await expect(
      page.getByRole("heading", { name: "You're Invited!" }),
    ).toBeVisible();
    await expect(page.getByText("Create Your Account")).toBeVisible();
  });

  test("someone who set up a family alone can leave it and join", async ({
    page,
    browser,
  }) => {
    // The partner signed up on their own first and made their own family.
    const partnerContext = await browser.newContext();
    const partner = await partnerContext.newPage();
    const partnerEmail = await signUpAndOnboard(partner, {
      name: "Sam Solo",
      familyName: "Solo Family",
    });

    await signUpAndOnboard(page, {
      name: "Olivia Owner",
      familyName: "Shared Family",
    });
    const invitePath = await addAdultAndInvite(
      page,
      "Sam Partner",
      partnerEmail,
    );

    // Signed in already, so no password is asked for; the page says what
    // joining means for the family they made.
    await partner.goto(invitePath);
    await expect(partner.getByText(/You set up/)).toBeVisible();
    await expect(
      partner.getByText("Solo Family", { exact: true }),
    ).toBeVisible();
    await expect(partner.getByLabel("Password")).toHaveCount(0);
    await partner.getByRole("button", { name: "Switch Family & Join" }).click();
    await expect(partner).toHaveURL(/\/calendar/, { timeout: 15_000 });

    await partner.goto("/settings");
    await expect(
      partner.getByText("Olivia Owner", { exact: true }).first(),
    ).toBeVisible();

    await partnerContext.close();
  });
});

test.describe("Accept Invite page", () => {
  test("missing token shows the Invite Not Valid state", async ({ page }) => {
    await page.goto("/accept-invite");
    await expect(
      page.getByRole("heading", { name: "Invite Not Valid" }),
    ).toBeVisible();
    await expect(page.getByText("No invite token provided")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Go to Homebase" }),
    ).toBeVisible();
  });

  test("invalid token surfaces the API error", async ({ page }) => {
    await page.goto("/accept-invite?token=not-a-real-jwt");
    // Loader shows briefly, then the error card.
    await expect(
      page.getByRole("heading", { name: "Invite Not Valid" }),
    ).toBeVisible({ timeout: 10_000 });
    // The exact error text comes from the API ("Invalid invite token" or
    // similar) — we just assert it's not the success card.
    await expect(page.getByText("You're Invited!")).toHaveCount(0);
  });

  test('"Go to Homebase" navigates back to the landing page', async ({
    page,
  }) => {
    await page.goto("/accept-invite");
    await page.getByRole("button", { name: "Go to Homebase" }).click();
    // Landing page lives at /, the AcceptInvitePage is gone.
    await expect(page).toHaveURL(/\/$|\/auth/);
    await expect(
      page.getByRole("heading", { name: "Invite Not Valid" }),
    ).toHaveCount(0);
  });
});
