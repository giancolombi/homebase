import { describe, expect, it } from "vitest";

import {
  KEEP,
  backupName,
  ident,
  isBackupName,
  literal,
  takeBackup,
  toDrop,
  type Queryable,
} from "./migrationBackup";

const AT = new Date(Date.UTC(2026, 11, 24, 5, 7, 55, 123));

/** A stand-in database that records what it is asked. */
function fake(options: {
  tables?: string[];
  schemas?: string[];
  failOn?: RegExp;
}) {
  const asked: string[] = [];
  const client: Queryable = {
    async query(sql) {
      const text = sql.replace(/\s+/g, " ").trim();
      asked.push(text);
      if (options.failOn?.test(text)) throw new Error("no");
      if (text.includes("FROM pg_tables"))
        return {
          rows: (options.tables ?? []).map((tablename) => ({ tablename })),
          rowCount: null,
        };
      if (text.includes("FROM pg_namespace"))
        return {
          rows: (options.schemas ?? []).map((nspname) => ({ nspname })),
          rowCount: null,
        };
      return { rows: [], rowCount: text.startsWith("CREATE TABLE") ? 3 : null };
    },
  };
  return { client, asked };
}

describe("backupName", () => {
  it("names a copy for the moment it was taken, in UTC", () => {
    expect(backupName(AT)).toBe("backup_20261224_050755123");
    expect(isBackupName(backupName(AT))).toBe(true);
  });

  it("sorts in the order the copies were taken", () => {
    const names = [
      backupName(new Date(Date.UTC(2027, 0, 1))),
      backupName(AT),
      backupName(new Date(AT.getTime() + 1)),
    ];
    expect([...names].sort()).toEqual([names[1], names[2], names[0]]);
  });
});

describe("isBackupName", () => {
  it("is false for anything that is not exactly one of ours", () => {
    for (const name of [
      "public",
      "backup",
      "backup_",
      "backup_20261224",
      "backup_20261224_0507",
      "my_backup_20261224_050755123",
      "backup_20261224_050755123_x",
      'backup_20261224_050755123"; DROP SCHEMA public; --',
    ]) {
      expect(isBackupName(name)).toBe(false);
    }
  });
});

describe("toDrop", () => {
  const names = Array.from({ length: 8 }, (_, i) =>
    backupName(new Date(AT.getTime() + i * 1000)),
  );

  it("lets go of everything but the newest five", () => {
    expect(KEEP).toBe(5);
    expect(toDrop([...names].reverse())).toEqual(names.slice(0, 3));
  });

  it("drops nothing until there are more than five", () => {
    expect(toDrop(names.slice(0, 5))).toEqual([]);
    expect(toDrop([])).toEqual([]);
  });

  it("never names a schema that is not ours", () => {
    expect(toDrop(["public", "pg_catalog", "backup_old", ...names])).toEqual(
      names.slice(0, 3),
    );
  });
});

describe("ident and literal", () => {
  it("write names and text safely into SQL", () => {
    expect(ident("tasks")).toBe('"tasks"');
    expect(ident('odd"name')).toBe('"odd""name"');
    expect(literal("it's")).toBe("'it''s'");
  });
});

describe("takeBackup", () => {
  it("copies every table at one moment and says what it is for", async () => {
    const { client, asked } = fake({
      tables: ["schema_migrations", "tasks", "users"],
    });
    const backup = await takeBackup(client, AT, ["023_next.sql"]);

    expect(backup).toEqual({
      name: "backup_20261224_050755123",
      tables: 3,
      rows: 9,
      dropped: [],
      stuck: [],
    });
    expect(asked.slice(1, 8)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ",
      'CREATE SCHEMA "backup_20261224_050755123"',
      'CREATE TABLE "backup_20261224_050755123"."schema_migrations" AS TABLE public."schema_migrations"',
      'CREATE TABLE "backup_20261224_050755123"."tasks" AS TABLE public."tasks"',
      'CREATE TABLE "backup_20261224_050755123"."users" AS TABLE public."users"',
      `COMMENT ON SCHEMA "backup_20261224_050755123" IS 'Homebase copy taken before: 023_next.sql'`,
      "COMMIT",
    ]);
  });

  it("copies nothing in a new database", async () => {
    for (const tables of [[], ["schema_migrations"]]) {
      const { client, asked } = fake({ tables });
      expect(await takeBackup(client, AT, ["001_first.sql"])).toBeNull();
      expect(asked).toHaveLength(1);
    }
  });

  it("drops the oldest copies only after the new one is in place", async () => {
    const old = Array.from({ length: 6 }, (_, i) =>
      backupName(new Date(AT.getTime() - (i + 1) * 60_000)),
    ).sort();
    const { client, asked } = fake({
      tables: ["tasks"],
      schemas: ["public", ...old, backupName(AT)],
    });
    const backup = await takeBackup(client, AT, ["023_next.sql"]);

    expect(backup?.dropped).toEqual(old.slice(0, 2));
    const drops = asked.filter((q) => q.startsWith("DROP"));
    expect(drops).toEqual(
      old.slice(0, 2).map((n) => `DROP SCHEMA "${n}" CASCADE`),
    );
    expect(asked.indexOf("COMMIT")).toBeLessThan(asked.indexOf(drops[0]));
    expect(asked.some((q) => /DROP SCHEMA "?public/.test(q))).toBe(false);
  });

  it("undoes a half-made copy and reports the failure", async () => {
    const { client, asked } = fake({
      tables: ["tasks", "users"],
      failOn: /AS TABLE public\."users"/,
    });
    await expect(takeBackup(client, AT, ["023_next.sql"])).rejects.toThrow();
    expect(asked.at(-1)).toBe("ROLLBACK");
    expect(asked).not.toContain("COMMIT");
  });

  it("does not let a copy that will not drop stop the change", async () => {
    const old = Array.from({ length: 6 }, (_, i) =>
      backupName(new Date(AT.getTime() - (i + 1) * 60_000)),
    ).sort();
    const { client } = fake({
      tables: ["tasks"],
      schemas: [...old, backupName(AT)],
      failOn: new RegExp(`DROP SCHEMA "${old[0]}"`),
    });
    const backup = await takeBackup(client, AT, ["023_next.sql"]);
    expect(backup?.stuck).toEqual([old[0]]);
    expect(backup?.dropped).toEqual([old[1]]);
  });
});
