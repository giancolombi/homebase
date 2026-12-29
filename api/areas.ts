import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { checkArea, type AreaInput } from "./lib/areas.js";
import { dateOnly } from "./lib/dates.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { checkAway, MAX_PER_AREA } from "./lib/helpAway.js";
import { isId } from "./lib/workSchedule.js";

// Who owns what at home: each area has one owner, a written "good enough"
// standard, who else helps, and who covers when the owner is away. An area
// also keeps the days its usual help is away. Any adult in the family can add
// or change any area.

const router = Router();

router.use(requireAuth);

const COLUMNS = `id, name, owner_member_id, standard, helper,
  cover_member_id, cover_note`;

interface AreaRow {
  id: string;
  name: string;
  owner_member_id: string | null;
  standard: string;
  helper: string;
  cover_member_id: string | null;
  cover_note: string;
}

interface AwayRow {
  id: string;
  area_id: string;
  starts_on: Date | string;
  ends_on: Date | string;
}

const toAway = (r: AwayRow) => ({
  id: r.id,
  startsOn: dateOnly(r.starts_on),
  endsOn: dateOnly(r.ends_on),
});

const toArea = (r: AreaRow, away: AwayRow[] = []) => ({
  id: r.id,
  name: r.name,
  ownerId: r.owner_member_id,
  standard: r.standard,
  helper: r.helper,
  coverId: r.cover_member_id,
  coverNote: r.cover_note,
  away: away.filter((a) => a.area_id === r.id).map(toAway),
});

/** The days the usual help is away, soonest first. */
async function awayOf(familyId: string, areaId?: string) {
  const r = await pool.query(
    `SELECT id, area_id, starts_on, ends_on FROM help_away
     WHERE family_id = $1 AND ($2::uuid IS NULL OR area_id = $2)
     ORDER BY starts_on, ends_on, id`,
    [familyId, areaId ?? null],
  );
  return r.rows as AwayRow[];
}

/** Owners and covers are the family's adults. */
async function areAdultsOf(area: AreaInput, familyId: string) {
  const ids = [area.ownerId, area.coverId].filter((id): id is string => !!id);
  if (ids.length === 0) return true;
  const r = await pool.query(
    `SELECT count(*)::int AS n FROM family_members
     WHERE family_id = $1 AND role = 'adult' AND id = ANY($2::uuid[])`,
    [familyId, ids],
  );
  return r.rows[0].n === ids.length;
}

const isDuplicate = (err: unknown) =>
  (err as { code?: string } | null)?.code === "23505";

// GET /api/areas?familyId=...
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `SELECT ${COLUMNS} FROM areas
       WHERE family_id = $1 ORDER BY lower(name)`,
      [familyId],
    );
    const away = await awayOf(familyId);
    res.json({ areas: r.rows.map((row: AreaRow) => toArea(row, away)) });
  } catch (err) {
    console.error("Read areas error:", err);
    res.status(500).json({ error: "Failed to load the areas" });
  }
});

// POST /api/areas
//   { familyId, name, ownerId, standard, helper, coverId, coverNote }
router.post("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkArea(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const a = checked.value;
  try {
    if (!(await areAdultsOf(a, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const r = await pool.query(
      `INSERT INTO areas
         (family_id, name, owner_member_id, standard, helper,
          cover_member_id, cover_note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${COLUMNS}`,
      [
        familyId,
        a.name,
        a.ownerId,
        a.standard,
        a.helper,
        a.coverId,
        a.coverNote,
        req.user!.id,
      ],
    );
    res.status(201).json(toArea(r.rows[0]));
  } catch (err) {
    if (isDuplicate(err)) {
      res
        .status(409)
        .json({ error: `There is already an area called ${a.name}` });
      return;
    }
    console.error("Add area error:", err);
    res.status(500).json({ error: "Failed to save the area" });
  }
});

// PUT /api/areas/:id  (same body as POST)
router.put("/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkArea(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  if (!isId(req.params.id)) {
    res.status(404).json({ error: "That area no longer exists" });
    return;
  }
  const a = checked.value;
  try {
    if (!(await areAdultsOf(a, familyId))) {
      res.status(400).json({ error: "That person is not an adult here" });
      return;
    }
    const r = await pool.query(
      `UPDATE areas SET
         name = $3, owner_member_id = $4, standard = $5, helper = $6,
         cover_member_id = $7, cover_note = $8, updated_at = now()
       WHERE id = $1 AND family_id = $2
       RETURNING ${COLUMNS}`,
      [
        req.params.id,
        familyId,
        a.name,
        a.ownerId,
        a.standard,
        a.helper,
        a.coverId,
        a.coverNote,
      ],
    );
    if (r.rows.length === 0) {
      res.status(404).json({ error: "That area no longer exists" });
      return;
    }
    res.json(toArea(r.rows[0], await awayOf(familyId, req.params.id)));
  } catch (err) {
    if (isDuplicate(err)) {
      res
        .status(409)
        .json({ error: `There is already an area called ${a.name}` });
      return;
    }
    console.error("Change area error:", err);
    res.status(500).json({ error: "Failed to save the area" });
  }
});

// DELETE /api/areas/:id?familyId=...
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  if (!isId(req.params.id)) {
    res.status(400).json({ error: "Unknown area" });
    return;
  }
  try {
    await pool.query(`DELETE FROM areas WHERE id = $1 AND family_id = $2`, [
      req.params.id,
      familyId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error("Remove area error:", err);
    res.status(500).json({ error: "Failed to remove the area" });
  }
});

// POST /api/areas/:id/away  { familyId, startsOn, endsOn }
// Days the area's usual help is away, so cover can be planned ahead.
router.post("/:id/away", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const checked = checkAway(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  if (!isId(req.params.id)) {
    res.status(404).json({ error: "That area no longer exists" });
    return;
  }
  try {
    const area = await pool.query(
      `SELECT id FROM areas WHERE id = $1 AND family_id = $2`,
      [req.params.id, familyId],
    );
    if (area.rows.length === 0) {
      res.status(404).json({ error: "That area no longer exists" });
      return;
    }
    const kept = await awayOf(familyId, req.params.id);
    if (kept.length >= MAX_PER_AREA) {
      res.status(400).json({
        error: "That is a lot of time away for one area. Remove one first",
      });
      return;
    }
    const r = await pool.query(
      `INSERT INTO help_away (family_id, area_id, starts_on, ends_on, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, area_id, starts_on, ends_on`,
      [
        familyId,
        req.params.id,
        checked.value.startsOn,
        checked.value.endsOn,
        req.user!.id,
      ],
    );
    res.status(201).json(toAway(r.rows[0]));
  } catch (err) {
    console.error("Add time away error:", err);
    res.status(500).json({ error: "Failed to save the time away" });
  }
});

// DELETE /api/areas/:id/away/:awayId?familyId=...
router.delete("/:id/away/:awayId", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  if (!isId(req.params.id) || !isId(req.params.awayId)) {
    res.status(400).json({ error: "Unknown time away" });
    return;
  }
  try {
    await pool.query(
      `DELETE FROM help_away
       WHERE id = $1 AND area_id = $2 AND family_id = $3`,
      [req.params.awayId, req.params.id, familyId],
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("Remove time away error:", err);
    res.status(500).json({ error: "Failed to remove the time away" });
  }
});

export default router;
