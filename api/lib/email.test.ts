import { describe, it, expect, vi } from "vitest";

const sendMock = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

import { escapeHtml, reminderHtml, sendInviteEmail } from "./email.js";

describe("escapeHtml", () => {
  it("escapes HTML metacharacters", () => {
    expect(escapeHtml(`<img src=x onerror="alert(1)">`)).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );
  });

  it("escapes ampersands and quotes", () => {
    expect(escapeHtml(`Tom & Jerry's "Family"`)).toBe(
      "Tom &amp; Jerry&#39;s &quot;Family&quot;",
    );
  });

  it("leaves plain names untouched", () => {
    expect(escapeHtml("Gian Colombi")).toBe("Gian Colombi");
  });
});

describe("sendInviteEmail", () => {
  const invite = {
    to: "sam@example.com",
    inviterName: "Olivia",
    familyName: "Shared Family",
    inviteUrl: "https://example.com/accept-invite?token=abc",
  };

  it("reports sent: false when the provider rejects the email", async () => {
    process.env.RESEND_API_KEY = "test-key";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMock.mockResolvedValueOnce({
      data: null,
      error: { name: "validation_error", message: "domain is not verified" },
    });

    await expect(sendInviteEmail(invite)).resolves.toEqual({ sent: false });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("reports sent: true when the provider accepts the email", async () => {
    process.env.RESEND_API_KEY = "test-key";
    sendMock.mockResolvedValueOnce({ data: { id: "email-1" }, error: null });

    await expect(sendInviteEmail(invite)).resolves.toEqual({ sent: true });
  });
});

describe("reminderHtml", () => {
  const html = reminderHtml({
    subject: "Time for the weekly sync",
    line: "About 15 minutes. <b>Ready</b>.",
    button: "Open the weekly sync",
    url: "https://example.test/sync?a=1&b=2",
    settingsUrl: "https://example.test/settings",
  });

  it("says what it is time for and links to the page and to Settings", () => {
    expect(html).toContain("Time for the weekly sync");
    expect(html).toContain('href="https://example.test/sync?a=1&amp;b=2"');
    expect(html).toContain("Open the weekly sync");
    expect(html).toContain('href="https://example.test/settings"');
    expect(html).toContain("You turned this reminder on in Homebase.");
  });

  it("writes its text as text, never as markup", () => {
    expect(html).toContain("&lt;b&gt;Ready&lt;/b&gt;");
    expect(html).not.toContain("<b>Ready</b>");
  });
});
