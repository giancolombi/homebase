import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { format } from "date-fns";
import { signUpAndOnboard } from "./helpers";

// Maps to scenarios in specs/features/external-calendar-sync.feature.
//
// Most of that file needs a real provider (Google or Microsoft sign-in, an
// iCloud app password) and has no Playwright test. The phone's calendar is
// the exception: the phone pushes it to our own API, so it runs here.

interface ApiResult {
  status: number;
  body: any;
}

/** Call our API as the signed-in user. */
async function api(
  page: Page,
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
): Promise<ApiResult> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const token = localStorage.getItem("homebase-auth-token");
      const familyId = JSON.parse(
        localStorage.getItem("homebase-family-data") ?? "{}",
      ).state?.familyId;
      const res = await fetch(path.replace(":familyId", familyId), {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: body ? JSON.stringify({ ...body, familyId }) : undefined,
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { method, path, body },
  );
}

test.describe("External calendar sync", () => {
  // Regression: a phone calendar has no token on the server, only a
  // placeholder. The web app asks the server to sync every connection on
  // load, and the server tried to decrypt the placeholder: a 500 and a
  // "Malformed ciphertext" error on every page load.
  test("syncing a phone calendar from the web does nothing, without an error", async ({
    page,
  }) => {
    await signUpAndOnboard(page);

    const pushed = await api(page, "POST", "/api/calendar/eventkit/sync", {
      events: [
        {
          externalId: "e2e-device-1",
          title: "Dentist",
          date: format(new Date(), "yyyy-MM-dd"),
          startTime: "09:00",
          endTime: "10:00",
        },
      ],
    });
    expect(pushed.status).toBe(200);
    const connectionId = pushed.body.connectionId as string;

    const synced = await api(
      page,
      "POST",
      `/api/calendar/sync/${connectionId}`,
    );
    expect(synced.status).toBe(200);
    expect(synced.body).toEqual({ syncedCount: 0 });

    const connections = await api(
      page,
      "GET",
      "/api/calendar/connections?familyId=:familyId",
    );
    const device = connections.body.find(
      (c: { id: string }) => c.id === connectionId,
    );
    expect(device.connected).toBe(true);
    expect(device.syncError ?? null).toBeNull();
  });
});
