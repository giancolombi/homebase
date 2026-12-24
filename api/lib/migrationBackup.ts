// A spare copy of every table, taken just before a database change
// (migration) is applied. The copy lives in the same database, in its own
// schema named for the moment it was taken: backup_YYYYMMDD_HHMMSSmmm (UTC).
// The newest KEEP copies are kept; older ones are dropped.
//
// What it is for: a change that damages or loses data. What it is not: a
// guard against losing the whole database, since the copy lives inside it.
//
// If the copy cannot be made, the change is not applied.
//
// To look at a copy:      SELECT * FROM backup_20261224_050755123.tasks;
// To put one table back:  BEGIN;
//                         TRUNCATE public.tasks CASCADE;
//                         INSERT INTO public.tasks
//                           SELECT * FROM backup_20261224_050755123.tasks;
//                         COMMIT;
// (TRUNCATE ... CASCADE also empties tables that point at this one; put
// those back from the same copy, in the same transaction.)

/** How many copies are kept. */
export const KEEP = 5;

export interface Queryable {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}

export interface Backup {
  name: string;
  tables: number;
  rows: number;
  /** Older copies let go to make room. */
  dropped: string[];
  /** Older copies that should have gone but could not be dropped. */
  stuck: string[];
}

const NAME = /^backup_\d{8}_\d{9}$/;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** The schema name for a copy taken at this moment (UTC). */
export function backupName(now: Date): string {
  const day = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  const time = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}${pad(now.getUTCMilliseconds(), 3)}`;
  return `backup_${day}_${time}`;
}

/** Whether a schema name is one of ours. Nothing else is ever dropped. */
export function isBackupName(name: string): boolean {
  return NAME.test(name);
}

/** The copies to let go: everything of ours but the newest `keep`. */
export function toDrop(names: string[], keep = KEEP): string[] {
  const ours = names.filter(isBackupName).sort();
  return ours.slice(0, Math.max(0, ours.length - keep));
}

/** A name written safely into SQL. */
export function ident(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** A piece of text written safely into SQL. */
export function literal(text: string): string {
  return `'${text.replace(/'/g, "''")}'`;
}

/**
 * Copy every table in `public` into a new schema, then drop the oldest
 * copies. Returns null when there is nothing to copy yet (a new database).
 * Throws when the copy cannot be made; the caller must then change nothing.
 */
export async function takeBackup(
  client: Queryable,
  now: Date,
  pending: string[],
): Promise<Backup | null> {
  const found = await client.query(
    `SELECT tablename FROM pg_tables
     WHERE schemaname = 'public' ORDER BY tablename`,
  );
  const tables = found.rows.map((r) => r.tablename as string);
  if (tables.every((t) => t === "schema_migrations")) return null;

  const name = backupName(now);
  let rows = 0;
  // One moment in time for every table, so the copy agrees with itself.
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    await client.query(`CREATE SCHEMA ${ident(name)}`);
    for (const table of tables) {
      const made = await client.query(
        `CREATE TABLE ${ident(name)}.${ident(table)} AS
         TABLE public.${ident(table)}`,
      );
      rows += made.rowCount ?? 0;
    }
    await client.query(
      `COMMENT ON SCHEMA ${ident(name)} IS ${literal(
        `Homebase copy taken before: ${pending.join(", ")}`,
      )}`,
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  // Only now that the new copy is safely in place: let the oldest go.
  const schemas = await client.query(
    `SELECT nspname FROM pg_namespace WHERE nspname ~ '^backup_[0-9]+_[0-9]+$'`,
  );
  const dropped: string[] = [];
  const stuck: string[] = [];
  for (const old of toDrop(schemas.rows.map((r) => r.nspname as string))) {
    try {
      await client.query(`DROP SCHEMA ${ident(old)} CASCADE`);
      dropped.push(old);
    } catch {
      // Housekeeping only: a copy that will not drop must not stop a change.
      stuck.push(old);
    }
  }

  return { name, tables: tables.length, rows, dropped, stuck };
}
