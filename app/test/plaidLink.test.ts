import {
  clearPendingPlaidLink,
  isPlaidOAuthReturn,
  readPendingPlaidLink,
  savePendingPlaidLink,
} from "@/lib/plaidLink";

const KEY = "homebase-plaid-pending-link";

describe("plaidLink pending-token storage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it("round-trips a link token with the server expiration", () => {
    const expiration = new Date(Date.now() + 60_000).toISOString();
    savePendingPlaidLink("link-sandbox-abc", "fam-1", expiration);

    expect(readPendingPlaidLink()).toEqual({
      linkToken: "link-sandbox-abc",
      familyId: "fam-1",
      expiresAt: Date.parse(expiration),
    });
  });

  it("falls back to a 30 minute lifetime when no expiration is given", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
    savePendingPlaidLink("link-sandbox-abc", "fam-1");

    vi.setSystemTime(new Date("2026-12-21T12:29:59Z"));
    expect(readPendingPlaidLink()?.linkToken).toBe("link-sandbox-abc");

    vi.setSystemTime(new Date("2026-12-21T12:30:00Z"));
    expect(readPendingPlaidLink()).toBeNull();
  });

  it("drops an expired token and removes it from storage", () => {
    savePendingPlaidLink(
      "link-sandbox-old",
      "fam-1",
      new Date(Date.now() - 1_000).toISOString(),
    );

    expect(readPendingPlaidLink()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("treats malformed or incomplete records as absent", () => {
    localStorage.setItem(KEY, "{not json");
    expect(readPendingPlaidLink()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();

    localStorage.setItem(
      KEY,
      JSON.stringify({ linkToken: "x", expiresAt: Date.now() + 60_000 }),
    );
    expect(readPendingPlaidLink()).toBeNull();
  });

  it("clears the pending token", () => {
    savePendingPlaidLink("link-sandbox-abc", "fam-1");
    clearPendingPlaidLink();
    expect(readPendingPlaidLink()).toBeNull();
  });
});

describe("isPlaidOAuthReturn", () => {
  it("detects Plaid's oauth_state_id param", () => {
    expect(isPlaidOAuthReturn("?oauth_state_id=abc")).toBe(true);
    expect(isPlaidOAuthReturn("?tab=budget&oauth_state_id=abc")).toBe(true);
  });

  it("ignores ordinary URLs", () => {
    expect(isPlaidOAuthReturn("")).toBe(false);
    expect(isPlaidOAuthReturn("?state=abc&code=123")).toBe(false);
  });
});
