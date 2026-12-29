import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { checkYear } from "./lib/annualPlans.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { checkNotes } from "./lib/weeklySync.js";

// The yearly money session: which years were looked back on and the note
// left each time. The year's numbers are the ones kept at the monthly money
// dates; nothing about money is stored here.

const router = Router();

router.use(requireAuth);

/** The signed-in person's place in this family, if they have one. */
async function memberOf(userId: string, familyId: string) {
  const r = await pool.query(
    `SELECT id FROM family_members
     WHERE family_id = $1 AND user_id = $2 LIMIT 1`,
    [familyId, userId],
  );
  return (r.rows[0]?.id as string | undefined) ?? null;
}

interface PlanRow {
  year: number;
  notes: string;
  done_by_member_id: string | null;
  done_at: string;
}

const toPlan = (r: PlanRow) => ({
  year: r.year,
  notes: r.notes,
  doneBy: r.done_by_member_id,
  doneAt: r.done_at,
});

const COLUMNS = `year, notes, done_by_member_id, done_at`;

// GET /api/money-years?familyId=...  The most recent years, newest first.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `SELECT ${COLUMNS} FROM money_years
       WHERE family_id = $1 ORDER BY year DESC LIMIT 10`,
      [familyId],
    );
    res.json({ years: r.rows.map(toPlan) });
  } catch (err) {
    console.error("Read money years error:", err);
    res.status(500).json({ error: "Failed to load the yearly money session" });
  }
});

// PUT /api/money-years/:year  { familyId, notes }
// Marks that year looked back on. Saving again only changes the notes: who first
// marked it done, and when, are kept.
router.put("/:year", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const year = checkYear(req.params.year);
  const notes = checkNotes((req.body as { notes?: unknown }).notes);
  if (!year.ok || !notes.ok) {
    res.status(400).json({
      error: !year.ok ? year.error : !notes.ok ? notes.error : "",
    });
    return;
  }
  try {
    const r = await pool.query(
      `INSERT INTO money_years (family_id, year, notes, done_by_member_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (family_id, year) DO UPDATE SET
         notes = EXCLUDED.notes, updated_at = now()
       RETURNING ${COLUMNS}`,
      [
        familyId,
        year.value,
        notes.value,
        await memberOf(req.user!.id, familyId),
      ],
    );
    res.json(toPlan(r.rows[0]));
  } catch (err) {
    console.error("Save money year error:", err);
    res.status(500).json({ error: "Failed to save the yearly money session" });
  }
});

export default router;
