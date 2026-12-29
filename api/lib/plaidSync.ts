// Pulling a linked login's transactions from Plaid, safely.
//
// In the first seconds after a link Plaid is still loading the login's
// history and sends several webhooks. Pulls that overlap, or a pull that is
// mid-way when the history changes, fail: Plaid answers "data changed
// mid-page" or its per-login rate limit, and the bank is left showing a sync
// problem with nothing loaded. So: one pull per login at a time, and a pull
// that is told the data changed starts again from where it began.

/** One page of Plaid's /transactions/sync. */
export interface SyncPage<T, R> {
  added: T[];
  modified: T[];
  removed: R[];
  has_more: boolean;
  next_cursor: string;
}

export interface Pulled<T, R> {
  added: T[];
  modified: T[];
  removed: R[];
  cursor: string | null;
}

/** Plaid's code for "the data changed while you were paging through it". */
export const MUTATION = "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";

/** How many times a pull starts again before it gives up. */
export const MAX_RESTARTS = 5;

/** The most Plaid gives per page; its default is 100. */
export const PAGE_SIZE = 500;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The code Plaid gave for a failed call, if it gave one. */
export function plaidErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const data = (err as { response?: { data?: unknown } }).response?.data;
  if (!data || typeof data !== "object") return null;
  const code = (data as { error_code?: unknown }).error_code;
  return typeof code === "string" ? code : null;
}

/** The kind of failure Plaid gave, if it gave one. */
function plaidErrorType(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const data = (err as { response?: { data?: unknown } }).response?.data;
  if (!data || typeof data !== "object") return null;
  const type = (data as { error_type?: unknown }).error_type;
  return typeof type === "string" ? type : null;
}

/** Plaid's codes for "the person has to sign in at the bank again". */
const SIGN_IN_AGAIN = new Set([
  "ITEM_LOGIN_REQUIRED",
  "INVALID_CREDENTIALS",
  "INVALID_MFA",
  "ITEM_LOCKED",
  "USER_SETUP_REQUIRED",
  "INSUFFICIENT_CREDENTIALS",
  "PASSWORD_RESET_REQUIRED",
  "ACCESS_NOT_GRANTED",
]);

export const SYNC_PROBLEMS = {
  signIn:
    "The bank is asking you to sign in again. Connect this bank again to keep it up to date.",
  loading:
    "The bank's history is still loading. Press refresh in a few minutes.",
  bankDown: "The bank is not answering right now. Press refresh later.",
  unreachable: "The bank service could not be reached. Press refresh later.",
  other: "This bank could not be updated. Press refresh later.",
};

/**
 * Why a pull failed, as a sentence for the family: what happened and what to
 * do. Plaid's own wording and codes go to the log, not to the screen.
 */
export function syncProblem(err: unknown): string {
  const code = plaidErrorCode(err);
  const type = plaidErrorType(err);
  if (code && SIGN_IN_AGAIN.has(code)) return SYNC_PROBLEMS.signIn;
  if (
    code === MUTATION ||
    code === "PRODUCT_NOT_READY" ||
    type === "RATE_LIMIT_EXCEEDED" ||
    (code !== null && code.includes("RATE_LIMIT"))
  )
    return SYNC_PROBLEMS.loading;
  if (
    type === "INSTITUTION_ERROR" ||
    (code?.startsWith("INSTITUTION_") ?? false)
  )
    return SYNC_PROBLEMS.bankDown;
  const answered =
    !!err &&
    typeof err === "object" &&
    !!(err as { response?: unknown }).response;
  const isRequest =
    !!err && typeof err === "object" && "isAxiosError" in (err as object);
  if (type === "API_ERROR" || (isRequest && !answered))
    return SYNC_PROBLEMS.unreachable;
  return SYNC_PROBLEMS.other;
}

/** Thrown when this server holds no usable Plaid keys. */
export class PlaidNotSetUp extends Error {}

/** Plaid's codes for "our own keys or account are not right". */
const NOT_SET_UP = new Set([
  "INVALID_API_KEYS",
  "UNAUTHORIZED_ENVIRONMENT",
  "UNAUTHORIZED_ROUTE_ACCESS",
  "INVALID_PRODUCT",
]);

/** Plaid's codes for "the link was open too long, or was used already". */
const RAN_OUT = new Set(["INVALID_PUBLIC_TOKEN", "INVALID_LINK_TOKEN"]);

