import { describe, expect, it } from "vitest";

import {
  MAX_RESTARTS,
  MUTATION,
  oneAtATime,
  plaidErrorCode,
  pullAll,
  safePlaidError,
  type SyncPage,
} from "./plaidSync";

type Page = SyncPage<string, string>;

const page = (added: string[], next: string, more: boolean): Page => ({
  added,
  modified: [],
  removed: [],
  has_more: more,
  next_cursor: next,
});

/** An error shaped like the ones the Plaid client throws. */
const plaidError = (code: string) =>
  Object.assign(new Error("Request failed with status code 400"), {
    isAxiosError: true,
    config: {
      headers: { "PLAID-SECRET": "secret-value" },
      data: '{"access_token":"access-token-value"}',
    },
    response: { status: 400, data: { error_code: code, request_id: "r1" } },
  });

const noPause = async () => {};

describe("pullAll", () => {
  it("walks the pages and keeps the last cursor", async () => {
    const asked: (string | null)[] = [];
    const pages: Record<string, Page> = {
      start: page(["a", "b"], "c1", true),
      c1: page(["c"], "c2", true),
      c2: page([], "c3", false),
    };
    const pulled = await pullAll(async (cursor) => {
      asked.push(cursor);
      return pages[cursor ?? "start"];
    }, null);
    expect(asked).toEqual([null, "c1", "c2"]);
    expect(pulled.added).toEqual(["a", "b", "c"]);
    expect(pulled.cursor).toBe("c3");
  });

  it("starts again from where it began when the data changes mid-walk", async () => {
    const asked: (string | null)[] = [];
    const pauses: number[] = [];
    let failed = false;
    const pulled = await pullAll(
      async (cursor) => {
        asked.push(cursor);
        if (cursor === "saved") return page(["old-1"], "p2", true);
        if (!failed) {
          failed = true;
          throw plaidError(MUTATION);
        }
        return page(["new-2"], "p3", false);
      },
      "saved",
      async (ms) => {
        pauses.push(ms);
      },
    );
    // The first walk's page is thrown away, not counted twice.
    expect(asked).toEqual(["saved", "p2", "saved", "p2"]);
    expect(pulled.added).toEqual(["old-1", "new-2"]);
    expect(pulled.cursor).toBe("p3");
    expect(pauses).toEqual([1000]);
  });

  it("gives up after a few restarts", async () => {
    let calls = 0;
    await expect(
      pullAll(
        async () => {
          calls++;
          throw plaidError(MUTATION);
        },
        null,
        noPause,
      ),
    ).rejects.toThrow("status code 400");
    expect(calls).toBe(MAX_RESTARTS + 1);
  });

  it("does not start again for any other error", async () => {
    let calls = 0;
    await expect(
      pullAll(
        async () => {
          calls++;
          throw plaidError("ITEM_LOGIN_REQUIRED");
        },
        null,
        noPause,
      ),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });
});

describe("oneAtATime", () => {
  /** A job that records when it starts and ends, and ends when told to. */
  function jobs() {
    const log: string[] = [];
    const release: Record<string, () => void> = {};
    const job = (name: string) => async () => {
      log.push(`start ${name}`);
      await new Promise<void>((done) => (release[name] = done));
      log.push(`end ${name}`);
      return name;
    };
    return { log, release, job };
  }
  const tick = () => new Promise((done) => setTimeout(done, 0));

  it("never runs two jobs for the same key at once", async () => {
    const { log, release, job } = jobs();
    const run = oneAtATime<string>();
    const first = run("bank-a", job("first"));
    const second = run("bank-a", job("second"));
    await tick();
    expect(log).toEqual(["start first"]);
    release.first();
    await first;
    await tick();
    expect(log).toEqual(["start first", "end first", "start second"]);
    release.second();
    expect(await second).toBe("second");
  });

  it("turns a burst into one more run, not one each", async () => {
    const { log, release, job } = jobs();
    const run = oneAtATime<string>();
    const first = run("bank-a", job("first"));
    const burst = [
      run("bank-a", job("second")),
      run("bank-a", job("third")),
      run("bank-a", job("fourth")),
    ];
    await tick();
    release.first();
    await first;
    await tick();
    release.second();
    expect(await Promise.all(burst)).toEqual(["second", "second", "second"]);
    expect(log.filter((l) => l.startsWith("start"))).toEqual([
      "start first",
      "start second",
    ]);
  });

  it("lets different keys run side by side", async () => {
    const { log, release, job } = jobs();
    const run = oneAtATime<string>();
    const a = run("bank-a", job("a"));
    const b = run("bank-b", job("b"));
    await tick();
    expect(log).toEqual(["start a", "start b"]);
    release.a();
    release.b();
    await Promise.all([a, b]);
  });

  it("runs the next job after one fails, and again once all is quiet", async () => {
    const run = oneAtATime<string>();
    const failing = run("bank-a", async () => {
      throw new Error("first failed");
    });
    const next = run("bank-a", async () => "second");
    await expect(failing).rejects.toThrow("first failed");
    expect(await next).toBe("second");
    expect(await run("bank-a", async () => "third")).toBe("third");
  });
});

describe("what goes in the log", () => {
  it("is Plaid's answer, without the request that holds the secrets", () => {
    const safe = safePlaidError(plaidError(MUTATION));
    expect(safe).toEqual({ error_code: MUTATION, request_id: "r1" });
  });

  it("is only what went wrong when Plaid never answered", () => {
    const err = Object.assign(new Error("timeout of 30000ms exceeded"), {
      isAxiosError: true,
      code: "ECONNABORTED",
      config: {
        headers: { "PLAID-SECRET": "secret-value" },
        data: '{"access_token":"access-token-value"}',
      },
    });
    const safe = safePlaidError(err);
    expect(safe).toEqual({
      message: "timeout of 30000ms exceeded",
      code: "ECONNABORTED",
    });
    expect(JSON.stringify(safe)).not.toContain("secret-value");
    expect(JSON.stringify(safe)).not.toContain("access-token-value");
  });

  it("leaves other errors as they are", () => {
    const err = new Error("relation does not exist");
    expect(safePlaidError(err)).toBe(err);
    expect(safePlaidError("text")).toBe("text");
  });

  it("reads Plaid's code when there is one", () => {
    expect(plaidErrorCode(plaidError("RATE_LIMIT"))).toBe("RATE_LIMIT");
    expect(plaidErrorCode(new Error("x"))).toBeNull();
    expect(plaidErrorCode(null)).toBeNull();
  });
});
