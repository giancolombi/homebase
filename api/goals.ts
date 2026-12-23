import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import {
  checkGoal,
  checkQuarter,
  checkYear,
  type Milestone,
} from "./lib/goals.js";
import { checkNotes } from "./lib/weeklySync.js";
import { isId } from "./lib/workSchedule.js";

// Goals carried through the year. Each has an owner, a written measure, one
// step per quarter and a status. The quarterly review records that the
// family looked at them, and the note it left. Any adult in the family can
// add or change any goal.

const router = Router();

router.use(requireAuth);

const COLUMNS = `id, year, area, title, owner_member_id, measure, status,
  milestones`;

interface GoalRow {
  id: string;
  year: number;
  area: string;
  title: string;
  owner_member_id: string | null;
  measure: string;
  status: string;
  milestones: Milestone[];
}

/** Always four steps, whatever an older row holds. */
const fourSteps = (steps: unknown): Milestone[] =>
  [0, 1, 2, 3].map((i) => {
    const step = (Array.isArray(steps) ? steps[i] : null) as Milestone | null;
    return {
      text: typeof step?.text === "string" ? step.text : "",
      done: step?.done === true,
    };
  });

const toGoal = (r: GoalRow) => ({
  id: r.id,
  year: r.year,
  area: r.area,
  title: r.title,
  ownerId: r.owner_member_id,
  measure: r.measure,
  status: r.status,
  milestones: fourSteps(r.milestones),
});

interface ReviewRow {
  year: number;
  quarter: number;
  notes: string;
  done_by_member_id: string | null;
  done_at: string;
}

const toReview = (r: ReviewRow) => ({
  year: r.year,
  quarter: r.quarter,
  notes: r.notes,
  doneBy: r.done_by_member_id,
  doneAt: r.done_at,
});

const REVIEW_COLUMNS = `year, quarter, notes, done_by_member_id, done_at`;

/** An owner is one of the family's adults. */
async function isAdultOf(memberId: string | null, familyId: string) {
  if (!memberId) return true;
  const r = await pool.query(
    `SELECT 1 FROM family_members
     WHERE family_id = $1 AND role = 'adult' AND id = $2`,
    [familyId, memberId],
  );
  return r.rows.length > 0;
}

/** The signed-in person's place in this family, if they have one. */
async function memberOf(userId: string, familyId: string) {
  const r = await pool.query(
    `SELECT id FROM family_members
     WHERE family_id = $1 AND user_id = $2 LIMIT 1`,
    [familyId, userId],
  );
  return (r.rows[0]?.id as string | undefined) ?? null;
}

// GET /api/goals?familyId=...&year=2026
// That year's goals, oldest first, and the reviews of that year and the one
// before (so the first quarter can show what was left last time).
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const year = checkYear(req.query.year);
  if (!year.ok) {
    res.status(400).json({ error: year.error });
    return;
  }
  try {
    const [goals, reviews] = await Promise.all([
      pool.query(
        `SELECT ${COLUMNS} FROM goals
         WHERE family_id = $1 AND year = $2 ORDER BY created_at, id`,
        [familyId, year.value],
      ),
      pool.query(
        `SELECT ${REVIEW_COLUMNS} FROM quarterly_reviews
         WHERE family_id = $1 AND year IN ($2::int, $2::int - 1)
         ORDER BY year DESC, quarter DESC`,
        [familyId, year.value],
      ),
    ]);
    res.json({
      goals: goals.rows.map(toGoal),
      reviews: reviews.rows.map(toReview),
    });
  } catch (err) {
    console.error("Read goals error:", err);
    res.status(500).json({ error: "Failed to load the goals" });
  }
});

// POST /api/goals
//   { familyId, year, area, title, ownerId, measure, status, milestones }
router.post("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkGoal(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const g = checked.value;
  try {
    if (!(await isAdultOf(g.ownerId, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const r = await pool.query(
      `INSERT INTO goals
         (family_id, year, area, title, owner_member_id, measure, status,
          milestones, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       RETURNING ${COLUMNS}`,
      [
        familyId,
        g.year,
        g.area,
        g.title,
        g.ownerId,
        g.measure,
        g.status,
        JSON.stringify(g.milestones),
        req.user!.id,
      ],
    );
    res.status(201).json(toGoal(r.rows[0]));
  } catch (err) {
    console.error("Add goal error:", err);
    res.status(500).json({ error: "Failed to save the goal" });
  }
});

// PUT /api/goals/reviews/:year/:quarter  { familyId, notes }
// Marks that quarter's review done. Saving again only changes the notes: who
// first marked it done, and when, is kept.
router.put(
  "/reviews/:year/:quarter",
  async (req: AuthRequest, res: Response) => {
    const familyId = await resolveFamilyId(req, res);
    if (!familyId) return;
    const year = checkYear(req.params.year);
    const quarter = checkQuarter(req.params.quarter);
    const notes = checkNotes((req.body as { notes?: unknown }).notes);
    if (!year.ok || !quarter.ok || !notes.ok) {
      res.status(400).json({
        error: !year.ok
          ? year.error
          : !quarter.ok
            ? quarter.error
            : !notes.ok
              ? notes.error
              : "",
      });
      return;
    }
    try {
      const r = await pool.query(
        `INSERT INTO quarterly_reviews
           (family_id, year, quarter, notes, done_by_member_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (family_id, year, quarter) DO UPDATE SET
           notes = EXCLUDED.notes, updated_at = now()
         RETURNING ${REVIEW_COLUMNS}`,
        [
          familyId,
          year.value,
          quarter.value,
          notes.value,
          await memberOf(req.user!.id, familyId),
        ],
      );
      res.json(toReview(r.rows[0]));
    } catch (err) {
      console.error("Save quarterly review error:", err);
      res.status(500).json({ error: "Failed to save the review" });
    }
  },
);

// PUT /api/goals/:id  (same body as POST; a goal stays in its year)
router.put("/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkGoal(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  if (!isId(req.params.id)) {
    res.status(404).json({ error: "That goal no longer exists" });
    return;
  }
  const g = checked.value;
  try {
    if (!(await isAdultOf(g.ownerId, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const r = await pool.query(
      `UPDATE goals SET
         area = $3, title = $4, owner_member_id = $5, measure = $6,
         status = $7, milestones = $8::jsonb, updated_at = now()
       WHERE id = $1 AND family_id = $2
       RETURNING ${COLUMNS}`,
      [
        req.params.id,
        familyId,
        g.area,
        g.title,
        g.ownerId,
        g.measure,
        g.status,
        JSON.stringify(g.milestones),
      ],
    );
    if (r.rows.length === 0) {
      res.status(404).json({ error: "That goal no longer exists" });
      return;
    }
    res.json(toGoal(r.rows[0]));
  } catch (err) {
    console.error("Change goal error:", err);
    res.status(500).json({ error: "Failed to save the goal" });
  }
});

// DELETE /api/goals/:id?familyId=...
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  if (!isId(req.params.id)) {
    res.status(400).json({ error: "Unknown goal" });
    return;
  }
  try {
    await pool.query(`DELETE FROM goals WHERE id = $1 AND family_id = $2`, [
      req.params.id,
      familyId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error("Remove goal error:", err);
    res.status(500).json({ error: "Failed to remove the goal" });
  }
});

export default router;
