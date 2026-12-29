// What goes into a family's copy of its own data, and what never does.
//
// Every table in the database is listed here once: either as a section of
// the copy, or in NOT_EXPORTED with the reason. A test reads the migrations
// and fails when a new table is in neither list, so the copy stays full as
// Homebase grows.

/** How a section's rows are picked out for one family. */
export type Scope =
  /** Rows with this family's id. */
  | "family"
  /** The family's own row. */
  | "self"
  /** Rows that hang off this family's tasks. */
  | "tasks"
  /** Rows that belong to the adult asking, and nobody else. */
  | "member"
  /** The account of the adult asking. */
  | "user";

export interface Section {
  table: string;
  scope: Scope;
  /** Column names to sort by, so two copies of the same data read the same. */
  order: string;
  /** Columns left out that are not secrets, with the reason in LEFT_OUT. */
  omit?: string[];
}

export const SECTIONS: Section[] = [
  { table: "families", scope: "self", order: "id" },
  { table: "family_members", scope: "family", order: "created_at, id" },
  { table: "users", scope: "user", order: "id" },
  { table: "profiles", scope: "user", order: "id" },

  { table: "calendar_events", scope: "family", order: "date, id" },
  { table: "calendar_connections", scope: "family", order: "created_at, id" },
  {
    table: "synced_calendar_events",
    scope: "family",
    order: "date, id",
    omit: ["raw_data"],
  },

  { table: "task_categories", scope: "family", order: "created_at, id" },
  { table: "tasks", scope: "family", order: "created_at, id" },
  { table: "task_assignments", scope: "tasks", order: "task_id, member_id" },

  { table: "recipes", scope: "family", order: "created_at, id" },
  { table: "meal_plan", scope: "family", order: "date, id" },
  { table: "shopping_list", scope: "family", order: "created_at, id" },
  { table: "member_dietary", scope: "family", order: "member_id" },
  { table: "recipe_ratings", scope: "family", order: "created_at, id" },

  { table: "bank_accounts", scope: "family", order: "created_at, id" },
  { table: "plaid_items", scope: "family", order: "created_at, id" },
  { table: "transactions", scope: "family", order: "date, id" },
  { table: "finance_plan_items", scope: "family", order: "created_at, id" },

  { table: "work_hours", scope: "family", order: "member_id, weekday" },
  { table: "work_exceptions", scope: "family", order: "start_date, id" },
  { table: "work_confirmations", scope: "family", order: "member_id" },

  { table: "areas", scope: "family", order: "created_at, id" },
  { table: "help_away", scope: "family", order: "starts_on, id" },
  { table: "captures", scope: "family", order: "created_at, id" },
  { table: "contributions", scope: "family", order: "day, id" },
  { table: "contribution_trials", scope: "family", order: "family_id" },
  { table: "weekly_syncs", scope: "family", order: "week_start" },
  { table: "goals", scope: "family", order: "year, created_at, id" },
  { table: "quarterly_reviews", scope: "family", order: "year, quarter" },
  { table: "money_dates", scope: "family", order: "month" },
  { table: "annual_plans", scope: "family", order: "year" },
  { table: "money_years", scope: "family", order: "year" },

  { table: "reminder_settings", scope: "member", order: "member_id" },
  { table: "reminder_sends", scope: "member", order: "sent_at, id" },
];

/** Tables that are in no copy, and why. */
export const NOT_EXPORTED: Record<string, string> = {
  device_tokens: "keys for sending to a phone, not something the family wrote",
  schema_migrations: "a list of database changes, not family data",
};

/** Said in the file itself, so whoever opens it knows what is missing. */
export const LEFT_OUT = [
  "Passwords.",
  "The keys that link banks and calendars, and invite links.",
  "The raw copy of each synced calendar event as the calendar sent it. The title, time and place are included.",
  "Other adults' reminders. Each adult's reminders are in their own copy.",
];

/**
 * A column that holds a secret, by its name. Applied to every row of every
 * section, so a secret column added later stays out without anyone
 * remembering to list it.
 */
export function isSecret(column: string): boolean {
  return /password|secret|token|encrypted|cursor/i.test(column);
}

/** One row with its secret and omitted columns taken out. */
export function clean(
  row: Record<string, unknown>,
  omit: string[] = [],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (isSecret(key) || omit.includes(key)) continue;
    out[key] = value;
  }
  return out;
}

/** Whose id picks out a scope's rows. */
export type By = "family" | "member" | "user";

/** The WHERE clause for a scope, and whose id goes in as $1. */
export function whereFor(scope: Scope): { clause: string; by: By } {
  switch (scope) {
    case "family":
      return { clause: "t.family_id = $1", by: "family" };
    case "self":
      return { clause: "t.id = $1", by: "family" };
    case "tasks":
      return {
        clause: "t.task_id IN (SELECT id FROM tasks WHERE family_id = $1)",
        by: "family",
      };
    case "member":
      return { clause: "t.member_id = $1", by: "member" };
    case "user":
      return { clause: "t.id = $1", by: "user" };
  }
}

/** How many rows a copy holds, for telling the person what they got. */
export function countRows(data: Record<string, unknown[]>): number {
  return Object.values(data).reduce((sum, rows) => sum + rows.length, 0);
}

/** Table names made and not later dropped by a set of migration files. */
export function tablesIn(migrations: string[]): string[] {
  const live = new Set<string>();
  for (const sql of migrations) {
    const statements =
      /\b(CREATE|DROP)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi;
    for (const [, verb, name] of sql.matchAll(statements)) {
      if (verb.toUpperCase() === "CREATE") live.add(name);
      else live.delete(name);
    }
  }
  return [...live].sort();
}
