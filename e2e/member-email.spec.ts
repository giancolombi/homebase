import { test, expect, type Browser, type Page } from "@playwright/test";
import { signUpAndOnboard, TEST_PASSWORD } from "./helpers";

// Maps to scenarios in specs/features/member-email.feature

const address = (who: string) =>
  `${who}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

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

const addMember = async (page: Page, me: Me, data: object) =>
  (
    (await (
      await page.request.post("/api/family/members", {
        headers: me.headers,
        data: { familyId: me.familyId, role: "adult", ...data },
      })
    ).json()) as { id: string }
  ).id;

const putEmail = (
  page: Page,
  me: Me | null,
  memberId: string,
  email: unknown,
) =>
  page.request.put(`/api/family/members/${memberId}/email`, {
    headers: me?.headers,
    data: { email },
  });

const row = (page: Page, name: string) =>
  page.getByTestId("adult-row").filter({ hasText: name });

/** Add an adult from Settings, with or without an email. */
async function addAdult(page: Page, name: string, email?: string) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Enter name").fill(name);
  await page.getByLabel(/Adult \(invite them after adding\)/).check();
  if (email) await page.getByPlaceholder("email@example.com").fill(email);
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes("/api/family/members") &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Add Member" }).last().click(),
  ]);
  await expect(row(page, name)).toBeVisible();
}

/** Set the email from the row's dialog and wait for the server to keep it. */
async function setEmail(page: Page, name: string, email: string) {
  await row(page, name)
    .getByRole("button", { name: /^(Add|Change) email for / })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill(email);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("/email") && r.request().method() === "PUT",
    ),
    dialog.getByRole("button", { name: "Save email" }).click(),
  ]);
  expect(response.ok()).toBe(true);
  await expect(dialog).toBeHidden();
}

/** Press "Send Invite" and take the link from the server's answer. */
async function sendInvite(page: Page, name: string) {
  const [sent] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/invite/send")),
    row(page, name).getByRole("button", { name: "Send Invite" }).click(),
  ]);
  expect(sent.ok()).toBe(true);
  const link = new URL(
    ((await sent.json()) as { inviteUrl: string }).inviteUrl,
  );
  await page.keyboard.press("Escape");
  return link;
}

/** Open an invite link on another device and join. */
async function join(browser: Browser, link: URL) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link.pathname + link.search);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Accept & Join Family" }).click();
  await expect(page).toHaveURL(/\/home/, { timeout: 15_000 });
  return { context, page };
}

test.describe("An adult's email, until they join", () => {
  test("an adult added without an email is given one, invited, and joins", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page, {
      name: "Sam Rivera",
      familyName: "The Riveras",
    });
    await addAdult(page, "Alex Rivera");

    const alex = row(page, "Alex Rivera");
    await expect(
      alex.getByRole("button", { name: "Add email for Alex Rivera" }),
    ).toBeVisible();
    await expect(alex.getByRole("button", { name: "Send Invite" })).toHaveCount(
      0,
    );

    const email = address("alex");
    await setEmail(page, "Alex Rivera", email);
    await expect(alex).toContainText(`Adult · ${email}`);
    await expect(
      alex.getByRole("button", { name: "Change email for Alex Rivera" }),
    ).toBeVisible();

    // Still so after a reload: the server kept it.
    await page.reload();
    await expect(alex).toContainText(`Adult · ${email}`);

    const link = await sendInvite(page, "Alex Rivera");
    const theirs = await join(browser, link);
    await theirs.page.goto("/settings");
    await expect(theirs.page.getByText(email).first()).toBeVisible();
    await theirs.context.close();
  });

  test("correcting the email stops the old invite link", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page, { name: "Sam Rivera" });
    const wrong = address("alxe");
    const right = address("alex");
    await addAdult(page, "Alex Rivera", wrong);
    const oldLink = await sendInvite(page, "Alex Rivera");
    const verify = (link: URL) =>
      page.request.get(`/api/invite/verify${link.search}`);
    expect((await verify(oldLink)).status()).toBe(200);

    await setEmail(page, "Alex Rivera", right);
    await expect(row(page, "Alex Rivera")).toContainText(`Adult · ${right}`);

    const stale = await verify(oldLink);
    expect(stale.status()).toBe(400);
    expect(((await stale.json()) as { error: string }).error).toBe(
      "This invite link is no longer valid",
    );

    const newLink = await sendInvite(page, "Alex Rivera");
    expect(newLink.search).not.toBe(oldLink.search);
    expect((await verify(newLink)).status()).toBe(200);
    const theirs = await join(browser, newLink);
    await theirs.page.goto("/settings");
    await expect(theirs.page.getByText(right).first()).toBeVisible();
    await theirs.context.close();
  });

  test("the email of someone who has joined is not changed here", async ({
    page,
    browser,
  }) => {
    await signUpAndOnboard(page, { name: "Sam Rivera" });
    const me = await session(page);
    const email = address("alex");
    await addAdult(page, "Alex Rivera", email);
    const link = await sendInvite(page, "Alex Rivera");
    const theirs = await join(browser, link);
    await theirs.context.close();

    await page.reload();
    const alex = row(page, "Alex Rivera");
    await expect(alex).toContainText("Joined");
    await expect(alex.getByRole("button", { name: /email for/ })).toHaveCount(
      0,
    );

    const members = (await (
      await page.request.get(`/api/family/members?familyId=${me.familyId}`, {
        headers: me.headers,
      })
    ).json()) as { id: string; email: string | null }[];
    const id = members.find((m) => m.email === email)!.id;
    const refused = await putEmail(page, me, id, address("other"));
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toContain(
      "already joined",
    );
  });

  test("the server's rules", async ({ page, browser }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const taken = address("alex");
    const alex = await addMember(page, me, { name: "Alex", email: taken });
    const robin = await addMember(page, me, { name: "Robin" });
    const child = await addMember(page, me, { name: "Kit", role: "child" });

    for (const bad of ["", "robin", "robin@", "a@b.com, c@d.com", 42])
      expect((await putEmail(page, me, robin, bad)).status(), `${bad}`).toBe(
        400,
      );
    // Someone else in the family already has it, whatever the capitals.
    expect(
      (await putEmail(page, me, robin, taken.toUpperCase())).status(),
    ).toBe(409);
    // Keeping your own address is not a clash.
    expect((await putEmail(page, me, alex, taken)).status()).toBe(200);
    expect((await putEmail(page, me, child, address("kit"))).status()).toBe(
      400,
    );
    expect((await putEmail(page, null, robin, address("r"))).status()).toBe(
      401,
    );
    expect(
      (
        await putEmail(
          page,
          me,
          "00000000-0000-4000-8000-000000000000",
          address("x"),
        )
      ).status(),
    ).toBe(404);

    const context = await browser.newContext();
    const other = await context.newPage();
    await signUpAndOnboard(other);
    const theirs = await session(other);
    expect((await putEmail(other, theirs, robin, address("r"))).status()).toBe(
      403,
    );
    await context.close();

    const saved = await putEmail(page, me, robin, `  ${address("robin")} `);
    expect(saved.status()).toBe(200);
    expect(((await saved.json()) as { email: string }).email).toMatch(
      /^robin-.*@example\.com$/,
    );
  });

  test("the row fits a phone", async ({ page }) => {
    await signUpAndOnboard(page);
    const me = await session(page);
    const name = "Alexandria Montgomery-Rivera";
    await addMember(page, me, {
      name,
      email: `alexandria.montgomery.rivera.${Date.now()}@example.com`,
    });

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/settings");
      await expect(row(page, name)).toBeVisible();
      // A wide font stands in for machines whose fonts run wider than ours.
      await page.addStyleTag({
        content: "*{font-family:Verdana,sans-serif !important}",
      });
      const sideways = await row(page, name).evaluate((el) => {
        const wide = (e: Element) => e.scrollWidth - e.clientWidth;
        const outside = el.getBoundingClientRect().right - window.innerWidth;
        return Math.max(
          outside,
          wide(el),
          ...Array.from(el.querySelectorAll("*")).map(wide),
        );
      });
      expect(
        sideways,
        `sideways overflow in the row at ${width}px`,
      ).toBeLessThanOrEqual(1);

      const button = await row(page, name)
        .getByRole("button", { name: `Change email for ${name}` })
        .boundingBox();
      expect(button!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
