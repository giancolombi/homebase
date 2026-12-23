import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { checkClose, checkText } from "./lib/captures.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { isId } from "./lib/workSchedule.js";

// One-line captures. A capture waits, open, until an adult approves or
// dismisses it. Nothing here writes to the calendar or the task list: the
// app does that only after this router has recorded the approval, so a line
// can be approved once and only once.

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

interface CaptureRow {
  id: string;
  text: string;
  created_by_member_id: string | null;
  created_at: string;
}

const toCapture = (r: CaptureRow) => ({
  id: r.id,
  text: r.text,
  createdBy: r.created_by_member_id,
  createdAt: r.created_at,
});

// GET /api/captures?familyId=...  The lines still waiting for a yes.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `SELECT id, text, created_by_member_id, created_at FROM captures
       WHERE family_id = $1 AND status = 'open'
       ORDER BY created_at`,
      [familyId],
    );
    res.json({ captures: r.rows.map(toCapture) });
  } catch (err) {
    console.error("Read captures error:", err);
    res.status(500).json({ error: "Failed to load the captured lines" });
  }
});

// POST /api/captures  { familyId, text }
router.post("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkText((req.body as { text?: unknown }).text);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  try {
    const r = await pool.query(
      `INSERT INTO captures (family_id, text, created_by_member_id)
       VALUES ($1, $2, $3)
       RETURNING id, text, created_by_member_id, created_at`,
      [familyId, checked.value, await memberOf(req.user!.id, familyId)],
    );
    res.status(201).json(toCapture(r.rows[0]));
  } catch (err) {
    console.error("Add capture error:", err);
    res.status(500).json({ error: "Failed to save the line" });
  }
});

// POST /api/captures/:id/close
//   { familyId, outcome: "approved" | "dismissed", became?: "event" | "task" }
// Closes an open capture. A second close of the same one is refused, so two
// people approving at once cannot both add it.
router.post("/:id/close", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkClose(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const gone = "Someone has already dealt with this one";
  if (!isId(req.params.id)) {
    res.status(404).json({ error: gone });
    return;
  }
  try {
    const r = await pool.query(
      `UPDATE captures SET
         status = $3, became = $4, closed_by_member_id = $5, closed_at = now()
       WHERE id = $1 AND family_id = $2 AND status = 'open'
       RETURNING id`,
      [
        req.params.id,
        familyId,
        checked.value.outcome,
        checked.value.became,
        await memberOf(req.user!.id, familyId),
      ],
    );
    if (r.rows.length === 0) {
      res.status(404).json({ error: gone });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Close capture error:", err);
    res.status(500).json({ error: "Failed to save that" });
  }
});

export default router;
