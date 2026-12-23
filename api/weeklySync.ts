import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { dateOnly } from "./lib/dates.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { checkNotes, checkWeekStart } from "./lib/weeklySync.js";

// The weekly sync: which weeks it was done in, and the note left each time.
// The agenda itself is built in the app from what the family already keeps.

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

interface SyncRow {
  week_start: string | Date;
  notes: string;
  done_by_member_id: string | null;
  done_at: string;
}

const toSync = (r: SyncRow) => ({
  weekStart: dateOnly(r.week_start),
  notes: r.notes,
  doneBy: r.done_by_member_id,
  doneAt: r.done_at,
});

const COLUMNS = `week_start, notes, done_by_member_id, done_at`;

// GET /api/weekly-sync?familyId=...  The most recent weeks, newest first.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `SELECT ${COLUMNS} FROM weekly_syncs
       WHERE family_id = $1 ORDER BY week_start DESC LIMIT 8`,
      [familyId],
    );
    res.json({ syncs: r.rows.map(toSync) });
  } catch (err) {
    console.error("Read weekly syncs error:", err);
    res.status(500).json({ error: "Failed to load the weekly sync" });
  }
});

// PUT /api/weekly-sync/:weekStart  { familyId, notes }
// Marks that week's sync done. Saving again only changes the notes: who
// first marked it done, and when, is kept.
router.put("/:weekStart", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const week = checkWeekStart(req.params.weekStart);
  const notes = checkNotes((req.body as { notes?: unknown }).notes);
  if (!week.ok || !notes.ok) {
    res.status(400).json({
      error: !week.ok ? week.error : !notes.ok ? notes.error : "",
    });
    return;
  }
  try {
    const r = await pool.query(
      `INSERT INTO weekly_syncs
         (family_id, week_start, notes, done_by_member_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (family_id, week_start) DO UPDATE SET
         notes = EXCLUDED.notes, updated_at = now()
       RETURNING ${COLUMNS}`,
      [
        familyId,
        week.value,
        notes.value,
        await memberOf(req.user!.id, familyId),
      ],
    );
    res.json(toSync(r.rows[0]));
  } catch (err) {
    console.error("Save weekly sync error:", err);
    res.status(500).json({ error: "Failed to save the weekly sync" });
  }
});

export default router;
