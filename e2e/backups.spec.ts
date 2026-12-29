import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { Client } from "pg";

// Maps to scenarios in specs/features/backups.feature
//
// No browser here: the migration runner is run for real against a throwaway
// database made for this test and dropped after it. The family database the
// other tests use is not touched.

const BASE = process.env.DATABASE_URL;
const TAG = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const DB = `hb_backup_test_${TAG}`;
const ROLE = `hb_backup_role_${TAG}`;

const urlFor = (database: string, user?: string) => {
  const url = new URL(BASE!);
  url.pathname = `/${database}`;
  if (user) {
    url.username = user;
    url.password = "pw";
  }
  return url.toString();
};

/** Run the real runner against the throwaway database. */
function migrate(dir: string, url = urlFor(DB)) {
  const run = spawnSync("pnpm", ["exec", "tsx", "scripts/migrate.ts", dir], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  return { status: run.status, out: `${run.stdout}\n${run.stderr}` };
}

async function withDb<T>(database: string, work: (db: Client) => Promise<T>) {
  const db = new Client({ connectionString: urlFor(database) });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

const copies = (db: Client) =>
  db
    .query(
      `SELECT nspname FROM pg_namespace
       WHERE nspname LIKE 'backup%' ORDER BY nspname`,
    )
    .then((r) => r.rows.map((row) => row.nspname as string));

test.describe("A copy of our data before any database change", () => {
  test.skip(
    !!process.env.E2E_BASE_URL || !BASE,
    "needs a local database to make a throwaway one in",
  );
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  let dir: string;
  let first: string;

  test.beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "hb-migrations-"));
    await withDb("postgres", (db) => db.query(`CREATE DATABASE ${DB}`));
  });

  test.afterAll(async () => {
    rmSync(dir, { recursive: true, force: true });
    await withDb("postgres", async (db) => {
      await db.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      await db.query(`DROP ROLE IF EXISTS ${ROLE}`);
    });
  });

  test("a new database has nothing to copy", async () => {
    writeFileSync(
      join(dir, "001_first.sql"),
      "CREATE TABLE public.things (id INT PRIMARY KEY, name TEXT);",
    );
    const run = migrate(dir);

    expect(run.status, run.out).toBe(0);
    expect(run.out).toContain("Backup: nothing to copy yet (a new database).");
    expect(run.out).toContain("1 applied");
    await withDb(DB, async (db) => expect(await copies(db)).toEqual([]));
  });

  test("a copy is taken before a change", async () => {
    await withDb(DB, (db) =>
      db.query(`INSERT INTO public.things VALUES (1, 'kept')`),
    );
    writeFileSync(
      join(dir, "002_second.sql"),
      `ALTER TABLE public.things ADD COLUMN note TEXT;
       UPDATE public.things SET name = 'changed';`,
    );
    const run = migrate(dir);
    expect(run.status, run.out).toBe(0);

    await withDb(DB, async (db) => {
      const made = await copies(db);
      expect(made).toHaveLength(1);
      [first] = made;
      expect(first).toMatch(/^backup_\d{8}_\d{9}$/);
      expect(run.out).toContain(
        `Backup: copied 2 tables (2 rows) to ${first} before 002_second.sql`,
      );

      // The copy holds the record as it was, in the shape it had.
      const kept = await db.query(`SELECT * FROM ${first}.things`);
      expect(kept.rows).toEqual([{ id: 1, name: "kept" }]);
      const note = await db.query(
        `SELECT obj_description(oid, 'pg_namespace') AS note
         FROM pg_namespace WHERE nspname = $1`,
        [first],
      );
      expect(note.rows[0].note).toBe(
        "Homebase copy taken before: 002_second.sql",
      );

      // And the change itself went through.
      const live = await db.query(`SELECT * FROM public.things`);
      expect(live.rows).toEqual([{ id: 1, name: "changed", note: null }]);
    });
  });

  test("no change, no copy", async () => {
    const run = migrate(dir);

    expect(run.status, run.out).toBe(0);
    expect(run.out).toContain(
      "Backup: no new database changes, so no copy was needed.",
    );
    await withDb(DB, async (db) => expect(await copies(db)).toEqual([first]));
  });

  test("only the five newest copies are kept", async () => {
    for (let n = 3; n <= 8; n++) {
      writeFileSync(
        join(dir, `00${n}_more.sql`),
        `CREATE TABLE public.more_${n} (id INT);`,
      );
      const run = migrate(dir);
      expect(run.status, run.out).toBe(0);
    }

    await withDb(DB, async (db) => {
      const made = await copies(db);
      expect(made).toHaveLength(5);
      // Seven were taken in all; the two oldest are the ones that went.
      expect(made).not.toContain(first);
      expect([...made].sort()).toEqual(made);

      // Nothing outside the copies was dropped.
      const live = await db.query(
        `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'`,
      );
      expect(live.rows[0].n).toBe(8); // things, 6 more, schema_migrations
      const thing = await db.query(`SELECT name FROM public.things`);
      expect(thing.rows).toEqual([{ name: "changed" }]);
    });
  });

  test("if the copy cannot be made, the change is not applied", async () => {
    // Someone who may use the tables but may not make a new schema.
    await withDb(DB, async (db) => {
      await db.query(`CREATE ROLE ${ROLE} LOGIN PASSWORD 'pw'`);
      await db.query(`GRANT ALL ON SCHEMA public TO ${ROLE}`);
      await db.query(`GRANT ALL ON ALL TABLES IN SCHEMA public TO ${ROLE}`);
    });
    writeFileSync(
      join(dir, "009_blocked.sql"),
      "CREATE TABLE public.blocked (id INT);",
    );
    const before = await withDb(DB, copies);

    const run = migrate(dir, urlFor(DB, ROLE));

    expect(run.status, run.out).not.toBe(0);
    expect(run.out).toContain("Migration failed");
    expect(run.out).toMatch(/permission denied/i);
    await withDb(DB, async (db) => {
      expect(await copies(db)).toEqual(before);
      const made = await db.query(
        `SELECT 1 FROM pg_tables
         WHERE schemaname = 'public' AND tablename = 'blocked'`,
      );
      expect(made.rows).toHaveLength(0);
      const recorded = await db.query(
        `SELECT 1 FROM schema_migrations WHERE filename = '009_blocked.sql'`,
      );
      expect(recorded.rows).toHaveLength(0);
    });
  });

  // Regression: a change that failed because part of it already existed
  // was recorded as applied, with none of it applied.
  test("a change that half exists is stopped, not recorded as applied", async () => {
    rmSync(join(dir, "009_blocked.sql"), { force: true });
    writeFileSync(
      join(dir, "010_half.sql"),
      `CREATE TABLE public.fresh (id INT);
       CREATE TABLE public.things (id INT);`,
    );
    const run = migrate(dir);
    rmSync(join(dir, "010_half.sql"));

    expect(run.status, run.out).not.toBe(0);
    expect(run.out).toContain("Migration failed");
    expect(run.out).toContain("010_half.sql was stopped");
    await withDb(DB, async (db) => {
      const made = await db.query(
        `SELECT 1 FROM pg_tables
         WHERE schemaname = 'public' AND tablename = 'fresh'`,
      );
      expect(made.rows).toHaveLength(0);
      const recorded = await db.query(
        `SELECT 1 FROM schema_migrations WHERE filename = '010_half.sql'`,
      );
      expect(recorded.rows).toHaveLength(0);
      const thing = await db.query(`SELECT name FROM public.things`);
      expect(thing.rows).toEqual([{ name: "changed" }]);
    });
  });

  test("a database older than the record of changes is recorded, not changed again", async () => {
    const old = `${DB}_old`;
    const oldDir = mkdtempSync(join(tmpdir(), "hb-migrations-old-"));
    await withDb("postgres", (db) => db.query(`CREATE DATABASE ${old}`));
    try {
      await withDb(old, async (db) => {
        await db.query(
          "CREATE TABLE public.things (id INT PRIMARY KEY, name TEXT)",
        );
        await db.query("INSERT INTO public.things VALUES (1, 'kept')");
      });
      writeFileSync(
        join(oldDir, "001_first.sql"),
        "CREATE TABLE public.things (id INT PRIMARY KEY, name TEXT);",
      );
      const run = migrate(oldDir, urlFor(old));

      expect(run.status, run.out).toBe(0);
      expect(run.out).toContain("0 applied, 0 skipped, 1 bootstrapped");
      await withDb(old, async (db) => {
        const kept = await db.query("SELECT * FROM public.things");
        expect(kept.rows).toEqual([{ id: 1, name: "kept" }]);
        const recorded = await db.query(
          "SELECT filename FROM schema_migrations",
        );
        expect(recorded.rows).toEqual([{ filename: "001_first.sql" }]);
      });
    } finally {
      rmSync(oldDir, { recursive: true, force: true });
      await withDb("postgres", (db) =>
        db.query(`DROP DATABASE IF EXISTS ${old} WITH (FORCE)`),
      );
    }
  });

  test("the web service, with no database and no API code, still deploys", () => {
    // The same files the frontend image holds (see Dockerfile): scripts/ and
    // api/migrations/, and nothing else of the API. Kept inside the project
    // so the runner finds its packages, as it does in the image.
    const image = join(process.cwd(), "test-results", `web-image-${TAG}`);
    mkdirSync(join(image, "scripts"), { recursive: true });
    mkdirSync(join(image, "api", "migrations"), { recursive: true });
    copyFileSync(
      join(process.cwd(), "scripts", "migrate.ts"),
      join(image, "scripts", "migrate.ts"),
    );
    writeFileSync(join(image, "api", "migrations", "001_x.sql"), "SELECT 1;");

    const env = { ...process.env };
    delete env.DATABASE_URL;
    try {
      const run = spawnSync(
        join(process.cwd(), "node_modules", ".bin", "tsx"),
        ["scripts/migrate.ts"],
        { cwd: image, env, encoding: "utf8" },
      );
      const out = `${run.stdout}\n${run.stderr}`;
      expect(run.status, out).toBe(0);
      expect(out).toContain("DATABASE_URL not set; skipping migrations.");
    } finally {
      rmSync(image, { recursive: true, force: true });
    }
  });
});
