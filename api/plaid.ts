import { Router, type Response } from "express";
import {
  Configuration,
  PlaidApi,
  PlaidEnvironments,
  CountryCode,
  type Transaction as PlaidTransaction,
  type RemovedTransaction,
} from "plaid";
import { requireAuth, type AuthRequest } from "./auth.js";
import { monthKey, monthlyBalancesUpsertSql } from "./lib/monthlyBalances.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { encrypt, decrypt } from "./lib/encryption.js";
import {
  hasLiabilityAccounts,
  hasTransactionAccounts,
  isLinkKind,
  liabilityDetails,
  linkProductsFor,
  splitAlreadyConnected,
} from "./lib/plaidProducts.js";
import {
  linkProblem,
  oneAtATime,
  PAGE_SIZE,
  PlaidNotSetUp,
  pullAll,
  safePlaidError,
  syncProblem,
} from "./lib/plaidSync.js";

// Two years of history so the money dashboard can compare a period with the
// same period last year. Plaid's default is 90 days, and the depth is fixed
// when transactions are first pulled for a login.
const TRANSACTION_DAYS = 730;

// How long linking a bank waits for its first pull before it answers. The
// app gives a request 15 seconds; a long history keeps loading after that.
const FIRST_PULL_WAIT_MS = 8_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// What is safe to log about a failed Plaid call: Plaid's own answer, never
// the request, which holds the Plaid secret and the login's access token.
const plaidErrorPayload = safePlaidError;

// ---------------------------------------------------------------------------
// Plaid client. Configured once from env. In production, PLAID_ENV must be
// `production`. We intentionally throw at route-time (not module load) so the
// API server still boots for unrelated routes when Plaid isn't configured.
// ---------------------------------------------------------------------------

function getClient(): PlaidApi {
  const clientId = process.env.PLAID_CLIENT_ID;
  const secret = process.env.PLAID_SECRET;
  const envName = (process.env.PLAID_ENV ??
    "sandbox") as keyof typeof PlaidEnvironments;

  if (!clientId || !secret) {
    throw new PlaidNotSetUp(
      "Plaid is not configured. Set PLAID_CLIENT_ID and PLAID_SECRET.",
    );
  }
  if (!(envName in PlaidEnvironments)) {
    throw new PlaidNotSetUp(
      `Invalid PLAID_ENV "${envName}". Must be sandbox, development, or production.`,
    );
  }

  const config = new Configuration({
    basePath: PlaidEnvironments[envName],
    baseOptions: {
      headers: {
        "PLAID-CLIENT-ID": clientId,
        "PLAID-SECRET": secret,
        "Plaid-Version": "2020-09-14",
      },
    },
  });
  return new PlaidApi(config);
}

const router = Router();

// ---------------------------------------------------------------------------
// POST /api/plaid/link-token
//
// Returns a short-lived link_token that the frontend uses to bootstrap
// Plaid Link. Scoped to the authenticated user's family.
// ---------------------------------------------------------------------------

