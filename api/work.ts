import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { dateOnly } from "./lib/dates.js";
import { checkException, checkWeek, isDay, isId } from "./lib/workSchedule.js";

// Each adult's work schedule, entered by hand: a usual week, one-off
// exceptions, and the day each person has confirmed it up to. Any adult in
// the family can enter it for any adult, so no one person has to do it all.

const router = Router();

router.use(requireAuth);

/** Work schedules are kept for the family's adults only. */
async function isAdultOf(memberId: unknown, familyId: string) {
  if (!isId(memberId)) return false;
  const r = await pool.query(
    `SELECT 1 FROM family_members
     WHERE id = $1 AND family_id = $2 AND role = 'adult'`,
    [memberId, familyId],
  );
  return r.rows.length > 0;
}

// GET /api/work?familyId=...
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const [hours, exceptions, confirmations] = await Promise.all([
      pool.query(
        `SELECT member_id, weekday, start_time, end_time FROM work_hours
         WHERE family_id = $1 ORDER BY member_id, weekday`,
        [familyId],
      ),
      // Yesterday onwards: a finished exception has nothing left to plan.
      pool.query(
        `SELECT id, member_id, kind, start_date, start_time, end_date, end_time
         FROM work_exceptions
         WHERE family_id = $1 AND end_date >= CURRENT_DATE - 1
         ORDER BY start_date, start_time, created_at`,
        [familyId],
      ),
      pool.query(
        `SELECT member_id, confirmed_through, confirmed_at
         FROM work_confirmations WHERE family_id = $1`,
        [familyId],
      ),
    ]);
    res.json({
      hours: hours.rows.map((r) => ({
        memberId: r.member_id,
        weekday: r.weekday,
        startTime: r.start_time,
        endTime: r.end_time,
      })),
      exceptions: exceptions.rows.map((r) => ({
        id: r.id,
        memberId: r.member_id,
        kind: r.kind,
        startDate: dateOnly(r.start_date),
        startTime: r.start_time,
        endDate: dateOnly(r.end_date),
        endTime: r.end_time,
      })),
      confirmations: confirmations.rows.map((r) => ({
        memberId: r.member_id,
        confirmedThrough: dateOnly(r.confirmed_through),
        confirmedAt: r.confirmed_at,
      })),
    });
  } catch (err) {
    console.error("Read work schedule error:", err);
    res.status(500).json({ error: "Failed to load the work schedule" });
  }
});

// PUT /api/work/hours/:memberId  { familyId, days: [{ weekday, startTime, endTime }] }
// Replaces that person's usual week with the days sent.
router.put("/hours/:memberId", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const week = checkWeek((req.body as { days?: unknown }).days);
  if (!week.ok) {
    res.status(400).json({ error: week.error });
    return;
  }
  const memberId = req.params.memberId;
  try {
    if (!(await isAdultOf(memberId, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`DELETE FROM work_hours WHERE member_id = $1`, [
        memberId,
      ]);
      for (const day of week.value) {
        await client.query(
          `INSERT INTO work_hours
             (member_id, family_id, weekday, start_time, end_time)
           VALUES ($1, $2, $3, $4, $5)`,
          [memberId, familyId, day.weekday, day.startTime, day.endTime],
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Save work hours error:", err);
    res.status(500).json({ error: "Failed to save work hours" });
  }
});

// POST /api/work/exceptions
//   { familyId, memberId, kind, startDate, startTime, endDate, endTime }
router.post("/exceptions", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkException(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const { memberId } = req.body as { memberId?: unknown };
  const e = checked.value;
  try {
    if (!(await isAdultOf(memberId, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const r = await pool.query(
      `INSERT INTO work_exceptions
         (family_id, member_id, kind, start_date, start_time, end_date,
          end_time, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        familyId,
        memberId,
        e.kind,
        e.startDate,
        e.startTime,
        e.endDate,
        e.endTime,
        req.user!.id,
      ],
    );
    res.status(201).json({ id: r.rows[0].id, memberId, ...e });
  } catch (err) {
    console.error("Add work exception error:", err);
    res.status(500).json({ error: "Failed to save the change" });
  }
});

// DELETE /api/work/exceptions/:id?familyId=...
router.delete("/exceptions/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  if (!isId(req.params.id)) {
    res.status(400).json({ error: "Unknown change" });
    return;
  }
  try {
    await pool.query(
      `DELETE FROM work_exceptions WHERE id = $1 AND family_id = $2`,
      [req.params.id, familyId],
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("Remove work exception error:", err);
    res.status(500).json({ error: "Failed to remove the change" });
  }
});

// POST /api/work/confirm  { familyId, memberId, through }
// Records that this person's schedule is right up to and including `through`.
router.post("/confirm", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const { memberId, through } = req.body as {
    memberId?: unknown;
    through?: unknown;
  };
  if (!isDay(through)) {
    res.status(400).json({ error: "through must be written YYYY-MM-DD" });
    return;
  }
  try {
    if (!(await isAdultOf(memberId, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    await pool.query(
      `INSERT INTO work_confirmations
         (member_id, family_id, confirmed_through, confirmed_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (member_id) DO UPDATE SET
         confirmed_through = EXCLUDED.confirmed_through,
         confirmed_by = EXCLUDED.confirmed_by,
         confirmed_at = now()`,
      [memberId, familyId, through, req.user!.id],
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("Confirm work schedule error:", err);
    res.status(500).json({ error: "Failed to save the confirmation" });
  }
});

export default router;
