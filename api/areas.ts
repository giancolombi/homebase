import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { checkArea, type AreaInput } from "./lib/areas.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { isId } from "./lib/workSchedule.js";

// Who owns what at home: each area has one owner, a written "good enough"
// standard, who else helps, and who covers when the owner is away. Any adult
// in the family can add or change any area.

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

const toArea = (r: AreaRow) => ({
  id: r.id,
  name: r.name,
  ownerId: r.owner_member_id,
  standard: r.standard,
  helper: r.helper,
  coverId: r.cover_member_id,
  coverNote: r.cover_note,
});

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
    res.json({ areas: r.rows.map(toArea) });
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
    res.json(toArea(r.rows[0]));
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

export default router;
