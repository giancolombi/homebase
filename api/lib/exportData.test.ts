import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  LEFT_OUT,
  NOT_EXPORTED,
  SECTIONS,
  clean,
  countRows,
  isSecret,
  tablesIn,
  whereFor,
} from "./exportData";

const MIGRATIONS = fileURLToPath(new URL("../migrations", import.meta.url));
const migrations = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(MIGRATIONS, f), "utf8"));

describe("the copy stays full", () => {
  const tables = tablesIn(migrations);
  const exported = SECTIONS.map((s) => s.table);

  it("finds the tables the migrations make", () => {
    expect(tables).toContain("families");
    expect(tables).toContain("reminder_sends");
    expect(tables.length).toBeGreaterThan(25);
  });

  it("has every table either in the copy or left out with a reason", () => {
    const unaccounted = tables.filter(
      (t) => !exported.includes(t) && !(t in NOT_EXPORTED),
    );
    expect(unaccounted).toEqual([]);
  });

  it("names no table that does not exist", () => {
    // The migration runner makes schema_migrations itself.
    const made = new Set([...tables, "schema_migrations"]);
    expect(exported.filter((t) => !made.has(t))).toEqual([]);
    expect(Object.keys(NOT_EXPORTED).filter((t) => !made.has(t))).toEqual([]);
  });

  it("lists each table once", () => {
    expect(new Set(exported).size).toBe(exported.length);
    expect(exported.filter((t) => t in NOT_EXPORTED)).toEqual([]);
  });

  it("gives a reason for everything left out", () => {
    for (const reason of Object.values(NOT_EXPORTED)) {
      expect(reason.length).toBeGreaterThan(10);
    }
    expect(LEFT_OUT.length).toBeGreaterThan(0);
  });
});

describe("tablesIn", () => {
  it("forgets a table that a later migration drops", () => {
    expect(
      tablesIn([
        "CREATE TABLE public.a (id INT); CREATE TABLE IF NOT EXISTS b (id INT);",
        "DROP TABLE IF EXISTS public.a;",
      ]),
    ).toEqual(["b"]);
  });
});

describe("isSecret", () => {
  it("catches every secret column there is today", () => {
    for (const column of [
      "password_hash",
      "access_token_encrypted",
      "refresh_token_encrypted",
      "token_expires_at",
      "invite_token",
      "transactions_cursor",
      "token",
    ]) {
      expect(isSecret(column)).toBe(true);
    }
  });

  it("lets ordinary columns through", () => {
    for (const column of [
      "id",
      "title",
      "email",
      "amount",
      "plaid_item_id",
      "notes",
      "settings",
    ]) {
      expect(isSecret(column)).toBe(false);
    }
  });
});

describe("clean", () => {
  it("takes out secrets and the columns named, and keeps the rest", () => {
    expect(
      clean(
        {
          id: "1",
          email: "a@example.com",
          password_hash: "x",
          invite_token: "y",
          raw_data: { big: true },
          notes: null,
        },
        ["raw_data"],
      ),
    ).toEqual({ id: "1", email: "a@example.com", notes: null });
  });

  it("leaves what is inside a value alone", () => {
    const row = { data: { token: "a family's own word" } };
    expect(clean(row)).toEqual(row);
  });
});

describe("whereFor", () => {
  it("keeps one adult's own rows to that adult", () => {
    expect(whereFor("member")).toEqual({
      clause: "t.member_id = $1",
      by: "member",
    });
    expect(whereFor("user")).toEqual({ clause: "t.id = $1", by: "user" });
  });

  it("ties everything else to the family", () => {
    for (const scope of ["family", "self", "tasks"] as const) {
      expect(whereFor(scope).by).toBe("family");
    }
  });

  it("scopes the reminder tables to the adult asking", () => {
    const scopes = SECTIONS.filter((s) => s.table.startsWith("reminder_")).map(
      (s) => s.scope,
    );
    expect(scopes).toEqual(["member", "member"]);
  });
});

describe("countRows", () => {
  it("adds up the rows of every section", () => {
    expect(countRows({ a: [1, 2], b: [], c: [3] })).toBe(3);
  });
});
