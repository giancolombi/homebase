import { Router } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import {
  LEFT_OUT,
  SECTIONS,
  clean,
  countRows,
  whereFor,
} from "./lib/exportData.js";

// A family's own copy of everything it keeps in Homebase. Reading only:
// nothing is changed. Any adult in the family can take one.

const router = Router();

router.use(requireAuth);

// GET /api/export?familyId= — the whole family, as one object
router.get("/", async (req: AuthRequest, res) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;

  const client = await pool.connect();
  try {
    const me = await client.query(
      `SELECT id, role FROM family_members
       WHERE family_id = $1 AND user_id = $2 LIMIT 1`,
      [familyId, req.user!.id],
    );
    const member = me.rows[0] as { id: string; role: string } | undefined;
    if (!member || member.role !== "adult") {
      res.status(403).json({ error: "Only an adult can download a copy" });
      return;
    }

    // One moment in time for every section, so the copy agrees with itself.
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const ids = { family: familyId, member: member.id, user: req.user!.id };
    const data: Record<string, unknown[]> = {};
    for (const section of SECTIONS) {
      // Table and column names come from SECTIONS, never from the request.
      // to_jsonb has the database write dates as plain days, so no time zone
      // can shift them on the way out.
      const { clause, by } = whereFor(section.scope);
      const order = section.order
        .split(", ")
        .map((column) => `t.${column}`)
        .join(", ");
      const rows = await client.query(
        `SELECT to_jsonb(t) AS row FROM ${section.table} t
         WHERE ${clause} ORDER BY ${order}`,
        [ids[by]],
      );
      data[section.table] = rows.rows.map((r) => clean(r.row, section.omit));
    }
    const schema = await client.query(
      `SELECT filename FROM schema_migrations ORDER BY filename DESC LIMIT 1`,
    );
    await client.query("COMMIT");

    res.set("Cache-Control", "no-store");
    res.json({
      app: "Homebase",
      version: 1,
      exportedAt: new Date().toISOString(),
      schema: schema.rows[0]?.filename ?? null,
      records: countRows(data),
      leftOut: LEFT_OUT,
      data,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Export error:", error);
    res.status(500).json({ error: "Could not make the copy" });
  } finally {
    client.release();
  }
});

export default router;