router.post(
  "/link-token",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const familyId = await resolveFamilyId(req, res);
    if (!familyId) return;
    // What is being connected: a bank or card (default), an investment or
    // retirement account, or a mortgage or loan. See lib/plaidProducts.ts.
    const kind = (req.body as { kind?: unknown }).kind ?? "bank";
    if (!isLinkKind(kind)) {
      res
        .status(400)
        .json({ error: "kind must be bank, investments or loans" });
      return;
    }
    try {
      const client = getClient();
      const redirectUri = process.env.PLAID_REDIRECT_URI || undefined;
      const webhook = process.env.PLAID_WEBHOOK_URL || undefined;
      const { products, additional_consented_products } = linkProductsFor(kind);
      const request = {
        user: { client_user_id: req.user!.id },
        client_name: "Homebase",
        products,
        ...(kind === "bank"
          ? { transactions: { days_requested: TRANSACTION_DAYS } }
          : {}),
        country_codes: [CountryCode.Us],
        language: "en",
        ...(redirectUri ? { redirect_uri: redirectUri } : {}),
        ...(webhook ? { webhook } : {}),
      };
      const resp = await client
        .linkTokenCreate({ ...request, additional_consented_products })
        .catch((err) => {
          // Plaid refuses the whole request if our account isn't approved
          // for one of the extra products. The link itself only needs the
          // first one, so ask again without the extras.
          console.warn(
            "Plaid link-token: retrying without extra consent:",
            plaidErrorPayload(err),
          );
          return client.linkTokenCreate(request);
        });
      res.json({
        linkToken: resp.data.link_token,
        expiration: resp.data.expiration,
      });
    } catch (err) {
      console.error("Plaid link-token error:", plaidErrorPayload(err));
      res.status(500).json({ error: linkProblem(err) });
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/plaid/exchange
//
// Body: { familyId, publicToken, institution: { institution_id, name } }
// Exchanges the Link public_token for an access_token, stores the item,
// fetches all accounts, and creates matching bank_accounts rows. Kicks off
// the first transactions sync synchronously so the UI has data immediately.
// ---------------------------------------------------------------------------

interface ExchangeBody {
  familyId: string;
  publicToken: string;
  institution?: { institution_id?: string; name?: string };
}

interface ExistingAccountRow {
  mask: string | null;
  type: string | null;
  subtype: string | null;
  plaid_item_id: string;
}

// Accounts this family already has at one institution, through working
// connections other than the one being saved.
const EXISTING_ACCOUNTS_SQL = `
  SELECT a.mask, a.account_type AS type, a.account_subtype AS subtype,
         a.plaid_item_id
    FROM bank_accounts a
    JOIN plaid_items i ON i.id = a.plaid_item_id
   WHERE a.family_id = $1
     AND i.institution_id = $2
     AND i.plaid_item_id <> $3
     AND i.sync_error IS NULL`;

router.post(
  "/exchange",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const familyId = await resolveFamilyId(req, res);
    if (!familyId) return;
    const body = req.body as ExchangeBody;
    if (!body.publicToken) {
      res.status(400).json({ error: "publicToken is required" });
      return;
    }

    let client: PlaidApi;
    try {
      client = getClient();
    } catch (err) {
      console.error("Plaid exchange error:", plaidErrorPayload(err));
      res.status(500).json({ error: linkProblem(err) });
      return;
    }
    const db = await pool.connect();
    try {
      const exchange = await client.itemPublicTokenExchange({
        public_token: body.publicToken,
      });
      const accessToken = exchange.data.access_token;
      const itemId = exchange.data.item_id;

      const accountsResp = await client.accountsGet({
        access_token: accessToken,
      });
      const institutionId =
        body.institution?.institution_id ??
        accountsResp.data.item.institution_id ??
        null;

      // The same login connected twice would list and count every account
      // twice. Accounts under a connection that is failing are not
      // compared, so a broken login can still be replaced by linking again.
      const existing = institutionId
        ? await db.query(EXISTING_ACCOUNTS_SQL, [
            familyId,
            institutionId,
            itemId,
          ])
        : { rows: [] };
      const { fresh, matched } = splitAlreadyConnected(
        accountsResp.data.accounts,
        existing.rows as ExistingAccountRow[],
      );
      if (fresh.length === 0 && matched.length > 0) {
        // Nothing new: drop the extra connection at Plaid and keep the
        // one already here.
        try {
          await client.itemRemove({ access_token: accessToken });
        } catch (err) {
          console.warn(
            "Plaid itemRemove for a duplicate link failed:",
            plaidErrorPayload(err),
          );
        }
        res.status(200).json({
          itemId: matched[0].plaid_item_id,
          added: 0,
          alreadyConnected: matched.length,
        });
        return;
      }

      await db.query("BEGIN");

      const itemRow = await db.query(
        `INSERT INTO plaid_items
         (family_id, plaid_item_id, access_token_encrypted, institution_id, institution_name)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (plaid_item_id) DO UPDATE
         SET access_token_encrypted = EXCLUDED.access_token_encrypted,
             institution_id = EXCLUDED.institution_id,
             institution_name = EXCLUDED.institution_name,
             updated_at = now()
       RETURNING id`,
        [
          familyId,
          itemId,
          encrypt(accessToken),
          institutionId,
          body.institution?.name ?? null,
        ],
      );
      const plaidItemDbId = itemRow.rows[0].id as string;

      const institutionName =
        body.institution?.name ?? institutionId ?? "Linked account";

      for (const acct of fresh) {
        const balance = acct.balances.current ?? acct.balances.available ?? 0;
        await db.query(
          `INSERT INTO bank_accounts
           (family_id, name, institution, balance, is_featured,
            monthly_balances, plaid_item_id, plaid_account_id,
            iso_currency_code, mask, account_type, account_subtype,
            last_plaid_sync_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
         ON CONFLICT (plaid_account_id) DO UPDATE
           SET name = EXCLUDED.name,
               institution = EXCLUDED.institution,
               balance = EXCLUDED.balance,
               iso_currency_code = EXCLUDED.iso_currency_code,
               mask = EXCLUDED.mask,
               account_type = EXCLUDED.account_type,
               account_subtype = EXCLUDED.account_subtype,
               last_plaid_sync_at = now(),
               updated_at = now()`,
          [
            familyId,
            acct.name,
            institutionName,
            balance,
            false,
            JSON.stringify([{ month: monthKey(), balance }]),
            plaidItemDbId,
            acct.account_id,
            acct.balances.iso_currency_code ?? null,
            acct.mask ?? null,
            acct.type ?? null,
            acct.subtype ?? null,
          ],
        );
      }

      await db.query("COMMIT");

      // Kick off the first pull. It is waited for only a few seconds, so the
      // client sees data on its next list call when the history is short; a
      // long history keeps loading after the link is confirmed. A failure
      // doesn't invalidate the link itself.
      const firstPull = syncItemTransactions(plaidItemDbId).catch((err) => {
        console.warn(
          "Initial Plaid transaction sync failed:",
          plaidErrorPayload(err),
        );
      });
      await Promise.race([firstPull, pause(FIRST_PULL_WAIT_MS)]);

      res.status(201).json({
        itemId: plaidItemDbId,
        added: fresh.length,
        alreadyConnected: matched.length,
      });
    } catch (err) {
      await db.query("ROLLBACK").catch(() => {});
      console.error("Plaid exchange error:", plaidErrorPayload(err));
      res.status(500).json({ error: linkProblem(err) });
    } finally {
      db.release();
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/plaid/sync/:itemId
//
// Incrementally syncs transactions for one linked item using the stored
// transactions_cursor. Also refreshes account balances.
// ---------------------------------------------------------------------------

router.post(
  "/sync/:itemId",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const familyId = await resolveFamilyId(req, res);
    if (!familyId) return;
    const plaidItemDbId = (req.params as { itemId: string }).itemId;

    // Verify item belongs to this family
    const ownership = await pool.query(
      `SELECT 1 FROM plaid_items WHERE id = $1 AND family_id = $2`,
      [plaidItemDbId, familyId],
    );
    if (ownership.rows.length === 0) {
      res.status(404).json({ error: "Item not found" });
      return;
    }

    try {
      const counts = await syncItemTransactions(plaidItemDbId);
      res.json(counts);
    } catch (err) {
      console.error("Plaid sync error:", plaidErrorPayload(err));
      res.status(500).json({ error: syncProblem(err) });
    }
  },
);

// ---------------------------------------------------------------------------
// DELETE /api/plaid/items/:itemId
//
// Revokes the Plaid access token and deletes the local item + its accounts
// (and thereby its transactions, via ON DELETE CASCADE).
// ---------------------------------------------------------------------------

router.delete(
  "/items/:itemId",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const familyId = await resolveFamilyId(req, res);
    if (!familyId) return;
    const plaidItemDbId = (req.params as { itemId: string }).itemId;

    try {
      const row = await pool.query(
        `SELECT access_token_encrypted FROM plaid_items
       WHERE id = $1 AND family_id = $2`,
        [plaidItemDbId, familyId],
      );
      if (row.rows.length === 0) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      try {
        const client = getClient();
        await client.itemRemove({
          access_token: decrypt(row.rows[0].access_token_encrypted),
        });
      } catch (err) {
        console.warn(
          "Plaid itemRemove failed (continuing with local delete):",
          plaidErrorPayload(err),
        );
      }

      await pool.query(`DELETE FROM plaid_items WHERE id = $1`, [
        plaidItemDbId,
      ]);
      res.json({ ok: true });
    } catch (err) {
      console.error("Plaid item delete error:", plaidErrorPayload(err));
      res.status(500).json({ error: "Failed to remove item" });
    }
  },
);

// ---------------------------------------------------------------------------
// POST /api/plaid/webhook
//
// Plaid posts here when new transactions are available. We trigger a sync
// for the affected item. This endpoint does NOT require user auth — Plaid
// authenticates by webhook signature (not yet verified; see TODO).
// ---------------------------------------------------------------------------

// Plaid's "new data is ready" notices, by product.
const SYNC_WEBHOOKS: Record<string, string[] | undefined> = {
  TRANSACTIONS: [
    "SYNC_UPDATES_AVAILABLE",
    "INITIAL_UPDATE",
    "HISTORICAL_UPDATE",
    "DEFAULT_UPDATE",
  ],
  HOLDINGS: ["DEFAULT_UPDATE"],
  LIABILITIES: ["DEFAULT_UPDATE"],
};

router.post("/webhook", async (req, res) => {
  const { webhook_type, webhook_code, item_id } = req.body ?? {};
  res.status(200).json({ acknowledged: true });
  if (!item_id || !SYNC_WEBHOOKS[webhook_type]?.includes(webhook_code)) return;
  try {
    const row = await pool.query(
      `SELECT id FROM plaid_items WHERE plaid_item_id = $1`,
      [item_id],
    );
    if (row.rows.length === 0) return;
    await syncItemTransactions(row.rows[0].id);
  } catch (err) {
    console.error("Plaid webhook sync failed:", plaidErrorPayload(err));
  }
});

// ---------------------------------------------------------------------------
// Internal: sync transactions for one linked item using /transactions/sync.
// Walks the cursor until has_more=false. Upserts added/modified, deletes
// removed. Updates the item's cursor atomically at the end of each call.
// ---------------------------------------------------------------------------

interface SyncCounts {
  added: number;
  modified: number;
  removed: number;
}

// One pull per login at a time. Plaid sends several webhooks in the seconds
// after a link, while it is still loading the history; pulls that overlap
// fail each other ("data changed mid-page", then the per-login rate limit)
// and leave the bank showing a sync problem.
const onePullPerItem = oneAtATime<SyncCounts>();

function syncItemTransactions(plaidItemDbId: string): Promise<SyncCounts> {
  return onePullPerItem(plaidItemDbId, () =>
    pullItemTransactions(plaidItemDbId),
  );
}

async function pullItemTransactions(
  plaidItemDbId: string,
): Promise<SyncCounts> {
  const client = getClient();
  const itemRow = await pool.query(
    `SELECT access_token_encrypted, transactions_cursor
     FROM plaid_items WHERE id = $1`,
    [plaidItemDbId],
  );
  if (itemRow.rows.length === 0) {
    throw new Error("Plaid item not found");
  }
  const accessToken = decrypt(itemRow.rows[0].access_token_encrypted);
  let cursor: string | null = itemRow.rows[0].transactions_cursor;

  const added: PlaidTransaction[] = [];
  const modified: PlaidTransaction[] = [];
  const removed: RemovedTransaction[] = [];

  // Map plaid_account_id -> bank_accounts.id for this item
  const acctRows = await pool.query(
    `SELECT id, plaid_account_id, family_id, account_type FROM bank_accounts
     WHERE plaid_item_id = $1`,
    [plaidItemDbId],
  );
  const accountTypes = acctRows.rows.map(
    (r) => r.account_type as string | null,
  );

  try {
    // A 401(k)-only or mortgage-only login has no transactions to pull.
    if (hasTransactionAccounts(accountTypes)) {
      // Starts again from the saved cursor if the history changes mid-walk.
      const pulled = await pullAll<PlaidTransaction, RemovedTransaction>(
        async (from) => {
          const resp = await client.transactionsSync({
            access_token: accessToken,
            cursor: from ?? undefined,
            count: PAGE_SIZE,
            // Only read on the first pull for a login that wasn't linked as
            // a bank; bank links set the depth when the link token is created.
            ...(from ? {} : { options: { days_requested: TRANSACTION_DAYS } }),
          });
          return resp.data;
        },
        cursor,
      );
      added.push(...pulled.added);
      modified.push(...pulled.modified);
      removed.push(...pulled.removed);
      cursor = pulled.cursor;
    }
  } catch (err) {
    await pool.query(
      `UPDATE plaid_items SET sync_error = $2, updated_at = now() WHERE id = $1`,
      // A sentence for the family. Plaid's own answer goes to the log.
      [plaidItemDbId, syncProblem(err)],
    );
    throw err;
  }

  const byPlaidAcct = new Map<string, { id: string; familyId: string }>();
  for (const r of acctRows.rows) {
    if (r.plaid_account_id) {
      byPlaidAcct.set(r.plaid_account_id, { id: r.id, familyId: r.family_id });
    }
  }

  const db = await pool.connect();
  try {
    await db.query("BEGIN");

    for (const tx of [...added, ...modified]) {
      const account = byPlaidAcct.get(tx.account_id);
      if (!account) continue; // account wasn't imported — skip
      const category =
        tx.personal_finance_category?.primary ??
        tx.category?.[0] ??
        "Uncategorized";

      await db.query(
        `INSERT INTO transactions
           (family_id, account_id, description, amount, date, category,
            plaid_transaction_id, merchant_name, iso_currency_code, pending, payment_channel,
            category_detailed)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (plaid_transaction_id) DO UPDATE
           SET description = EXCLUDED.description,
               amount = EXCLUDED.amount,
               date = EXCLUDED.date,
               category = EXCLUDED.category,
               category_detailed = EXCLUDED.category_detailed,
               merchant_name = EXCLUDED.merchant_name,
               iso_currency_code = EXCLUDED.iso_currency_code,
               pending = EXCLUDED.pending,
               payment_channel = EXCLUDED.payment_channel`,
        [
          account.familyId,
          account.id,
          tx.name,
          // Plaid: positive = outflow. Homebase convention: negative = expense.
          -tx.amount,
          tx.date,
          category,
          tx.transaction_id,
          tx.merchant_name ?? null,
          tx.iso_currency_code ?? null,
          tx.pending,
          tx.payment_channel ?? null,
          tx.personal_finance_category?.detailed ?? null,
        ],
      );
    }

    for (const tx of removed) {
      if (!tx.transaction_id) continue;
      await db.query(
        `DELETE FROM transactions WHERE plaid_transaction_id = $1`,
        [tx.transaction_id],
      );
    }

    // Refresh balances
    const accountsResp = await client.accountsGet({
      access_token: accessToken,
    });
    for (const acct of accountsResp.data.accounts) {
      const balance = acct.balances.current ?? acct.balances.available ?? 0;
      await db.query(
        `UPDATE bank_accounts
           SET balance = $2,
               iso_currency_code = $3,
               monthly_balances = ${monthlyBalancesUpsertSql("$4", "$2")},
               last_plaid_sync_at = now(),
               updated_at = now()
         WHERE plaid_account_id = $1`,
        [
          acct.account_id,
          balance,
          acct.balances.iso_currency_code ?? null,
          monthKey(),
        ],
      );
    }

    await db.query(
      `UPDATE plaid_items
         SET transactions_cursor = $2,
             last_synced_at = now(),
             sync_error = NULL,
             updated_at = now()
       WHERE id = $1`,
      [plaidItemDbId, cursor],
    );

    await db.query("COMMIT");
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    db.release();
  }

  // Interest rates and monthly payments for cards and loans. Not every
  // lender reports them, so a failure here never fails the sync.
  if (hasLiabilityAccounts(accountTypes)) {
    try {
      const resp = await client.liabilitiesGet({ access_token: accessToken });
      for (const detail of liabilityDetails(resp.data.liabilities)) {
        await pool.query(
          `UPDATE bank_accounts
             SET interest_rate = COALESCE($2, interest_rate),
                 minimum_payment = COALESCE($3, minimum_payment),
                 updated_at = now()
           WHERE plaid_account_id = $1`,
          [detail.accountId, detail.interestRate, detail.minimumPayment],
        );
      }
    } catch (err) {
      console.warn("Plaid liabilities not available:", plaidErrorPayload(err));
    }
  }

  return {
    added: added.length,
    modified: modified.length,
    removed: removed.length,
  };
}

// ---------------------------------------------------------------------------
// GET /api/plaid/items?familyId=...
//
// Lists all Plaid-linked items for this family. Handy for a
// "manage linked banks" view.
// ---------------------------------------------------------------------------

router.get("/items", requireAuth, async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `SELECT id, institution_id, institution_name, last_synced_at, sync_error, created_at
       FROM plaid_items WHERE family_id = $1 ORDER BY created_at DESC`,
      [familyId],
    );
    res.json(
      r.rows.map((row) => ({
        id: row.id,
        institutionId: row.institution_id,
        institutionName: row.institution_name,
        lastSyncedAt: row.last_synced_at,
        syncError: row.sync_error,
        createdAt: row.created_at,
      })),
    );
  } catch (err) {
    console.error("List plaid items error:", err);
    res.status(500).json({ error: "Failed to list linked banks" });
  }
});

/**
 * After a restart, try again the banks whose last pull failed. A bank left
 * showing a sync problem then clears on its own instead of waiting for
 * someone to press refresh. Does nothing where Plaid is not set up.
 */
export async function retryFailedPulls(): Promise<void> {
  if (!process.env.PLAID_CLIENT_ID || !process.env.PLAID_SECRET) return;
  try {
    const failed = await pool.query(
      `SELECT id FROM plaid_items WHERE sync_error IS NOT NULL`,
    );
    for (const row of failed.rows) {
      try {
        await syncItemTransactions(row.id as string);
      } catch (err) {
        console.warn(
          "Plaid pull after a restart failed:",
          plaidErrorPayload(err),
        );
      }
    }
  } catch (err) {
    console.error("Plaid retry after a restart could not run:", err);
  }
}

export default router;