export const LINK_PROBLEMS = {
  notSetUp: "Connecting banks is not set up on this Homebase yet.",
  ranOut:
    "That took too long and the connection ran out. Start connecting the bank again.",
  busy: "Too many tries in a short time. Wait a few minutes, then try again.",
  bankDown: "The bank is not answering right now. Try again later.",
  unreachable: "The bank service could not be reached. Try again later.",
  other: "The bank could not be connected. Try again later.",
};

/**
 * Why connecting a bank failed, as a sentence for the family: what happened
 * and what to do. Plaid's own wording and codes go to the log, not to the
 * screen.
 */
export function linkProblem(err: unknown): string {
  if (err instanceof PlaidNotSetUp) return LINK_PROBLEMS.notSetUp;
  const code = plaidErrorCode(err);
  const type = plaidErrorType(err);
  if (code && NOT_SET_UP.has(code)) return LINK_PROBLEMS.notSetUp;
  if (code && RAN_OUT.has(code)) return LINK_PROBLEMS.ranOut;
  if (
    type === "RATE_LIMIT_EXCEEDED" ||
    (code !== null && code.includes("RATE_LIMIT"))
  )
    return LINK_PROBLEMS.busy;
  if (
    type === "INSTITUTION_ERROR" ||
    (code?.startsWith("INSTITUTION_") ?? false)
  )
    return LINK_PROBLEMS.bankDown;
  const answered =
    !!err &&
    typeof err === "object" &&
    !!(err as { response?: unknown }).response;
  const isRequest =
    !!err && typeof err === "object" && "isAxiosError" in (err as object);
  if (type === "API_ERROR" || (isRequest && !answered))
    return LINK_PROBLEMS.unreachable;
  return LINK_PROBLEMS.other;
}

/**
 * What is safe to write to the log about a failed Plaid call.
 *
 * The error object carries the request it was for, and that request holds
 * the Plaid secret (a header) and the login's access token (the body).
 * Printing the object prints both. This keeps only Plaid's own answer, or,
 * when there was no answer, what went wrong.
 */
export function safePlaidError(err: unknown): unknown {
  if (!err || typeof err !== "object") return err;
  const e = err as {
    response?: { data?: unknown; status?: unknown };
    isAxiosError?: unknown;
    config?: unknown;
    request?: unknown;
    message?: unknown;
    code?: unknown;
  };
  if (e.response && typeof e.response === "object" && "data" in e.response) {
    return e.response.data;
  }
  if (e.isAxiosError || e.config || e.request) {
    return { message: e.message, code: e.code };
  }
  return err;
}

/**
 * Walk the pages from `start` until there are no more.
 *
 * If Plaid says the data changed mid-walk, what was gathered is thrown away
 * and the walk starts again from `start`, after a short pause, as Plaid's
 * documentation says to. Any other error is thrown at once.
 */
export async function pullAll<T, R>(
  fetchPage: (cursor: string | null) => Promise<SyncPage<T, R>>,
  start: string | null,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<Pulled<T, R>> {
  for (let restarts = 0; ; restarts++) {
    const pulled: Pulled<T, R> = {
      added: [],
      modified: [],
      removed: [],
      cursor: start,
    };
    try {
      let more = true;
      while (more) {
        const page = await fetchPage(pulled.cursor);
        pulled.added.push(...page.added);
        pulled.modified.push(...page.modified);
        pulled.removed.push(...page.removed);
        pulled.cursor = page.next_cursor;
        more = page.has_more;
      }
      return pulled;
    } catch (err) {
      if (plaidErrorCode(err) !== MUTATION || restarts >= MAX_RESTARTS) {
        throw err;
      }
      await pause(1000 * (restarts + 1));
    }
  }
}

/**
 * Run one job at a time per key.
 *
 * A call that arrives while a job is running waits for it and then runs.
 * Calls that arrive while one is already waiting share that waiting run, so
 * a burst of webhooks becomes one more pull, not one each. The waiting run
 * starts after the burst, so it sees whatever the burst was about.
 */
export function oneAtATime<T>() {
  const running = new Map<string, Promise<T>>();
  const waiting = new Map<string, Promise<T>>();

  const start = (key: string, job: () => Promise<T>): Promise<T> => {
    const run: Promise<T> = Promise.resolve()
      .then(job)
      .finally(() => {
        if (running.get(key) === run) running.delete(key);
      });
    running.set(key, run);
    return run;
  };

  return (key: string, job: () => Promise<T>): Promise<T> => {
    const queued = waiting.get(key);
    if (queued) return queued;
    const current = running.get(key);
    if (!current) return start(key, job);
    const next = current
      .catch(() => undefined)
      .then(() => {
        waiting.delete(key);
        return start(key, job);
      });
    waiting.set(key, next);
    return next;
  };
}
