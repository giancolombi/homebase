import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { checkYear } from "./lib/annualPlans.js";
import { dateOnly } from "./lib/dates.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import {
  checkMonth,
  checkNumbers,
  type MoneyNumbers,
} from "./lib/moneyDates.js";
import { checkNotes } from "./lib/weeklySync.js";

// The monthly money date: which months it was done for, the note left each
// time, and the headline numbers as they stood. The agenda itself is built
// in the app from what the family already keeps in Finance.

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

interface DateRow {
  month: string | Date;
  notes: string;
  numbers: MoneyNumbers;
  done_by_member_id: string | null;
  done_at: string;
}

const toMoneyDate = (r: DateRow) => ({
  month: dateOnly(r.month),
  notes: r.notes,
  numbers: r.numbers ?? {},
  doneBy: r.done_by_member_id,
  doneAt: r.done_at,
});

const COLUMNS = `month, notes, numbers, done_by_member_id, done_at`;

// GET /api/money-dates?familyId=...  The most recent months, newest first.
// With &year=2026: that year's months and the December before it, which was
// held as the year began.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  if (req.query.year !== undefined) {
    const year = checkYear(req.query.year);
    if (!year.ok) {
      res.status(400).json({ error: year.error });
      return;
    }
    try {
      const r = await pool.query(
        `SELECT ${COLUMNS} FROM money_dates
         WHERE family_id = $1 AND month >= $2 AND month <= $3
         ORDER BY month DESC`,
        [familyId, `${year.value - 1}-12-01`, `${year.value}-12-01`],
      );
      res.json({ dates: r.rows.map(toMoneyDate) });
    } catch (err) {
      console.error("Read a year's money dates error:", err);
      res.status(500).json({ error: "Failed to load the money date" });
    }
    return;
  }
  try {
    const r = await pool.query(
      `SELECT ${COLUMNS} FROM money_dates
       WHERE family_id = $1 ORDER BY month DESC LIMIT 13`,
      [familyId],
    );
    res.json({ dates: r.rows.map(toMoneyDate) });
  } catch (err) {
    console.error("Read money dates error:", err);
    res.status(500).json({ error: "Failed to load the money date" });
  }
});

// PUT /api/money-dates/:month  { familyId, notes, numbers }
// Marks that month's money date done. Saving again only changes the notes:
// who first marked it done, when, and the numbers as they stood are kept.
router.put("/:month", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const body = req.body as { notes?: unknown; numbers?: unknown };
  const month = checkMonth(req.params.month);
  const notes = checkNotes(body.notes);
  const numbers = checkNumbers(body.numbers);
  if (!month.ok || !notes.ok || !numbers.ok) {
    res.status(400).json({
      error: !month.ok
        ? month.error
        : !notes.ok
          ? notes.error
          : !numbers.ok
            ? numbers.error
            : "",
    });
    return;
  }
  try {
    const r = await pool.query(
      `INSERT INTO money_dates
         (family_id, month, notes, numbers, done_by_member_id)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (family_id, month) DO UPDATE SET
         notes = EXCLUDED.notes, updated_at = now()
       RETURNING ${COLUMNS}`,
      [
        familyId,
        month.value,
        notes.value,
        JSON.stringify(numbers.value),
        await memberOf(req.user!.id, familyId),
      ],
    );
    res.json(toMoneyDate(r.rows[0]));
  } catch (err) {
    console.error("Save money date error:", err);
    res.status(500).json({ error: "Failed to save the money date" });
  }
});

export default router;
