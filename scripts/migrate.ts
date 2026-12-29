// Migration runner with a schema_migrations tracking table so each .sql file
// runs exactly once per database. Designed to be safe to call on every deploy
// (Railway preDeployCommand) — already-applied migrations are skipped.
//
// Bootstrap behavior: when the tracking table is brand-new but the schema
// already contains migration effects (e.g. an existing prod DB that predates
// this runner), each "already exists" error during the first pass is treated
// as "schema is ahead of tracking", and the migration is recorded as applied
// without actually re-running. This lets us start tracking on a live DB
// without re-creating tables that are already there.
//
// That holds only while nothing is recorded yet. Once a database is tracked,
// "already exists" means a file collides with what is there: the file is
// rolled back whole, so recording it would skip everything else in it for
// good. The run stops instead, and the deploy with it.
//
// Before any new migration is applied, every table is copied into a spare
// schema in the same database (see api/lib/migrationBackup.ts). If the copy
// cannot be made, nothing is applied.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

// Local dev convenience: pick up DATABASE_URL from .env (real environment
// variables win; production containers have no .env so this is a no-op).
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const __dirname = dirname(fileURLToPath(import.meta.url));
// A folder can be named on the command line; the tests use that.
const MIGRATIONS_DIR =
  process.argv[2] || join(__dirname, "..", "api", "migrations");

// Postgres SQLSTATE codes that indicate "this object already exists" — i.e.
// the migration's effect is already present, so we can mark it applied.
const ALREADY_EXISTS_CODES = new Set([
  "42P07", // duplicate_table
  "42710", // duplicate_object (constraint, function, etc.)
  "42701", // duplicate_column
  "42P06", // duplicate_schema
  "42P16", // invalid_table_definition (sometimes from re-adding constraints)
]);

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    // Both Railway services share the repo-root railway.json and both run
    // this command during pre-deploy. Only the api service has DATABASE_URL —
    // silently skip on the frontend so its deploy doesn't fail.
    console.log("DATABASE_URL not set; skipping migrations.");
    return;
  }

  // Loaded here, not at the top: the frontend image holds scripts/ and
  // api/migrations/ but none of the API's code (see Dockerfile), and it must
  // get past the skip above. With a database, a missing copy step stops the
  // run before anything is applied.
  const { takeBackup } = await import("../api/lib/migrationBackup.js");

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("No migrations to run.");
    return;
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const appliedRows = await client.query(
      "SELECT filename FROM schema_migrations",
    );
    const applied = new Set<string>(appliedRows.rows.map((r) => r.filename));
    // Only a database with nothing recorded yet can be ahead of its record.
    const bootstrapping = applied.size === 0;

    const pending = files.filter((f) => !applied.has(f));
    if (pending.length === 0) {
      console.log("Backup: no new database changes, so no copy was needed.");
    } else {
      // Throws when the copy cannot be made, and then nothing is applied.
      const backup = await takeBackup(client, new Date(), pending);
      if (!backup) {
        console.log("Backup: nothing to copy yet (a new database).");
      } else {
        console.log(
          `Backup: copied ${backup.tables} tables (${backup.rows} rows) to ${backup.name} before ${pending.join(", ")}`,
        );
        for (const old of backup.dropped)
          console.log(`Backup: dropped the older copy ${old}`);
        for (const old of backup.stuck)
          console.warn(`Backup: could not drop the older copy ${old}`);
      }
    }

    let appliedCount = 0;
    let skippedCount = 0;
    let bootstrappedCount = 0;

    for (const file of files) {
      if (applied.has(file)) {
        skippedCount++;
        continue;
      }

      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      console.log(`Running ${file}`);

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO schema_migrations (filename) VALUES ($1)`,
          [file],
        );
        await client.query("COMMIT");
        appliedCount++;
      } catch (err: unknown) {
        await client.query("ROLLBACK");
        const code = (err as { code?: string }).code;
        if (code && ALREADY_EXISTS_CODES.has(code) && !bootstrapping) {
          throw new Error(
            `${file} was stopped: something it adds already exists (${code}: ${(err as Error).message}). Nothing from this file was applied, and it is not recorded as applied.`,
          );
        }
        if (code && ALREADY_EXISTS_CODES.has(code)) {
          console.log(
            `  schema already ahead (${code}) — marking ${file} as applied`,
          );
          await client.query(
            `INSERT INTO schema_migrations (filename) VALUES ($1)
             ON CONFLICT DO NOTHING`,
            [file],
          );
          bootstrappedCount++;
        } else {
          throw err;
        }
      }
    }

    console.log(
      `Migrations: ${appliedCount} applied, ${skippedCount} skipped, ${bootstrappedCount} bootstrapped (${files.length} total)`,
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
