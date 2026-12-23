import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import {
  checkContribution,
  checkFrom,
  checkTrialAction,
  nextStatus,
  type TrialStatus,
} from "./lib/contributions.js";
import { dateOnly } from "./lib/dates.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { isId } from "./lib/workSchedule.js";

// Who did what. Each adult logs what they themselves did, once a day per
// thing. Nobody can log for someone else, and nothing here adds anything up:
// the app shows the days, not a score.

const router = Router();

router.use(requireAuth);

/** The signed-in person's place in this family, if they are an adult in it. */
async function adultOf(userId: string, familyId: string) {
  const r = await pool.query(
    `SELECT id FROM family_members
     WHERE family_id = $1 AND user_id = $2 AND role = 'adult' LIMIT 1`,
    [familyId, userId],
  );
  return (r.rows[0]?.id as string | undefined) ?? null;
}

interface ContributionRow {
  id: string;
  member_id: string;
  day: string | Date;
  label: string;
  area_id: string | null;
}

const toContribution = (r: ContributionRow) => ({
  id: r.id,
  memberId: r.member_id,
  day: dateOnly(r.day),
  label: r.label,
  areaId: r.area_id,
});

interface TrialRow {
  started_on: string | Date;
  status: TrialStatus;
}

const toTrial = (r: TrialRow | undefined) =>
  r ? { startedOn: dateOnly(r.started_on), status: r.status } : null;

const COLUMNS = `id, member_id, day, label, area_id`;

async function readTrial(familyId: string) {
  const r = await pool.query(
    `SELECT started_on, status FROM contribution_trials WHERE family_id = $1`,
    [familyId],
  );
  return r.rows[0] as TrialRow | undefined;
}

// GET /api/contributions?familyId=...&from=YYYY-MM-DD
// The family's trial, and what was logged from that day on.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const rows = await pool.query(
      `SELECT ${COLUMNS} FROM contributions
       WHERE family_id = $1 AND day >= $2
       ORDER BY day, created_at`,
      [familyId, checkFrom(req.query.from)],
    );
    res.json({
      trial: toTrial(await readTrial(familyId)),
      contributions: rows.rows.map(toContribution),
    });
  } catch (err) {
    console.error("Read contributions error:", err);
    res.status(500).json({ error: "Failed to load who did what" });
  }
});

// POST /api/contributions  { familyId, day, label, areaId? }
// Logs it for the signed-in adult. A second tap on the same day changes
// nothing and returns the row already there.
router.post("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkContribution(req.body as Record<string, unknown>);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const { day, label, areaId } = checked.value;
  try {
    const memberId = await adultOf(req.user!.id, familyId);
    if (!memberId) {
      res.status(403).json({ error: "Only an adult here can log" });
      return;
    }
    const status = (await readTrial(familyId))?.status;
    if (status !== "trial" && status !== "kept") {
      res.status(409).json({ error: "Logging is off for this family" });
      return;
    }
    if (areaId) {
      const area = await pool.query(
        `SELECT 1 FROM areas WHERE id = $1 AND family_id = $2`,
        [areaId, familyId],
      );
      if (area.rows.length === 0) {
        res.status(400).json({ error: "That area no longer exists" });
        return;
      }
    }
    const made = await pool.query(
      `INSERT INTO contributions (family_id, member_id, day, label, area_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (family_id, member_id, day, lower(label)) DO NOTHING
       RETURNING ${COLUMNS}`,
      [familyId, memberId, day, label, areaId],
    );
    if (made.rows[0]) {
      res.status(201).json(toContribution(made.rows[0]));
      return;
    }
    const there = await pool.query(
      `SELECT ${COLUMNS} FROM contributions
       WHERE family_id = $1 AND member_id = $2 AND day = $3
         AND lower(label) = lower($4)`,
      [familyId, memberId, day, label],
    );
    res.json(toContribution(there.rows[0]));
  } catch (err) {
    console.error("Log contribution error:", err);
    res.status(500).json({ error: "Failed to log that" });
  }
});

// POST /api/contributions/trial  { familyId, action, day }
// start (a 4-week trial from that day), keep, or stop. Stopping deletes
// nothing.
router.post("/trial", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkTrialAction(req.body as Record<string, unknown>);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const { action, day } = checked.value;
  try {
    const memberId = await adultOf(req.user!.id, familyId);
    if (!memberId) {
      res.status(403).json({ error: "Only an adult here can change this" });
      return;
    }
    const current = await readTrial(familyId);
    const next = nextStatus(current?.status ?? null, action);
    if (!next.ok) {
      res.status(409).json({ error: next.error });
      return;
    }
    const saved = await pool.query(
      `INSERT INTO contribution_trials
         (family_id, started_on, status, updated_by_member_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (family_id) DO UPDATE SET
         started_on = CASE WHEN $5 THEN EXCLUDED.started_on
                           ELSE contribution_trials.started_on END,
         status = EXCLUDED.status,
         updated_by_member_id = EXCLUDED.updated_by_member_id,
         updated_at = now()
       RETURNING started_on, status`,
      [familyId, day, next.value, memberId, action === "start"],
    );
    res.json(toTrial(saved.rows[0]));
  } catch (err) {
    console.error("Change contribution trial error:", err);
    res.status(500).json({ error: "Failed to save that" });
  }
});

// DELETE /api/contributions/:id?familyId=...
// Takes back something the signed-in adult logged. Never someone else's.
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const memberId = await adultOf(req.user!.id, familyId);
    const gone =
      memberId && isId(req.params.id)
        ? await pool.query(
            `DELETE FROM contributions
             WHERE id = $1 AND family_id = $2 AND member_id = $3
             RETURNING id`,
            [req.params.id, familyId, memberId],
          )
        : { rows: [] };
    if (gone.rows.length === 0) {
      res.status(404).json({ error: "That is not yours to take back" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Remove contribution error:", err);
    res.status(500).json({ error: "Failed to take that back" });
  }
});

export default router;
